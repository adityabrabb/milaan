/**
 * Synthetic bills.
 *
 * Purpose: build one clean purchase bill (tax computed from rate and
 * state codes), and the harmless format noise real registers carry.
 */
import { normaliseInvoiceNo } from '@/domain/gst/invoiceNo';
import { roundRupees } from '@/domain/gst/money';
import type { Bill, BillSource, TaxAmounts } from '@/domain/gst/types';
import {
   CESS_RATE,
   CESS_SHARE,
   GST_RATES,
   TAXABLE_MAX,
   TAXABLE_MIN,
} from '@/synth/catalog';
import type { Rng } from '@/synth/rng';
import { nextInvoiceNo, type Supplier } from '@/synth/suppliers';

const TOP_RATE = 0.28;

/**
 * Purpose: tax split for a taxable value at a rate; IGST across states,
 * CGST + SGST halves within a state.
 */
export function taxFor(
   taxable: number,
   rate: number,
   interState: boolean,
   cessRate: number,
): TaxAmounts {
   const tax = taxable * rate;
   return {
      taxable: roundRupees(taxable),
      igst: interState ? roundRupees(tax) : 0,
      cgst: interState ? 0 : roundRupees(tax / 2),
      sgst: interState ? 0 : roundRupees(tax / 2),
      cess: roundRupees(taxable * cessRate),
   };
}

/**
 * Purpose: invoice total of a tax split.
 */
export function valueOf(tax: TaxAmounts): number {
   return roundRupees(tax.taxable + tax.igst + tax.cgst + tax.sgst + tax.cess);
}

export interface BillDraft {
   supplier: Supplier;
   invoiceNo: string;
   date: string;
   tax: TaxAmounts;
}

/**
 * Purpose: a fresh bill from a supplier on a day of the period.
 * Advances the rng and the supplier's invoice sequence.
 */
export function draftBill(
   rng: Rng,
   supplier: Supplier,
   businessState: string,
   period: { month: number; year: number; fyTag: string },
): BillDraft {
   const rate = rng.pick(GST_RATES);
   const cess = rate === TOP_RATE && rng.chance(CESS_SHARE) ? CESS_RATE : 0;
   const taxable = rng.float(TAXABLE_MIN, TAXABLE_MAX);
   const day = String(rng.int(1, 28)).padStart(2, '0');
   const month = String(period.month).padStart(2, '0');
   return {
      supplier,
      invoiceNo: nextInvoiceNo(supplier, period.fyTag),
      date: `${period.year}-${month}-${day}`,
      tax: taxFor(taxable, rate, supplier.stateCode !== businessState, cess),
   };
}

/**
 * Purpose: materialise a draft as a Bill from one source.
 */
export function toBill(
   draft: BillDraft,
   id: string,
   source: BillSource,
   period: string,
): Bill {
   return {
      id,
      source,
      gstin: draft.supplier.gstin,
      supplierName: draft.supplier.name,
      invoiceNo: draft.invoiceNo,
      date: draft.date,
      value: valueOf(draft.tax),
      tax: { ...draft.tax },
      period,
      itcAvailable: true,
   };
}

/**
 * Purpose: how a clerk might re-type an invoice number without
 * changing which bill it is (case, separators, leading zeros). Returns
 * the original when a variant would change the bill's identity.
 */
export function reformatInvoiceNo(rng: Rng, invoiceNo: string): string {
   const variants = [
      invoiceNo.toLowerCase(),
      invoiceNo.replace(/\//g, '-'),
      invoiceNo.replace(/^INV\/\d{2}-\d{2}\//, 'INV-'),
      invoiceNo.replace(/(\D)0+(\d)/g, '$1$2'),
      invoiceNo.replace(/-/g, ' '),
   ];
   const variant = rng.pick(variants);
   return normaliseInvoiceNo(variant) === normaliseInvoiceNo(invoiceNo)
      ? variant
      : invoiceNo;
}

/**
 * Purpose: how a GSTIN looks when typed carelessly (case, a space)
 * while staying the same GSTIN once cleaned.
 */
export function reformatGstin(rng: Rng, gstin: string): string {
   return rng.chance(0.5)
      ? gstin.toLowerCase()
      : `${gstin.slice(0, 2)} ${gstin.slice(2)}`;
}
