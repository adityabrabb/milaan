/**
 * Crustdata company lookup.
 *
 * Purpose: find a supplier's company record by name: its website and,
 * where Crustdata has them, a contact email and phone. Many small
 * Indian suppliers are not in any company database; then it returns
 * nothing and the next source is tried.
 */
import { postJson, pick, text, type FetchFn } from '@/integrations/http';

const ENDPOINT = 'https://api.crustdata.com/company/enrich';
const API_VERSION = '2025-11-01';
// ----- Below this match confidence the record is not trusted.
const MIN_CONFIDENCE = 0.8;

export interface CompanyContact {
   website: string | null;
   email: string | null;
   phone: string | null;
   source: string;
}

/**
 * Purpose: look one company up by name; null when there is no
 * confident match.
 */
export async function crustdataLookup(
   apiKey: string,
   name: string,
   fetchFn?: FetchFn,
): Promise<CompanyContact | null> {
   const reply = await postJson(
      ENDPOINT,
      { names: [name], fields: ['basic_info', 'locations', 'funding'] },
      { Authorization: `Bearer ${apiKey}`, 'x-api-version': API_VERSION },
      { fetchFn },
   );
   const match = pick(reply, [0, 'matches', 0]);
   const confidence = Number(pick(match, ['confidence_score']) ?? 0);
   const company = pick(match, ['company_data']);
   if (!company || confidence < MIN_CONFIDENCE) return null;
   const country = text(pick(company, ['locations', 'country'])) ?? '';
   if (country && !/^(IND|India)$/i.test(country)) return null;
   return {
      website: text(pick(company, ['basic_info', 'website'])),
      email: text(pick(company, ['funding', 'contact_email'])),
      phone: text(pick(company, ['funding', 'phone_number'])),
      source: 'Crustdata',
   };
}
