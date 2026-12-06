/**
 * GST record types.
 *
 * Purpose: the inputs to a month's GST work (the GSTR-2B statement from
 * the portal and the business's own purchase register) reduced to one
 * shape, so the matcher never sees source-format details.
 */

// ----- Tax split of one bill, in rupees. Inter-state bills carry IGST;
// intra-state bills carry CGST + SGST in equal halves.
export interface TaxAmounts {
   taxable: number;
   igst: number;
   cgst: number;
   sgst: number;
   cess: number;
}

// ----- Credit-bearing part of a bill (no taxable value).
export type TaxCredit = Omit<TaxAmounts, 'taxable'>;

// ----- Where a bill came from: the portal's GSTR-2B for this period,
// the next period's GSTR-2B, or the business's purchase register.
export type BillSource = 'gstr2b' | 'gstr2b-next' | 'register';

// ----- One purchase bill, from any source.
export interface Bill {
   id: string;
   source: BillSource;
   gstin: string;
   supplierName: string;
   invoiceNo: string;
   date: string; // ISO yyyy-mm-dd
   value: number; // invoice total, tax included
   tax: TaxAmounts;
   period: string; // return period MMYYYY
   itcAvailable: boolean; // 2B flag; register rows default to true
   reverseCharge?: boolean; // the buyer pays this bill's tax (RCM)
   unpaid?: number; // still owed to the supplier (payables report)
}

// ----- The business whose GST work is being done.
export interface Business {
   gstin: string;
   legalName: string;
   stateCode: string; // first two digits of the GSTIN
   filing?: 'monthly' | 'quarterly'; // QRMP when quarterly
}
