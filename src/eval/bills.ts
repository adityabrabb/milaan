/**
 * Scoring the bill reader.
 *
 * Purpose: measure Gemini's readings of bill images whose right answers
 * are known. Field accuracy alone hides what matters, so each bill also
 * gets an outcome: booked right, refused (the owner is asked to look),
 * or booked wrong, which is the one that costs money and leads the
 * report. Bills planted to be refused are scored the same way.
 */
import { cleanGstin } from '@/domain/gst/gstin';
import { roundRupees } from '@/domain/gst/money';
import { parseIndianDate } from '@/ingest/dates';
import { billFromReading, notOurs } from '@/ingest/photo';
import type { ReadBill } from '@/integrations/gemini';

// ----- One image in the set and what is printed on it.
export interface BillCase {
   file: string;
   layout: string;
   quality: string;
   trap: string | null; // why it must be refused, or null to book it
   truth: ReadBill;
}

export interface BillSet {
   buyerGstin: string;
   cases: BillCase[];
}

// ----- What the model answered, kept so a score can be checked or
// ----- worked out again without paying for the readings twice.
export interface BillReadings {
   model: string;
   readAt: string;
   readings: Record<string, ReadBill | { error: string }>;
}

export type Outcome = 'right' | 'refused' | 'wrong' | 'caught' | 'failed';

export interface BillScore {
   file: string;
   layout: string;
   quality: string;
   trap: string | null;
   outcome: Outcome;
   wrongFields: string[];
   note: string;
}

export interface FieldScore {
   field: string;
   right: number;
   of: number;
}

export interface Tally {
   name: string;
   bills: number;
   right: number;
   refused: number;
   wrong: number;
}

export interface BillReport {
   model: string;
   readAt: string;
   bills: number;
   outcomes: Record<Outcome, number>;
   fields: FieldScore[];
   byQuality: Tally[]; // bills that should be booked
   byLayout: Tally[];
   scores: BillScore[];
}

// ----- Amounts are printed to the paisa, so a reading must match to one.
const AMOUNT_SLACK = 0.011;

const squash = (value: unknown) =>
   String(value ?? '')
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '');
const sameAmount = (a: unknown, b: unknown) =>
   Math.abs((Number(a) || 0) - (Number(b) || 0)) <= AMOUNT_SLACK;
const sameDate = (a: unknown, b: unknown) =>
   parseIndianDate(String(a ?? '')) === parseIndianDate(String(b ?? ''));
const sameGstin = (a: unknown, b: unknown) =>
   cleanGstin(String(a ?? '')) === cleanGstin(String(b ?? ''));

type Same = (a: unknown, b: unknown) => boolean;

// ----- How each field is compared. Invoice numbers keep their
// ----- separators: "12/3" and "1/23" are different bills.
const FIELDS: Record<keyof ReadBill, Same> = {
   supplierGstin: sameGstin,
   supplierName: (a, b) => squash(a) === squash(b),
   buyerGstin: sameGstin,
   invoiceNo: (a, b) =>
      String(a ?? '')
         .replace(/\s/g, '')
         .toUpperCase() === String(b).replace(/\s/g, '').toUpperCase(),
   invoiceDate: sameDate,
   taxable: sameAmount,
   igst: sameAmount,
   cgst: sameAmount,
   sgst: sameAmount,
   cess: sameAmount,
   total: sameAmount,
};

// ----- A slip in the shop's name does not change the books' figures.
const HARMLESS = new Set<string>(['supplierName']);

/**
 * Purpose: the fields a reading got wrong.
 */
function wrongFields(truth: ReadBill, reading: ReadBill): string[] {
   return Object.entries(FIELDS)
      .filter(([key, same]) => {
         const field = key as keyof ReadBill;
         return !same(reading[field], truth[field]);
      })
      .map(([key]) => key);
}

/**
 * Purpose: put one reading through the same checks an arriving bill
 * gets, and say how it ended.
 */
export function scoreBill(
   bill: BillCase,
   reading: ReadBill | { error: string } | undefined,
   buyerGstin: string,
): BillScore {
   const { file, layout, quality, trap, truth } = bill;
   const base = { file, layout, quality, trap };
   if (!reading || 'error' in reading) {
      return {
         ...base,
         outcome: 'failed',
         wrongFields: [],
         note: reading?.error ?? 'Not read.',
      };
   }
   const missed = wrongFields(truth, reading);
   const { bill: booked, problems } = billFromReading(reading, 'R-EVAL');
   const foreign = notOurs(reading, buyerGstin);
   if (!booked || foreign) {
      return {
         ...base,
         outcome: trap ? 'caught' : 'refused',
         wrongFields: missed,
         note: [...problems, foreign ?? ''].filter(Boolean).join(' '),
      };
   }
   const harmful = missed.filter((f) => !HARMLESS.has(f));
   const right = !trap && harmful.length === 0;
   return {
      ...base,
      outcome: right ? 'right' : 'wrong',
      wrongFields: missed,
      note: trap ? `Booked, but: ${trap}` : '',
   };
}

/**
 * Purpose: bookable bills tallied by one property.
 */
function tallyBy(scores: BillScore[], key: 'quality' | 'layout'): Tally[] {
   const good = scores.filter((s) => s.trap === null);
   return [...new Set(good.map((s) => s[key]))].map((name) => {
      const rows = good.filter((s) => s[key] === name);
      const count = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
      return {
         name,
         bills: rows.length,
         right: count('right'),
         refused: count('refused') + count('failed'),
         wrong: count('wrong'),
      };
   });
}

/**
 * Purpose: the whole report from a set and the model's readings.
 */
export function scoreBills(set: BillSet, answers: BillReadings): BillReport {
   const scores = set.cases.map((c) =>
      scoreBill(c, answers.readings[c.file], set.buyerGstin),
   );
   const read = scores.filter((s) => s.outcome !== 'failed');
   const outcomes: Record<Outcome, number> = {
      right: 0,
      refused: 0,
      wrong: 0,
      caught: 0,
      failed: 0,
   };
   for (const s of scores) outcomes[s.outcome] += 1;
   return {
      model: answers.model,
      readAt: answers.readAt,
      bills: scores.length,
      outcomes,
      fields: Object.keys(FIELDS).map((field) => ({
         field,
         right: read.filter((s) => !s.wrongFields.includes(field)).length,
         of: read.length,
      })),
      byQuality: tallyBy(scores, 'quality'),
      byLayout: tallyBy(scores, 'layout'),
      scores,
   };
}

const PERCENT = 100;

/**
 * Purpose: the report as Markdown, worst news first.
 */
export function renderBillReport(report: BillReport): string {
   const { outcomes: o } = report;
   const traps = report.scores.filter((s) => s.trap).length;
   const tally = (title: string, rows: Tally[]) => [
      `| ${title} | Bills | Booked right | Refused | Booked wrong |`,
      '|---|---:|---:|---:|---:|',
      ...rows.map(
         (t) =>
            `| ${t.name} | ${t.bills} | ${t.right} | ${t.refused} | ${t.wrong} |`,
      ),
      '',
   ];
   const bad = report.scores.filter(
      (s) => s.outcome !== 'right' && s.outcome !== 'caught',
   );
   return [
      '# Bill reading evaluation',
      '',
      `${report.model}, ${report.readAt.slice(0, 10)}. ${report.bills} ` +
         'generated bill images with known answers (no real bills).',
      '',
      `- Booked wrong: ${o.wrong}`,
      `- Booked right: ${o.right} of ${report.bills - traps}`,
      `- Refused, for the owner to look at: ${o.refused}`,
      `- Bad bills caught: ${o.caught} of ${traps}`,
      `- No answer from the model: ${o.failed}`,
      '',
      '| Field | Read right |',
      '|---|---:|',
      ...report.fields.map(
         (f) =>
            `| ${f.field} | ${f.right} of ${f.of} ` +
            `(${roundRupees((f.right / Math.max(1, f.of)) * PERCENT).toFixed(1)}%) |`,
      ),
      '',
      ...tally('Image', report.byQuality),
      ...tally('Layout', report.byLayout),
      ...(bad.length
         ? [
              '## Not booked right',
              '',
              ...bad.map(
                 (s) =>
                    `- ${s.file} (${s.layout}, ${s.quality}): ${s.outcome}. ` +
                    `${s.wrongFields.length ? `Misread ${s.wrongFields.join(', ')}. ` : ''}` +
                    s.note,
              ),
              '',
           ]
         : []),
   ].join('\n');
}
