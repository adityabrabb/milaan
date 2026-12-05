/**
 * Olostep web answers.
 *
 * Purpose: two jobs done by reading the live web: find a supplier's
 * published contact (email, phone and the page it was found on), and
 * check whether the government has extended the GSTR-3B due date for a
 * period. Answers come back as JSON with their sources.
 */
import { postJson, pick, text, type FetchFn } from '@/integrations/http';

const ENDPOINT = 'https://api.olostep.com/v1/answers';
const ANSWER_TIMEOUT_MS = 60_000;

export interface FoundContact {
   email: string | null;
   phone: string | null;
   website: string | null;
   source: string | null; // first source URL
}

export interface DueDateNotice {
   extended: boolean;
   dueDate: string | null; // ISO
   source: string | null;
}

/**
 * Purpose: ask a question and get its JSON answer plus sources.
 */
async function answer(
   apiKey: string,
   task: string,
   jsonFormat: Record<string, string>,
   fetchFn?: FetchFn,
): Promise<{ data: Record<string, unknown>; source: string | null }> {
   const reply = await postJson(
      ENDPOINT,
      { task, json_format: jsonFormat },
      { Authorization: `Bearer ${apiKey}` },
      { fetchFn, timeoutMs: ANSWER_TIMEOUT_MS },
   );
   const raw = pick(reply, ['result', 'json_content']);
   const data =
      typeof raw === 'string' ? JSON.parse(raw) : ((raw as object) ?? {});
   const sources = pick(reply, ['result', 'sources']);
   const source = Array.isArray(sources) ? text(sources[0]) : null;
   return { data: data as Record<string, unknown>, source };
}

/**
 * Purpose: a supplier's published business contact.
 */
export async function findContact(
   apiKey: string,
   supplierName: string,
   gstin: string,
   fetchFn?: FetchFn,
): Promise<FoundContact> {
   const { data, source } = await answer(
      apiKey,
      `Find the published business contact email and phone number of ` +
         `the Indian business "${supplierName}" registered under GSTIN ` +
         `${gstin}. Only use contacts published by the business itself ` +
         'or a GST/business directory listing for this GSTIN.',
      { email: '', phone: '', website: '' },
      fetchFn,
   );
   return {
      email: text(data.email),
      phone: text(data.phone),
      website: text(data.website),
      source,
   };
}

/**
 * Purpose: has the GSTR-3B due date for a period been extended?
 */
export async function checkDueDate(
   apiKey: string,
   periodLabel: string,
   normalDue: string,
   fetchFn?: FetchFn,
): Promise<DueDateNotice> {
   const { data, source } = await answer(
      apiKey,
      `Has CBIC or the GST Council extended the GSTR-3B due date for ` +
         `the ${periodLabel} tax period for monthly filers (normally ` +
         `${normalDue})? Answer from official notifications only.`,
      { extended: 'true or false', new_due_date: 'YYYY-MM-DD or empty' },
      fetchFn,
   );
   const extended = String(data.extended).toLowerCase() === 'true';
   const date = text(data.new_due_date);
   return {
      extended: extended && Boolean(date && /^\d{4}-\d{2}-\d{2}$/.test(date)),
      dueDate: extended ? date : null,
      source,
   };
}
