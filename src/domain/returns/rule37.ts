/**
 * Unpaid bills (CGST Rules, rule 37).
 *
 * Purpose: credit taken on a bill must be paid back if the supplier is
 * not paid within 180 days of the invoice date: the unpaid share of the
 * credit is reversed in Table 4(B)(2) of the return for the period the
 * 180 days run out (or the first return after). When the bill is paid,
 * the credit is claimed again. Read from an outstanding-payables report.
 */
import {
   addCredit,
   creditOf,
   scaleCredit,
   zeroCredit,
} from '@/domain/gst/money';
import { addDays, daysBetween, nextPeriod } from '@/domain/gst/period';
import { cleanGstin } from '@/domain/gst/gstin';
import { normaliseInvoiceNo } from '@/domain/gst/invoiceNo';
import type { Bill, TaxCredit } from '@/domain/gst/types';

export const PAYMENT_DAYS = 180;

export interface Reversal {
   key: string; // supplier GSTIN | normalised invoice number
   gstin: string;
   supplierName: string;
   invoiceNo: string;
   date: string; // invoice date
   unpaid: number;
   credit: TaxCredit; // the unpaid share of the bill's credit
   reversedIn: string; // period whose return reversed it
   reclaimedIn?: string | null; // period whose return claimed it back
}

export interface Rule37Result {
   reverse: Reversal[]; // reversed in this return
   reclaim: Reversal[]; // reversed earlier, paid since, claimed back
}

/**
 * Purpose: an empty result, for months without a payables report.
 */
export function noRule37(): Rule37Result {
   return { reverse: [], reclaim: [] };
}

/**
 * Purpose: the last day of a period ("112026" -> "2026-11-30").
 */
export function periodEnd(period: string): string {
   const next = nextPeriod(period);
   return addDays(`${next.slice(2)}-${next.slice(0, 2)}-01`, -1);
}

/**
 * Purpose: the key that ties a payable to a past reversal.
 */
function keyOf(bill: { gstin: string; invoiceNo: string }): string {
   return `${cleanGstin(bill.gstin)}|${normaliseInvoiceNo(bill.invoiceNo)}`;
}

/**
 * Purpose: what this period's return reverses and claims back. With no
 * payables report (null) nothing is reversed or claimed back, since an
 * absent report says nothing about what was paid.
 */
export function rule37(
   payables: Bill[] | null,
   past: Reversal[],
   period: string,
): Rule37Result {
   if (!payables) return noRule37();
   const end = periodEnd(period);
   const open = new Map(
      past.filter((r) => !r.reclaimedIn).map((r) => [r.key, r]),
   );
   const unpaid = payables.filter((b) => (b.unpaid ?? 0) > 0);
   const reverse = unpaid
      .filter(
         (b) => daysBetween(b.date, end) > PAYMENT_DAYS && !open.has(keyOf(b)),
      )
      .map((b) => ({
         key: keyOf(b),
         gstin: cleanGstin(b.gstin),
         supplierName: b.supplierName,
         invoiceNo: b.invoiceNo,
         date: b.date,
         unpaid: b.unpaid ?? 0,
         credit: scaleCredit(
            b.tax,
            b.value > 0 ? Math.min(1, (b.unpaid ?? 0) / b.value) : 1,
         ),
         reversedIn: period,
      }));
   const stillOwed = new Set(unpaid.map(keyOf));
   const reclaim = [...open.values()].filter(
      (r) => r.reversedIn !== period && !stillOwed.has(r.key),
   );
   return { reverse, reclaim };
}

/**
 * Purpose: the credit of a list of reversals, head by head.
 */
export function creditOfAll(list: Reversal[]): TaxCredit {
   return list.reduce((sum, r) => addCredit(sum, r.credit), zeroCredit());
}

/**
 * Purpose: total rupees of a list of reversals.
 */
export function rupeesOf(list: Reversal[]): number {
   return creditOf(creditOfAll(list));
}
