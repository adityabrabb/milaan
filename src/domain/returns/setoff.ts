/**
 * Credit set-off.
 *
 * Purpose: use input tax credit against output tax in the order the
 * law sets (CGST Act s.49 with rule 88A): IGST credit first (against
 * IGST, then CGST, then SGST); then CGST credit (CGST, then IGST);
 * then SGST credit (SGST, then IGST). CGST and SGST never cross. Cess
 * credit only pays cess. What output is left is paid in cash; what
 * credit is left carries forward.
 */
import { roundRupees } from '@/domain/gst/money';
import type { TaxCredit } from '@/domain/gst/types';

export interface SetOffResult {
   creditUsed: TaxCredit;
   cashPayable: TaxCredit;
   carryForward: TaxCredit;
}

type Head = keyof TaxCredit;

// ----- For each credit head, the output heads it may pay, in order.
const SET_OFF_ORDER: [Head, Head[]][] = [
   ['igst', ['igst', 'cgst', 'sgst']],
   ['cgst', ['cgst', 'igst']],
   ['sgst', ['sgst', 'igst']],
   ['cess', ['cess']],
];

/**
 * Purpose: set credit off against output tax. Inputs are not changed.
 */
export function setOff(output: TaxCredit, credit: TaxCredit): SetOffResult {
   const owed = { ...output };
   const left = { ...credit };
   const used: TaxCredit = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
   for (const [from, targets] of SET_OFF_ORDER) {
      for (const to of targets) {
         const amount = Math.min(left[from], owed[to]);
         left[from] = roundRupees(left[from] - amount);
         owed[to] = roundRupees(owed[to] - amount);
         used[from] = roundRupees(used[from] + amount);
      }
   }
   return { creditUsed: used, cashPayable: owed, carryForward: left };
}
