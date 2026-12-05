/**
 * GSTR-2B JSON import.
 *
 * Purpose: read the GSTR-2B JSON downloaded from the GST portal into
 * bills. Accepts the portal layout (data.docdata.b2b[].inv[] with
 * invoice-level txval/igst/cgst/sgst/cess) and the older item layout
 * (itms[].itm_det with iamt/camt/samt/csamt), with or without the
 * outer "data" wrapper. Sections other than B2B invoices are counted
 * and reported, not silently dropped.
 */
import { cleanGstin } from '@/domain/gst/gstin';
import { roundRupees } from '@/domain/gst/money';
import { parsePeriod, periodOfDate } from '@/domain/gst/period';
import type { Bill, BillSource, TaxAmounts } from '@/domain/gst/types';
import { parseIndianDate } from '@/ingest/dates';

export interface Gstr2bImport {
   buyerGstin: string | null;
   period: string | null;
   bills: Bill[];
   warnings: string[];
}

type Json = Record<string, unknown>;

// ----- Portal sections this import does not turn into bills yet.
const OTHER_SECTIONS = [
   'b2ba', 'cdnr', 'cdnra', 'isd', 'isda', 'impg', 'impgsez',
];

/**
 * Purpose: parse 2B text or an already-parsed object. Throws only when
 * the input is not JSON or has no B2B section at all.
 */
export function parseGstr2b(
   input: string | unknown,
   source: Extract<BillSource, 'gstr2b' | 'gstr2b-next'>,
   idPrefix: string,
): Gstr2bImport {
   const parsed = typeof input === 'string' ? JSON.parse(input) : input;
   const root = asObject(parsed);
   const data = asObject(root.data ?? root);
   const docdata = asObject(data.docdata ?? data);
   const suppliers = docdata.b2b;
   if (!Array.isArray(suppliers)) {
      throw new Error('No B2B invoice section (docdata.b2b) in this file.');
   }
   const rawPeriod = String(data.rtnprd ?? '');
   const period = parsePeriod(rawPeriod) ? rawPeriod : null;
   const warnings: string[] = [];
   const bills: Bill[] = [];
   for (const supplier of suppliers.map(asObject)) {
      const invoices = Array.isArray(supplier.inv) ? supplier.inv : [];
      for (const invoice of invoices.map(asObject)) {
         const id = `${idPrefix}-${String(bills.length + 1).padStart(4, '0')}`;
         const bill = toBill(supplier, invoice, id, source, period);
         if (typeof bill === 'string') warnings.push(bill);
         else bills.push(bill);
      }
   }
   for (const section of OTHER_SECTIONS) {
      const rows = docdata[section];
      if (Array.isArray(rows) && rows.length > 0) {
         warnings.push(
            `${rows.length} ${section.toUpperCase()} entr(ies) not imported ` +
               '(only B2B invoices are reconciled).',
         );
      }
   }
   return {
      buyerGstin: data.gstin ? cleanGstin(String(data.gstin)) : null,
      period,
      bills,
      warnings,
   };
}

/**
 * Purpose: one invoice to a Bill, or a warning when it is unusable.
 */
function toBill(
   supplier: Json,
   invoice: Json,
   id: string,
   source: Bill['source'],
   period: string | null,
): Bill | string {
   const invoiceNo = String(invoice.inum ?? '').trim();
   const date = parseIndianDate(String(invoice.dt ?? invoice.idt ?? ''));
   if (!invoiceNo || !date) {
      return `Skipped an invoice of ${String(supplier.ctin)}: ` +
         'missing number or date.';
   }
   const tax = taxOf(invoice);
   return {
      id,
      source,
      gstin: cleanGstin(String(supplier.ctin ?? '')),
      supplierName: String(supplier.trdnm ?? supplier.ctin ?? ''),
      invoiceNo,
      date,
      value: num(invoice.val),
      tax,
      period: period ?? periodOfDate(date),
      itcAvailable: String(invoice.itcavl ?? 'Y').toUpperCase() !== 'N',
      ...(String(invoice.rev ?? 'N').toUpperCase() === 'Y'
         ? { reverseCharge: true }
         : {}),
   };
}

/**
 * Purpose: tax amounts from invoice-level fields, else summed items.
 */
function taxOf(invoice: Json): TaxAmounts {
   if (invoice.txval !== undefined) {
      return {
         taxable: num(invoice.txval),
         igst: num(invoice.igst ?? invoice.iamt),
         cgst: num(invoice.cgst ?? invoice.camt),
         sgst: num(invoice.sgst ?? invoice.samt),
         cess: num(invoice.cess ?? invoice.csamt),
      };
   }
   const items = Array.isArray(invoice.items ?? invoice.itms)
      ? ((invoice.items ?? invoice.itms) as unknown[])
      : [];
   const total: TaxAmounts = {
      taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0,
   };
   for (const raw of items.map(asObject)) {
      const item = asObject(raw.itm_det ?? raw);
      total.taxable += num(item.txval);
      total.igst += num(item.igst ?? item.iamt);
      total.cgst += num(item.cgst ?? item.camt);
      total.sgst += num(item.sgst ?? item.samt);
      total.cess += num(item.cess ?? item.csamt);
   }
   return {
      taxable: roundRupees(total.taxable),
      igst: roundRupees(total.igst),
      cgst: roundRupees(total.cgst),
      sgst: roundRupees(total.sgst),
      cess: roundRupees(total.cess),
   };
}

/**
 * Purpose: a finite number from JSON, else 0.
 */
function num(value: unknown): number {
   const n = typeof value === 'number' ? value : Number(value ?? 0);
   return Number.isFinite(n) ? n : 0;
}

/**
 * Purpose: treat a JSON value as an object (empty if it is not one).
 */
function asObject(value: unknown): Json {
   return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Json)
      : {};
}
