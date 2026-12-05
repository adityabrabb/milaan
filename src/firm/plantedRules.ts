/**
 * Rule bills for the demo month.
 *
 * Purpose: two bills the generator does not draw, added to the demo so
 * the rules show on screen: a lawyer's bill under reverse charge (the
 * shop pays the tax itself and claims it back) and a supplier's bill
 * from last financial year that reached 2B only after the 30 November
 * limit of section 16(4), so its credit is lost. Also the demo's unpaid
 * bills, for the 180-day rule (rule 37).
 */
import { cleanGstin, gstinCheckChar } from '@/domain/gst/gstin';
import { normaliseInvoiceNo } from '@/domain/gst/invoiceNo';
import { addDays, previousPeriod } from '@/domain/gst/period';
import type { Bill, TaxAmounts } from '@/domain/gst/types';
import { periodEnd, type Reversal } from '@/domain/returns/rule37';

// ----- CGST and SGST at 9% each on an intra-state bill.
const HALF_RATE = 0.09;
const RCM_TAXABLE = 25000;
const BARRED_TAXABLE = 42000;
const LIMIT_MONTH_DAY = '11-30';

/**
 * Purpose: a valid GSTIN from a 14-character body.
 */
function gstin(body: string): string {
   return `${body}${gstinCheckChar(body) ?? '0'}`;
}

/**
 * Purpose: intra-state tax on a taxable value.
 */
function intraState(taxable: number): TaxAmounts {
   const half = Math.round(taxable * HALF_RATE);
   return { taxable, igst: 0, cgst: half, sgst: half, cess: 0 };
}

/**
 * Purpose: the same bill as booked and as the supplier reported it.
 */
function bothSides(bill: Omit<Bill, 'id' | 'source'>, tag: string) {
   const register: Bill = { ...bill, id: `R-${tag}`, source: 'register' };
   const portal: Bill = { ...bill, id: `P-${tag}`, source: 'gstr2b' };
   return { register, portal };
}

/**
 * Purpose: the two rule bills for a month, for a business in this state.
 */
export function ruleBills(
   period: string,
   state: string,
   today: string,
): { register: Bill[]; portal: Bill[] } {
   const month = period.slice(0, 2);
   const year = period.slice(2);
   const rcmTax = intraState(RCM_TAXABLE);
   const rcm = bothSides(
      {
         gstin: gstin(`${state}AAKFS4417Q1Z`),
         supplierName: 'Sharma & Associates (advocates)',
         invoiceNo: `SA/${year}/118`,
         date: `${year}-${month}-12`,
         value: RCM_TAXABLE + rcmTax.cgst + rcmTax.sgst,
         tax: rcmTax,
         period,
         itcAvailable: true,
         reverseCharge: true,
      },
      'RCM-1',
   );
   // ----- A bill whose limit has passed: February of the latest year
   // ----- whose 30 November is already behind us.
   const thisYear = Number(today.slice(0, 4));
   const barredYear =
      today > `${thisYear}-${LIMIT_MONTH_DAY}` ? thisYear : thisYear - 1;
   const oldTax = intraState(BARRED_TAXABLE);
   const barred = bothSides(
      {
         gstin: gstin(`${state}AADFD2290M1Z`),
         supplierName: 'Deccan Traders',
         invoiceNo: `DT-${barredYear}-0417`,
         date: `${barredYear}-02-18`,
         value: BARRED_TAXABLE + oldTax.cgst + oldTax.sgst,
         tax: oldTax,
         period,
         itcAvailable: true,
      },
      'OLD-1',
   );
   return {
      register: [rcm.register, barred.register],
      portal: [rcm.portal, barred.portal],
   };
}

// ----- Unpaid bills for the demo: three past 180 days (one part paid),
// ----- a few recent ones still in time, and one reversed last month
// ----- that has been paid since.
const OLD_BILL_DAYS = [205, 230, 262];
const OLD_TAXABLE = [64000, 38500, 51000];
const PART_PAID_SHARE = 0.4;
const RECENT_UNPAID = 6;
const PAID_SINCE_DAYS = 214;
const PAID_SINCE_TAXABLE = 29000;

/**
 * Purpose: an old bill from a supplier that also sold this month.
 */
function oldBill(
   from: Bill,
   date: string,
   taxable: number,
   n: number,
   period: string,
   state: string,
): Bill {
   const gstin = cleanGstin(from.gstin);
   const local = intraState(taxable);
   // ----- A supplier from another state charges IGST instead.
   const tax = gstin.startsWith(state)
      ? local
      : { ...local, igst: local.cgst + local.sgst, cgst: 0, sgst: 0 };
   const value = taxable + tax.igst + tax.cgst + tax.sgst;
   return {
      id: `PAY-${n}`,
      source: 'register',
      gstin,
      supplierName: from.supplierName,
      invoiceNo: `${from.invoiceNo.replace(/[^A-Za-z]+$/, '')}-${n}${date.slice(5, 7)}`,
      date,
      value,
      tax,
      period,
      itcAvailable: true,
      unpaid: value,
   };
}

/**
 * Purpose: the demo's outstanding payables and last month's reversal.
 */
export function demoPayables(
   register: Bill[],
   period: string,
   state: string,
): { payables: Bill[]; reversals: Reversal[] } {
   const end = periodEnd(period);
   const old = OLD_BILL_DAYS.map((days, i) => {
      const from = register[(i + 1) * 7] ?? register[0];
      if (!from) throw new Error('empty register');
      const bill = oldBill(
         from,
         addDays(end, -days),
         OLD_TAXABLE[i] ?? 0,
         i + 1,
         period,
         state,
      );
      return i === 1
         ? { ...bill, unpaid: Math.round(bill.value * PART_PAID_SHARE) }
         : bill;
   });
   const recent = register
      .filter((b) => !b.reverseCharge)
      .slice(0, RECENT_UNPAID)
      .map((b) => ({ ...b, unpaid: b.value }));
   const paidFrom = register[3] ?? register[0];
   if (!paidFrom) throw new Error('empty register');
   const paid = oldBill(
      paidFrom,
      addDays(end, -PAID_SINCE_DAYS),
      PAID_SINCE_TAXABLE,
      9,
      period,
      state,
   );
   const reversal: Reversal = {
      key: `${paid.gstin}|${normaliseInvoiceNo(paid.invoiceNo)}`,
      gstin: paid.gstin,
      supplierName: paid.supplierName,
      invoiceNo: paid.invoiceNo,
      date: paid.date,
      unpaid: paid.value,
      credit: {
         igst: paid.tax.igst,
         cgst: paid.tax.cgst,
         sgst: paid.tax.sgst,
         cess: 0,
      },
      reversedIn: previousPeriod(period),
      reclaimedIn: null,
   };
   return { payables: [...old, ...recent], reversals: [reversal] };
}
