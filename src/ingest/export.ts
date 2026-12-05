/**
 * File export.
 *
 * Purpose: write bills back out as a GSTR-2B JSON in the portal layout
 * and a purchase register CSV. Used for the demo sample files and the
 * round-trip test (export, import, reconcile, same answer).
 */
import Papa from 'papaparse';
import type { Bill } from '@/domain/gst/types';
import type { Sale } from '@/domain/returns/gstr1';
import { toPortalDate } from '@/ingest/dates';

/**
 * Purpose: GSTR-2B JSON for a buyer and period, suppliers grouped.
 */
export function toGstr2bJson(
   bills: Bill[],
   buyerGstin: string,
   period: string,
): string {
   const bySupplier = new Map<string, Bill[]>();
   for (const bill of bills) {
      const list = bySupplier.get(bill.gstin) ?? [];
      list.push(bill);
      bySupplier.set(bill.gstin, list);
   }
   const b2b = [...bySupplier.entries()].map(([ctin, list]) => ({
      ctin,
      trdnm: list[0]?.supplierName ?? ctin,
      inv: list.map((b) => ({
         inum: b.invoiceNo,
         typ: 'R',
         dt: toPortalDate(b.date),
         val: b.value,
         pos: buyerGstin.slice(0, 2),
         rev: b.reverseCharge ? 'Y' : 'N',
         itcavl: b.itcAvailable ? 'Y' : 'N',
         txval: b.tax.taxable,
         igst: b.tax.igst,
         cgst: b.tax.cgst,
         sgst: b.tax.sgst,
         cess: b.tax.cess,
      })),
   }));
   const doc = {
      data: { gstin: buyerGstin, rtnprd: period, docdata: { b2b } },
   };
   return `${JSON.stringify(doc, null, 2)}\n`;
}

/**
 * Purpose: sales register CSV, as a billing app exports it.
 */
export function toSalesCsv(sales: Sale[]): string {
   const rows = sales.map((s) => ({
      'Invoice No': s.invoiceNo,
      'Invoice Date': toPortalDate(s.date),
      'Customer Name': s.buyerName,
      'Customer GSTIN': s.buyerGstin,
      'Place of Supply': s.pos,
      'Taxable Value': s.tax.taxable,
      IGST: s.tax.igst,
      CGST: s.tax.cgst,
      SGST: s.tax.sgst,
      Cess: s.tax.cess,
      'Invoice Value': s.value,
   }));
   return `${Papa.unparse(rows)}\n`;
}

/**
 * Purpose: outstanding payables CSV: the register layout plus the
 * amount still owed on each bill.
 */
export function toPayablesCsv(bills: Bill[]): string {
   const rows = bills.map((b) => ({
      'Supplier GSTIN': b.gstin,
      'Supplier Name': b.supplierName,
      'Invoice No': b.invoiceNo,
      'Invoice Date': toPortalDate(b.date),
      'Taxable Value': b.tax.taxable,
      IGST: b.tax.igst,
      CGST: b.tax.cgst,
      SGST: b.tax.sgst,
      Cess: b.tax.cess,
      'Invoice Value': b.value,
      Pending: b.unpaid ?? 0,
   }));
   return `${Papa.unparse(rows)}
`;
}

/**
 * Purpose: purchase register CSV with Tally-style headers.
 */
export function toRegisterCsv(bills: Bill[]): string {
   const rows = bills.map((b) => ({
      'Supplier GSTIN': b.gstin,
      'Supplier Name': b.supplierName,
      'Invoice No': b.invoiceNo,
      'Invoice Date': toPortalDate(b.date),
      'Taxable Value': b.tax.taxable,
      IGST: b.tax.igst,
      CGST: b.tax.cgst,
      SGST: b.tax.sgst,
      Cess: b.tax.cess,
      'Invoice Value': b.value,
      'Reverse Charge': b.reverseCharge ? 'Y' : 'N',
   }));
   return `${Papa.unparse(rows)}\n`;
}
