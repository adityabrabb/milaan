/**
 * Planted errors.
 *
 * Purpose: the mistakes the generator plants in a purchase register:
 * a slipped invoice digit, a mistyped GSTIN, the wrong tax head, a
 * wrong amount, and small rounding or date drift. Each returns a new
 * value; nothing is changed in place.
 */
import { normaliseInvoiceNo } from '@/domain/gst/invoiceNo';
import { roundRupees } from '@/domain/gst/money';
import type { TaxAmounts } from '@/domain/gst/types';
import { LETTERS } from '@/synth/catalog';
import type { Rng } from '@/synth/rng';

// ----- PAN letters sit at GSTIN positions 2..6; a typo lands there.
const PAN_LETTER_FIRST = 2;
const PAN_LETTER_LAST = 6;
const VALUE_SHIFT_MIN = 0.05;
const VALUE_SHIFT_MAX = 0.25;
const ROUNDING_DRIFT = 0.25;

/**
 * Purpose: change one digit of the invoice number so it names a
 * different key, as a clerk's slip would.
 */
export function slipInvoiceDigit(rng: Rng, invoiceNo: string): string {
   const digits = [...invoiceNo.matchAll(/\d/g)].map((m) => m.index ?? 0);
   for (let attempt = 0; attempt < digits.length * 2; attempt += 1) {
      const at = rng.pick(digits);
      const old = invoiceNo.charAt(at);
      const replacement = String((Number(old) + rng.int(1, 9)) % 10);
      const slipped =
         invoiceNo.slice(0, at) + replacement + invoiceNo.slice(at + 1);
      if (normaliseInvoiceNo(slipped) !== normaliseInvoiceNo(invoiceNo)) {
         return slipped;
      }
   }
   return `${invoiceNo}1`;
}

/**
 * Purpose: replace one PAN letter of a GSTIN with another letter. The
 * check character is kept, so the result almost always fails its
 * checksum, as real typos do.
 */
export function mistypeGstin(rng: Rng, gstin: string): string {
   const at = rng.int(PAN_LETTER_FIRST, PAN_LETTER_LAST);
   const old = gstin.charAt(at);
   const others = [...LETTERS].filter((l) => l !== old);
   // ----- In the 1-in-36 case the typo still checksums, it is still a
   // different GSTIN, which is all the planted error needs.
   return gstin.slice(0, at) + rng.pick(others) + gstin.slice(at + 1);
}

/**
 * Purpose: book IGST as CGST + SGST or the reverse, same total.
 */
export function swapTaxHead(tax: TaxAmounts): TaxAmounts {
   if (tax.igst > 0) {
      const half = roundRupees(tax.igst / 2);
      const rest = roundRupees(tax.igst - half);
      return { ...tax, igst: 0, cgst: half, sgst: rest };
   }
   return { ...tax, igst: roundRupees(tax.cgst + tax.sgst), cgst: 0, sgst: 0 };
}

/**
 * Purpose: a booked amount 5-25% off the real one, tax rescaled.
 */
export function shiftValue(rng: Rng, tax: TaxAmounts): TaxAmounts {
   const sign = rng.chance(0.5) ? 1 : -1;
   const factor = 1 + sign * rng.float(VALUE_SHIFT_MIN, VALUE_SHIFT_MAX);
   return {
      taxable: roundRupees(tax.taxable * factor),
      igst: roundRupees(tax.igst * factor),
      cgst: roundRupees(tax.cgst * factor),
      sgst: roundRupees(tax.sgst * factor),
      cess: roundRupees(tax.cess * factor),
   };
}

/**
 * Purpose: paise-level rounding drift on every non-zero head, within
 * the matcher's tolerance.
 */
export function driftRounding(rng: Rng, tax: TaxAmounts): TaxAmounts {
   const drift = (v: number) =>
      v === 0 ? 0 : roundRupees(v + rng.float(-ROUNDING_DRIFT, ROUNDING_DRIFT));
   return {
      taxable: drift(tax.taxable),
      igst: drift(tax.igst),
      cgst: drift(tax.cgst),
      sgst: drift(tax.sgst),
      cess: drift(tax.cess),
   };
}

/**
 * Purpose: move a date one day either way, staying inside days 1-28.
 */
export function shiftDate(rng: Rng, isoDate: string): string {
   const day = Number(isoDate.slice(8, 10));
   const moved = Math.min(28, Math.max(1, day + (rng.chance(0.5) ? 1 : -1)));
   return `${isoDate.slice(0, 8)}${String(moved).padStart(2, '0')}`;
}
