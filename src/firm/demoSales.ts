/**
 * Demo sales register.
 *
 * Purpose: the demo shop's month of sales as invoices, so GSTR-1 has
 * something real to show: wholesale bills to registered shops (B2B),
 * two large sales to buyers in other states without a GSTIN (B2CL),
 * and each day's counter sales as one cash memo (B2CS). Their totals
 * are exactly the demo's tax on sales.
 */
import { gstinCheckChar } from '@/domain/gst/gstin';
import { roundRupees } from '@/domain/gst/money';
import { addDays } from '@/domain/gst/period';
import type { TaxCredit } from '@/domain/gst/types';
import { B2CL_LIMIT, type Sale } from '@/domain/returns/gstr1';
import { periodEnd } from '@/domain/returns/rule37';
import { Rng } from '@/synth/rng';

const SEED = 2027;
const GST_RATE = 0.18;
// ----- Shares of taxable sales: wholesale, large out-of-state sales.
const B2B_SHARE = 0.35;
const B2B_INVOICES = 18;
const B2CL_TAXABLE = [135000, 112000];
const OTHER_STATES = ['29', '30'];
// ----- Largest cash memo to another state, safely under the B2CL limit.
const MEMO_LIMIT = 90000;
const BUYERS = [
   ['Laxmi Provision Stores', 'AAEFL2211K1Z'],
   ['Shree Ganesh Kirana', 'ABCFS7302P1Z'],
   ['New Bharat General Store', 'AAJFN6158C1Z'],
   ['Om Sai Mart', 'ADDFO4471R1Z'],
   ['Jai Hind Traders', 'AAGFJ9013M1Z'],
   ['Patil Super Shoppe', 'AAMFP5520D1Z'],
] as const;

/**
 * Purpose: a sale with GST at 18%, within the state or across.
 */
function sale(
   n: number,
   date: string,
   taxable: number,
   pos: string,
   state: string,
   buyer: { gstin: string; name: string },
): Sale {
   const tax = roundRupees(taxable * GST_RATE);
   const half = roundRupees(tax / 2);
   const split =
      pos === state
         ? { igst: 0, cgst: half, sgst: half }
         : { igst: tax, cgst: 0, sgst: 0 };
   return {
      id: `S-${String(n).padStart(4, '0')}`,
      buyerGstin: buyer.gstin,
      buyerName: buyer.name,
      invoiceNo: `DKM/${date.slice(2, 4)}/${String(n).padStart(4, '0')}`,
      date,
      pos,
      value: roundRupees(taxable + split.igst + split.cgst + split.sgst),
      tax: { taxable, ...split, cess: 0 },
   };
}

/**
 * Purpose: the demo month's sales, summing to the given tax on sales.
 */
export function demoSales(
   period: string,
   state: string,
   outward: { taxable: number; tax: TaxCredit },
): Sale[] {
   const rng = new Rng(SEED);
   const end = periodEnd(period);
   const days = Number(end.slice(8, 10));
   const first = `${end.slice(0, 8)}01`;
   const sales: Sale[] = [];
   const add = (
      date: string,
      taxable: number,
      pos: string,
      buyer: { gstin: string; name: string },
   ) => sales.push(sale(sales.length + 1, date, taxable, pos, state, buyer));
   // ----- Wholesale to registered shops in the same state.
   const b2b = outward.taxable * B2B_SHARE;
   for (let i = 0; i < B2B_INVOICES; i += 1) {
      const [name, body] = BUYERS[i % BUYERS.length] ?? BUYERS[0];
      const gstin = `${state}${body}${gstinCheckChar(`${state}${body}`) ?? '0'}`;
      add(
         addDays(first, rng.int(0, days - 1)),
         roundRupees((b2b / B2B_INVOICES) * rng.float(0.7, 1.3)),
         state,
         { gstin, name },
      );
   }
   // ----- Two large sales to other states, buyers without a GSTIN.
   B2CL_TAXABLE.forEach((taxable, i) => {
      add(
         addDays(first, rng.int(0, days - 1)),
         Math.max(taxable, B2CL_LIMIT),
         OTHER_STATES[i] ?? state,
         { gstin: '', name: 'Walk-in buyer' },
      );
   });
   // ----- Counter sales: one cash memo a day, the rest of the month.
   const done = sales.reduce((n, s) => n + s.tax.taxable, 0);
   const igstDone = sales.reduce((n, s) => n + s.tax.igst, 0);
   const interLeft = Math.max(0, outward.tax.igst - igstDone) / GST_RATE;
   const intraLeft = Math.max(0, outward.taxable - done - interLeft);
   for (let d = 0; d < days; d += 1) {
      const date = addDays(first, d);
      add(date, roundRupees(intraLeft / days), state, {
         gstin: '',
         name: 'Counter sales',
      });
   }
   // ----- Sales to other states without a GSTIN, each memo under the
   // ----- B2CL limit so they are summed by state (B2CS).
   const memos = Math.ceil((interLeft * (1 + GST_RATE)) / MEMO_LIMIT);
   for (let m = 0; m < memos; m += 1) {
      add(
         addDays(first, m % days),
         roundRupees(interLeft / memos),
         OTHER_STATES[m % OTHER_STATES.length] ?? state,
         { gstin: '', name: 'Counter sales, other states' },
      );
   }
   return sales.sort((a, b) => a.date.localeCompare(b.date));
}
