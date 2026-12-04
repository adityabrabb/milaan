/**
 * Test fixtures.
 *
 * Purpose: small hand-built bills for recon tests, so each case reads
 * as the real-world situation it models.
 */
import type { Bill, TaxAmounts } from '@/domain/gst/types';

export const SUPPLIER_A = '27AAPFU0939F1ZV'; // same state as the buyer
export const SUPPLIER_B = '29AAGCB7383J1Z4'; // other state

/**
 * Purpose: intra-state tax at 18% on a taxable value.
 */
export function local(taxable: number): TaxAmounts {
   const half = Math.round(taxable * 0.09 * 100) / 100;
   return { taxable, igst: 0, cgst: half, sgst: half, cess: 0 };
}

/**
 * Purpose: inter-state tax at 18% on a taxable value.
 */
export function interstate(taxable: number): TaxAmounts {
   const igst = Math.round(taxable * 0.18 * 100) / 100;
   return { taxable, igst, cgst: 0, sgst: 0, cess: 0 };
}

/**
 * Purpose: a bill with sensible defaults, overridable per test.
 */
export function bill(overrides: Partial<Bill> & { id: string }): Bill {
   const tax = overrides.tax ?? local(10_000);
   return {
      source: 'register',
      gstin: SUPPLIER_A,
      supplierName: 'Shree Traders',
      invoiceNo: 'INV-1001',
      date: '2026-10-05',
      value: tax.taxable + tax.igst + tax.cgst + tax.sgst + tax.cess,
      period: '102026',
      itcAvailable: true,
      ...overrides,
      tax,
   };
}

/**
 * Purpose: the same bill as the portal sees it.
 */
export function onPortal(b: Bill, id: string): Bill {
   return { ...b, id, source: 'gstr2b' };
}
