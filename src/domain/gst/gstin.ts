/**
 * GSTIN checks.
 *
 * Purpose: validate a GSTIN's layout and check character, and compute
 * the check character for synthetic data. Pure functions.
 */
import {
   GSTIN_ALPHABET,
   GSTIN_LENGTH,
   GSTIN_PATTERN,
} from '@/domain/gst/constants';

const RADIX = GSTIN_ALPHABET.length;
const BODY_LENGTH = GSTIN_LENGTH - 1;

/**
 * Purpose: compute the check character for the first 14 characters.
 * Weights alternate 1, 2; each product adds its base-36 digits.
 * Returns null when the body has a character outside the alphabet.
 */
export function gstinCheckChar(body: string): string | null {
   if (body.length !== BODY_LENGTH) return null;
   let sum = 0;
   for (let i = 0; i < BODY_LENGTH; i += 1) {
      const value = GSTIN_ALPHABET.indexOf(body.charAt(i));
      if (value < 0) return null;
      const product = value * (i % 2 === 0 ? 1 : 2);
      sum += Math.floor(product / RADIX) + (product % RADIX);
   }
   return GSTIN_ALPHABET.charAt((RADIX - (sum % RADIX)) % RADIX);
}

/**
 * Purpose: upper-case and strip spaces so "27aapfu 0939f1zv" compares
 * equal to its clean form.
 */
export function cleanGstin(raw: string): string {
   return raw.replace(/\s+/g, '').toUpperCase();
}

/**
 * Purpose: true when the GSTIN has the right layout and check char.
 */
export function isValidGstin(raw: string): boolean {
   const gstin = cleanGstin(raw);
   if (!GSTIN_PATTERN.test(gstin)) return false;
   return gstinCheckChar(gstin.slice(0, BODY_LENGTH)) === gstin.charAt(14);
}

/**
 * Purpose: character edits (insert, delete, substitute) between two
 * strings. Used to tie a mistyped GSTIN to the supplier it meant.
 */
export function editDistance(a: string, b: string): number {
   let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
   for (let i = 1; i <= a.length; i += 1) {
      const row = [i];
      for (let j = 1; j <= b.length; j += 1) {
         const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
         row[j] = Math.min(
            (prev[j] ?? 0) + 1,
            (row[j - 1] ?? 0) + 1,
            (prev[j - 1] ?? 0) + cost,
         );
      }
      prev = row;
   }
   return prev[b.length] ?? 0;
}
