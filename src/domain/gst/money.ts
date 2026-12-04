/**
 * Rupee arithmetic.
 *
 * Purpose: rounding, tolerant comparison and credit totals, so every
 * rule compares money the same way. Pure functions.
 */
import { AMOUNT_TOLERANCE_RUPEES } from '@/domain/gst/constants';
import type { TaxAmounts, TaxCredit } from '@/domain/gst/types';

const PAISE_PER_RUPEE = 100;

/**
 * Purpose: round to paise (2 decimals) without float drift.
 */
export function roundRupees(amount: number): number {
   return Math.round(amount * PAISE_PER_RUPEE) / PAISE_PER_RUPEE;
}

/**
 * Purpose: true when two amounts differ by no more than the tolerance.
 */
export function nearlyEqual(a: number, b: number): boolean {
   return Math.abs(a - b) <= AMOUNT_TOLERANCE_RUPEES;
}

/**
 * Purpose: total input tax credit carried by a bill (all heads + cess).
 */
export function creditOf(tax: TaxCredit): number {
   return roundRupees(tax.igst + tax.cgst + tax.sgst + tax.cess);
}

/**
 * Purpose: the credit heads of a tax split, scaled by a factor (used
 * when only part of a bill's credit can be claimed).
 */
export function scaleCredit(tax: TaxCredit, factor: number): TaxCredit {
   return {
      igst: roundRupees(tax.igst * factor),
      cgst: roundRupees(tax.cgst * factor),
      sgst: roundRupees(tax.sgst * factor),
      cess: roundRupees(tax.cess * factor),
   };
}

/**
 * Purpose: a zero credit split.
 */
export function zeroCredit(): TaxCredit {
   return { igst: 0, cgst: 0, sgst: 0, cess: 0 };
}

/**
 * Purpose: add credit splits head by head.
 */
export function addCredit(a: TaxCredit, b: TaxCredit): TaxCredit {
   return {
      igst: roundRupees(a.igst + b.igst),
      cgst: roundRupees(a.cgst + b.cgst),
      sgst: roundRupees(a.sgst + b.sgst),
      cess: roundRupees(a.cess + b.cess),
   };
}

/**
 * Purpose: true when one side books IGST and the other CGST + SGST
 * (wrong tax head) while totals agree.
 */
export function headsDiffer(a: TaxAmounts, b: TaxAmounts): boolean {
   const igstGap = !nearlyEqual(a.igst, b.igst);
   const localGap = !nearlyEqual(a.cgst + a.sgst, b.cgst + b.sgst);
   return igstGap || localGap;
}
