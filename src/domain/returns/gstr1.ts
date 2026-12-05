/**
 * GSTR-1.
 *
 * Purpose: the sales return, built from the month's sales register:
 * invoices to registered buyers (B2B) one by one, large sales to
 * buyers in another state without a GSTIN (B2CL) one by one, and all
 * other sales without a GSTIN (B2CS) summed by state and rate. The
 * same totals are the tax on sales in GSTR-3B Table 3.1(a), so the two
 * returns cannot disagree. Exported as the JSON the portal's offline
 * tool takes.
 */
import { formatPeriod, parsePeriod } from '@/domain/gst/period';
import { cleanGstin, isValidGstin } from '@/domain/gst/gstin';
import { roundRupees } from '@/domain/gst/money';
import type { TaxAmounts, TaxCredit } from '@/domain/gst/types';

export interface Sale {
   id: string;
   buyerGstin: string; // '' for a buyer without a GSTIN
   buyerName: string;
   invoiceNo: string;
   date: string; // ISO
   pos: string; // place of supply, two-digit state code
   value: number;
   tax: TaxAmounts;
}

export type Gstr1SectionId = 'b2b' | 'b2cl' | 'b2cs';

export interface Gstr1Section {
   id: Gstr1SectionId;
   label: string;
   invoices: number;
   taxable: number;
   tax: TaxCredit;
}

export interface Gstr1Summary {
   period: string;
   sections: Gstr1Section[];
   outward: { taxable: number; tax: TaxCredit }; // feeds 3B Table 3.1(a)
   warnings: string[];
}

// ----- A sale to another state without a GSTIN above this value is
// ----- reported invoice by invoice (B2CL), from August 2024.
export const B2CL_LIMIT = 100000;
const RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
const PERCENT = 100;
const ITEM_NUM_BASE = 100;
const WARNINGS_SHOWN = 12;

const LABELS: Record<Gstr1SectionId, string> = {
   b2b: 'To registered buyers (B2B)',
   b2cl: 'Large sales to other states, no GSTIN (B2CL)',
   b2cs: 'Other sales, no GSTIN (B2CS)',
};

/**
 * Purpose: the GST rate of a sale, snapped to the nearest real rate.
 */
export function rateOf(tax: TaxAmounts): number {
   if (tax.taxable <= 0) return 0;
   const exact = ((tax.igst + tax.cgst + tax.sgst) / tax.taxable) * PERCENT;
   return RATES.reduce((best, r) =>
      Math.abs(r - exact) < Math.abs(best - exact) ? r : best,
   );
}

/**
 * Purpose: which section of GSTR-1 a sale goes in.
 */
export function sectionOf(sale: Sale, sellerState: string): Gstr1SectionId {
   if (sale.buyerGstin) return 'b2b';
   const interState = sale.pos !== sellerState;
   return interState && sale.value > B2CL_LIMIT ? 'b2cl' : 'b2cs';
}

/**
 * Purpose: what looks wrong with a sale, if anything.
 */
function saleWarning(sale: Sale, sellerState: string): string | null {
   const name = `Invoice ${sale.invoiceNo}`;
   if (sale.buyerGstin && !isValidGstin(sale.buyerGstin)) {
      return `${name}: buyer GSTIN ${sale.buyerGstin} fails its check.`;
   }
   const interState = sale.pos !== sellerState;
   if (interState && sale.tax.cgst + sale.tax.sgst > 0) {
      return `${name}: CGST + SGST charged on a sale to another state.`;
   }
   if (!interState && sale.tax.igst > 0) {
      return `${name}: IGST charged on a sale within the state.`;
   }
   return null;
}

/**
 * Purpose: add a sale's tax to a running total.
 */
function addTax(total: TaxCredit, tax: TaxAmounts): TaxCredit {
   return {
      igst: roundRupees(total.igst + tax.igst),
      cgst: roundRupees(total.cgst + tax.cgst),
      sgst: roundRupees(total.sgst + tax.sgst),
      cess: roundRupees(total.cess + tax.cess),
   };
}

/**
 * Purpose: the tax on sales for GSTR-3B Table 3.1(a).
 */
export function outwardOf(sales: Sale[]): {
   taxable: number;
   tax: TaxCredit;
} {
   const zero = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
   return {
      taxable: roundRupees(sales.reduce((n, s) => n + s.tax.taxable, 0)),
      tax: sales.reduce((t, s) => addTax(t, s.tax), zero),
   };
}

/**
 * Purpose: the section-wise summary and the 3.1(a) totals.
 */
export function summariseGstr1(
   sales: Sale[],
   sellerGstin: string,
   period: string,
): Gstr1Summary {
   const state = sellerGstin.slice(0, 2);
   const zero = { igst: 0, cgst: 0, sgst: 0, cess: 0 };
   const sections = (['b2b', 'b2cl', 'b2cs'] as const).map((id) => {
      const list = sales.filter((s) => sectionOf(s, state) === id);
      return {
         id,
         label: LABELS[id],
         invoices: list.length,
         taxable: roundRupees(list.reduce((n, s) => n + s.tax.taxable, 0)),
         tax: list.reduce((t, s) => addTax(t, s.tax), zero),
      };
   });
   const warnings = sales
      .map((s) => saleWarning(s, state))
      .filter((w): w is string => w !== null);
   return {
      period,
      sections,
      outward: outwardOf(sales),
      warnings: warnings.slice(0, WARNINGS_SHOWN),
   };
}

/**
 * Purpose: a date as the portal writes it (dd-mm-yyyy).
 */
function portalDate(iso: string): string {
   return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
}

/**
 * Purpose: the one-line item block the portal expects per invoice.
 */
function items(sale: Sale, interState: boolean) {
   const rt = rateOf(sale.tax);
   const det = interState
      ? {
           txval: sale.tax.taxable,
           rt,
           iamt: sale.tax.igst,
           csamt: sale.tax.cess,
        }
      : {
           txval: sale.tax.taxable,
           rt,
           camt: sale.tax.cgst,
           samt: sale.tax.sgst,
           csamt: sale.tax.cess,
        };
   return [{ num: rt * ITEM_NUM_BASE + 1, itm_det: det }];
}

/**
 * Purpose: GSTR-1 as the JSON the portal's offline tool imports.
 */
export function toGstr1Json(
   sales: Sale[],
   sellerGstin: string,
   period: string,
): string {
   const state = sellerGstin.slice(0, 2);
   const parsed = parsePeriod(period);
   const fp = parsed ? formatPeriod(parsed.month, parsed.year) : period;
   const byBuyer = new Map<string, Sale[]>();
   const byPos = new Map<string, Sale[]>();
   const small = new Map<string, Record<string, number | string>>();
   for (const sale of sales) {
      const section = sectionOf(sale, state);
      const inter = sale.pos !== state;
      if (section === 'b2b') {
         const ctin = cleanGstin(sale.buyerGstin);
         byBuyer.set(ctin, [...(byBuyer.get(ctin) ?? []), sale]);
      } else if (section === 'b2cl') {
         byPos.set(sale.pos, [...(byPos.get(sale.pos) ?? []), sale]);
      } else {
         const rt = rateOf(sale.tax);
         const key = `${sale.pos}|${rt}`;
         const row = small.get(key) ?? {
            sply_ty: inter ? 'INTER' : 'INTRA',
            pos: sale.pos,
            typ: 'OE',
            rt,
            txval: 0,
            ...(inter ? { iamt: 0 } : { camt: 0, samt: 0 }),
            csamt: 0,
         };
         const add = (k: string, v: number) => {
            row[k] = roundRupees(Number(row[k] ?? 0) + v);
         };
         add('txval', sale.tax.taxable);
         if (inter) add('iamt', sale.tax.igst);
         else {
            add('camt', sale.tax.cgst);
            add('samt', sale.tax.sgst);
         }
         add('csamt', sale.tax.cess);
         small.set(key, row);
      }
   }
   const invoice = (s: Sale, inter: boolean) => ({
      inum: s.invoiceNo,
      idt: portalDate(s.date),
      val: s.value,
      itms: items(s, inter),
   });
   const doc = {
      gstin: sellerGstin,
      fp,
      b2b: [...byBuyer.entries()].map(([ctin, list]) => ({
         ctin,
         inv: list.map((s) => ({
            ...invoice(s, s.pos !== state),
            pos: s.pos,
            rchrg: 'N',
            inv_typ: 'R',
         })),
      })),
      b2cl: [...byPos.entries()].map(([pos, list]) => ({
         pos,
         inv: list.map((s) => invoice(s, true)),
      })),
      b2cs: [...small.values()],
   };
   return `${JSON.stringify(doc, null, 2)}\n`;
}
