/**
 * Bill identity.
 *
 * Purpose: what makes two bills "the same bill": supplier GSTIN plus
 * normalised invoice number, and whether their amounts agree.
 */
import { cleanGstin } from '@/domain/gst/gstin';
import { normaliseInvoiceNo } from '@/domain/gst/invoiceNo';
import { creditOf, nearlyEqual } from '@/domain/gst/money';
import type { Bill } from '@/domain/gst/types';

/**
 * Purpose: identity key of a bill.
 */
export function billKey(bill: Bill): string {
   return `${cleanGstin(bill.gstin)}|${normaliseInvoiceNo(bill.invoiceNo)}`;
}

/**
 * Purpose: taxable value and total credit agree within tolerance.
 */
export function amountsAgree(a: Bill, b: Bill): boolean {
   return (
      nearlyEqual(a.tax.taxable, b.tax.taxable) &&
      nearlyEqual(creditOf(a.tax), creditOf(b.tax))
   );
}
