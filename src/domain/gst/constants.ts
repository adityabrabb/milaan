/**
 * GST constants.
 *
 * Purpose: every fixed number and code the reconciliation rules depend
 * on, in one place, so no rule file carries a magic number.
 */

// ----- GSTIN layout: 2-digit state, 10-char PAN, entity code, 'Z',
// check character. The check character uses this 36-symbol alphabet.
export const GSTIN_LENGTH = 15;
export const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// ----- Amounts within this many rupees count as equal. Portals and
// accounting tools round tax per line, so paise-level gaps are noise.
export const AMOUNT_TOLERANCE_RUPEES = 1;

// ----- A GSTIN that fails its checksum is matched to a 2B supplier
// only when it is this close (character edits) to a valid one.
export const GSTIN_TYPO_MAX_EDITS = 2;

// ----- Invoice-number similarity (0..1) needed for a fuzzy match on
// the same supplier when the amounts also agree.
export const INVOICE_SIMILARITY_MIN = 0.8;

// ----- Added to that similarity when both bills carry the same date.
export const SAME_DATE_BONUS = 0.1;

// ----- GSTR-3B for a monthly filer is due on this day of the month
// after the return period.
export const GSTR3B_DUE_DAY = 20;

// ----- A supplier's GSTR-1 (sales return) is due on this day; bills it
// carries reach the buyer's GSTR-2B generated on the 14th.
export const GSTR1_DUE_DAY = 11;

// ----- India Standard Time is UTC + 5:30; GST deadlines run on it.
export const IST_OFFSET_MINUTES = 330;

// ----- Words that carry no identity inside an invoice number, e.g.
// "INV/24-25/0012" and "0012" name the same bill.
export const INVOICE_NOISE_PREFIXES = ['INVOICE', 'INV', 'BILL', 'TAX'];
