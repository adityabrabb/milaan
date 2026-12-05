/**
 * Rule bills for the demo month.
 *
 * Purpose: two bills the generator does not draw, added to the demo so
 * the rules show on screen: a lawyer's bill under reverse charge (the
 * shop pays the tax itself and claims it back) and a supplier's bill
 * from last financial year that reached 2B only after the 30 November
 * limit of section 16(4), so its credit is lost.
 */
import { gstinCheckChar } from '@/domain/gst/gstin';
import type { Bill, TaxAmounts } from '@/domain/gst/types';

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
