/**
 * Invoice-number normalisation.
 *
 * Purpose: reduce an invoice number to the part that identifies the
 * bill, and score how alike two numbers are. Suppliers and clerks type
 * the same bill as "INV/24-25/0012", "inv-0012" or "12".
 */
import { INVOICE_NOISE_PREFIXES } from '@/domain/gst/constants';
import { editDistance } from '@/domain/gst/gstin';

// ----- Financial-year tag such as 24-25, 2024-25 or FY24-25. Only
// removed when the second year follows the first, so "123/45" stays.
const FY_TAG = /(?<![0-9])(?:FY)?(?:20)?(\d{2})[-/](?:20)?(\d{2})(?![0-9])/g;

// ----- A serial is a run of at least this many digits.
const SERIAL_MIN_DIGITS = 3;

// ----- Longest first, so "INVOICE" is tried before "INV".
const NOISE_WORDS = [...INVOICE_NOISE_PREFIXES].sort(
   (a, b) => b.length - a.length,
);

/**
 * Purpose: drop a noise word at the start of one token ("INV0012" ->
 * "0012", "BILL" -> ""), but keep tokens like "TAXI7".
 */
function stripNoiseWord(token: string): string {
   for (const word of NOISE_WORDS) {
      if (token === word) return '';
      const next = token.charAt(word.length);
      if (token.startsWith(word) && /\d/.test(next)) {
         return token.slice(word.length);
      }
   }
   return token;
}

/**
 * Purpose: canonical key for an invoice number: upper case, no year
 * tag, no noise words, no separators, no leading zeros per token.
 */
export function normaliseInvoiceNo(raw: string): string {
   const upper = raw.toUpperCase();
   const noYear = upper.replace(FY_TAG, (tag, first: string, second: string) =>
      Number(second) === (Number(first) + 1) % 100 ? ' ' : tag,
   );
   const key = noYear
      .split(/[^A-Z0-9]+/)
      .map(stripNoiseWord)
      .map((token) => token.replace(/^0+(?=\d)/, ''))
      .join('');
   return key.length > 0 ? key : upper.replace(/[^A-Z0-9]/g, '');
}

/**
 * Purpose: the bill's running serial: the last run of at least
 * SERIAL_MIN_DIGITS digits, without leading zeros ("INV/26-27/00123"
 * -> "123"). Null when there is none.
 */
export function invoiceSerial(raw: string): string | null {
   const runs = raw.match(new RegExp(`\\d{${SERIAL_MIN_DIGITS},}`, 'g'));
   const last = runs?.[runs.length - 1];
   return last ? last.replace(/^0+(?=\d)/, '') : null;
}

/**
 * Purpose: similarity of two invoice numbers in 0..1: the better of
 * the whole normalised key and the serial alone, so a slip in a series
 * or year prefix does not hide an otherwise identical number.
 */
export function invoiceSimilarity(a: string, b: string): number {
   const whole = stringSimilarity(normaliseInvoiceNo(a), normaliseInvoiceNo(b));
   const left = invoiceSerial(a);
   const right = invoiceSerial(b);
   const serial = left && right ? stringSimilarity(left, right) : 0;
   return Math.max(whole, serial);
}

/**
 * Purpose: 1 - edits / longer length; 1 for equal strings.
 */
function stringSimilarity(left: string, right: string): number {
   if (left === right) return 1;
   const longest = Math.max(left.length, right.length);
   if (longest === 0) return 0;
   return 1 - editDistance(left, right) / longest;
}
