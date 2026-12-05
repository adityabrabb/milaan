/**
 * Supplier replies.
 *
 * Purpose: understand what a supplier wrote back after being asked to
 * file missing bills: they will file (by when), they say it is filed,
 * they dispute the bill, or it is unclear. Replies come in English,
 * Hindi and Hinglish. A model may read the reply first; whatever it
 * returns is checked here (the intent is one of four, the date is real
 * and near, the invoices are ones that were asked about), and these
 * rules read the reply when no model is available.
 */
import { addDays, daysBetween } from '@/domain/gst/period';
import { parseIndianDate } from '@/ingest/dates';

export const REPLY_INTENTS = [
   'will_file',
   'filed',
   'disputes',
   'unclear',
] as const;
export type ReplyIntent = (typeof REPLY_INTENTS)[number];

export interface ReplyReading {
   intent: ReplyIntent;
   promisedBy: string | null; // ISO date the supplier promised
   invoices: string[]; // asked-about invoices the reply names
   note: string; // one plain English line on what they said
}

export interface ReplyContext {
   today: string; // ISO date, India
   invoices: string[]; // the invoices the supplier was asked about
}

// ----- A promise further out than this is not taken at its word.
const MAX_PROMISE_DAYS = 60;
const MAX_NOTE = 160;
const DAYS_IN_WEEK = 7;
const DAY_AFTER = 2;

const MONTHS = [
   'jan',
   'feb',
   'mar',
   'apr',
   'may',
   'jun',
   'jul',
   'aug',
   'sep',
   'oct',
   'nov',
   'dec',
];

// ----- What each kind of reply says, in the words suppliers use.
const DISPUTES = [
   /not (ours|our|mine|from us|by us)/,
   /never (issued|sent|billed|raised|made)/,
   /wrong (gstin|invoice|bill|amount|party)/,
   /cancel+ed|credit note|returned the goods/,
   /\b(hamara|humara|hamare|humare|apna)\b.{0,24}\bnahi\b/,
   /\bgalat\b|\bcancel\b/,
   /हमारा नहीं|हमारे नहीं|गलत|रद्द/,
];
const WILL_FILE = [
   /\bwill (file|upload|submit|do|update|add|put)\b/,
   /\bshall\b|\bgoing to\b/,
   /\b(denge|dengey|karenge|karege|kar ?denge|daal ?denge|dal ?denge)\b/,
   /करेंगे|कर देंगे|डाल देंगे|भर देंगे/,
];
const FILED = [
   /\b(filed|uploaded|submitted|updated)\b/,
   /\b(already|done)\b/,
   /\b(kar diya|kar diye|daal diya|dal diya|ho gaya|ho gya|bhar diya)\b/,
   /कर दिया|डाल दिया|हो गया|भर दिया/,
];
// ----- Words that only make sense as a promise about the future.
const SOON = [
   /\b(by|before|till|until|tomorrow|next week|tak|tarikh|tareekh)\b/,
   /कल|अगले|तक|तारीख/,
];

/**
 * Purpose: Devanagari digits as ASCII, so dates read the same.
 */
function asciiDigits(text: string): string {
   return text.replace(/[०-९]/g, (d) =>
      String(d.charCodeAt(0) - '०'.charCodeAt(0)),
   );
}

/**
 * Purpose: the next date on or after today with this day of the month
 * (and month, when given).
 */
function nextDate(today: string, day: number, month?: number): string | null {
   const [year = 0, thisMonth = 0] = today.split('-').map(Number);
   for (let step = 0; step <= 12; step += 1) {
      const m = month ?? ((thisMonth - 1 + step) % 12) + 1;
      const y =
         month === undefined
            ? year + Math.floor((thisMonth - 1 + step) / 12)
            : year + step;
      const iso = parseIndianDate(`${y}-${m}-${day}`);
      if (iso && iso >= today) return iso;
   }
   return null;
}

/**
 * Purpose: the date a reply promises, read from the words suppliers
 * use ("by 10 Dec", "10/12", "10 tareekh tak", "kal", "next week").
 */
export function promisedDate(raw: string, today: string): string | null {
   const text = asciiDigits(raw.toLowerCase());
   const dayMonthYear = /\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/.exec(
      text,
   );
   if (dayMonthYear) {
      const [, d = '', m = '', y] = dayMonthYear;
      return y
         ? parseIndianDate(`${d}-${m}-${y}`)
         : nextDate(today, Number(d), Number(m));
   }
   const named =
      /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3})[a-z]*\b/.exec(text) ??
      /\b([a-z]{3})[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(text);
   if (named) {
      const [, a = '', b = ''] = named;
      const [dayText, monthText] = /^\d/.test(a) ? [a, b] : [b, a];
      const month = MONTHS.indexOf(monthText) + 1;
      if (month > 0) return nextDate(today, Number(dayText), month);
   }
   const dayOnly = /\b(\d{1,2})(?:st|nd|rd|th)?\s*(tarikh|tareekh|तारीख)/.exec(
      text,
   );
   if (dayOnly) return nextDate(today, Number(dayOnly[1]));
   if (/\b(today|aaj)\b|आज/.test(text)) return today;
   if (/\b(tomorrow|kal)\b|कल/.test(text)) return addDays(today, 1);
   if (/\b(parso|day after)\b|परसों/.test(text)) {
      return addDays(today, DAY_AFTER);
   }
   if (/next week|agle hafte|अगले हफ्ते/.test(text)) {
      return addDays(today, DAYS_IN_WEEK);
   }
   return null;
}

/**
 * Purpose: the asked-about invoices a reply names, matched without
 * spaces, dashes or slashes.
 */
function namedInvoices(text: string, invoices: string[]): string[] {
   const plain = (s: string) => s.toLowerCase().replace(/[^0-9a-z]/g, '');
   const body = plain(text);
   return invoices.filter((inv) => plain(inv) && body.includes(plain(inv)));
}

/**
 * Purpose: read a reply with the rules alone.
 */
export function readReplyByRules(
   text: string,
   ctx: ReplyContext,
): ReplyReading {
   const lower = text.toLowerCase();
   const has = (patterns: RegExp[]) => patterns.some((p) => p.test(lower));
   let intent: ReplyIntent = 'unclear';
   if (has(DISPUTES)) intent = 'disputes';
   else if (has(WILL_FILE)) intent = 'will_file';
   else if (has(FILED)) intent = 'filed';
   else if (has(SOON)) intent = 'will_file';
   const promised =
      intent === 'will_file' ? promisedDate(text, ctx.today) : null;
   return checkReading(
      { intent, promisedBy: promised ?? '', invoices: [], note: '' },
      text,
      ctx,
   );
}

/**
 * Purpose: a reading that can be trusted, from whatever a model (or
 * the rules) returned: an unknown intent is unclear, a date that is
 * not real, already past or too far out is dropped, and only invoices
 * that were asked about are kept.
 */
export function checkReading(
   raw: unknown,
   text: string,
   ctx: ReplyContext,
): ReplyReading {
   const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
      string,
      unknown
   >;
   const intent = REPLY_INTENTS.find((i) => i === r.intent) ?? 'unclear';
   const date = parseIndianDate(String(r.promisedBy ?? ''));
   const promisedBy =
      intent === 'will_file' &&
      date &&
      date >= ctx.today &&
      daysBetween(ctx.today, date) <= MAX_PROMISE_DAYS
         ? date
         : null;
   const fromModel = Array.isArray(r.invoices) ? r.invoices.map(String) : [];
   const invoices = [
      ...new Set([
         ...ctx.invoices.filter((inv) => fromModel.includes(inv)),
         ...namedInvoices(text, ctx.invoices),
      ]),
   ];
   const note = String(r.note ?? '')
      .trim()
      .slice(0, MAX_NOTE);
   return { intent, promisedBy, invoices, note };
}
