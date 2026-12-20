/**
 * Demo workspace.
 *
 * Purpose: a ready-to-run client for the live demo: last month's
 * purchase register and GSTR-2B from the synthetic generator (every
 * error type planted, plus a reverse-charge bill and one past the
 * time limit on credit), a month of sales invoices for GSTR-1, and demo
 * supplier contacts on the reserved .test domain.
 */
import { cleanGstin } from '@/domain/gst/gstin';
import type { Business } from '@/domain/gst/types';
import { creditOf, roundRupees } from '@/domain/gst/money';
import { qrmpDueDate, quarterOf } from '@/domain/gst/qrmp';
import { reconcile } from '@/domain/recon/reconcile';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { monthFigures } from '@/domain/returns/quarter';
import {
   periodOfDate,
   previousPeriod,
   todayInIndia,
} from '@/domain/gst/period';
import { outwardOf } from '@/domain/returns/gstr1';
import { demoSales } from '@/firm/demoSales';
import { demoPayables, ruleBills } from '@/firm/plantedRules';
import { localProfile } from '@/firm/suppliers';
import type {
   Filing,
   MonthInputs,
   SupplierProfile,
   Workspace,
} from '@/firm/types';
import { generateMonth } from '@/synth/generate';

export const DEMO_SEED = 2026;
const DEMO_BILLS = 240;
const DEMO_SUPPLIERS = 28;
// ----- Sales run above purchases; most sales are within the state.
const SALES_MARKUP = 1.35;
const SALES_GST_RATE = 0.18;
const SALES_INTERSTATE_SHARE = 0.2;
// ----- Every n-th supplier gets a demo contact address.
const CONTACT_EVERY = 2;

/**
 * Purpose: a fresh demo workspace for the month before today (IST).
 */
export function demoWorkspace(now: Date): Workspace {
   const period = previousPeriod(periodOfDate(todayInIndia(now)));
   const month = generateMonth({
      seed: DEMO_SEED,
      period,
      bills: DEMO_BILLS,
      suppliers: DEMO_SUPPLIERS,
      mode: 'hard',
   });
   const at = now.toISOString();
   const rules = ruleBills(
      period,
      month.business.gstin.slice(0, 2),
      todayInIndia(now),
   );
   month.register.push(...rules.register);
   month.portal.push(...rules.portal);
   const state = month.business.gstin.slice(0, 2);
   const sales = demoSales(period, state, salesFor(month.register));
   const owed = demoPayables(
      month.register,
      period,
      month.business.gstin.slice(0, 2),
   );
   const inputs: MonthInputs = {
      register: month.register,
      portal: month.portal,
      nextPortal: month.nextPortal,
      outward: outwardOf(sales),
      sales,
      payables: owed.payables,
      sources: [
         {
            kind: 'demo',
            name: `Synthetic month (seed ${DEMO_SEED})`,
            rows:
               month.register.length +
               month.portal.length +
               month.nextPortal.length,
            at,
            notes: ['Generated data with known answers; no real business.'],
         },
      ],
   };
   return {
      version: 1,
      mode: 'demo',
      business: month.business,
      period,
      inputs,
      suppliers: demoContacts(month.register, at),
      syntheticGstins: [
         ...new Set(
            [...month.register, ...month.portal, ...month.nextPortal].map((b) =>
               cleanGstin(b.gstin),
            ),
         ),
      ],
      timesAsked: {},
      runs: [],
      proposals: [],
      outbox: [],
      filings: [],
      reversals: owed.reversals,
      audit: [],
   };
}

/**
 * Purpose: a new client's workspace before any files arrive: the
 * month before today (IST), no bills, nothing decided.
 */
export function emptyWorkspace(business: Business, now: Date): Workspace {
   return {
      version: 1,
      mode: 'live',
      business,
      period: previousPeriod(periodOfDate(todayInIndia(now))),
      inputs: {
         register: [],
         portal: [],
         nextPortal: [],
         outward: { taxable: 0, tax: { igst: 0, cgst: 0, sgst: 0, cess: 0 } },
         sources: [],
      },
      suppliers: {},
      timesAsked: {},
      runs: [],
      proposals: [],
      outbox: [],
      filings: [],
      audit: [],
   };
}

/**
 * Purpose: the demo month under a registered client's own name, for a
 * client who wants to look around before bringing real files.
 */
export function sampleWorkspace(business: Business, now: Date): Workspace {
   const ws = demoWorkspace(now);
   ws.business = business;
   ws.mode = 'sample';
   if (business.filing === 'quarterly') {
      ws.filings = samplePaidMonths(business, ws.period);
   }
   // ----- Sales made from the client's own state, so GSTR-1 charges the
   // ----- right heads (same taxable total as the demo).
   const sales = demoSales(ws.period, business.stateCode, ws.inputs.outward);
   ws.inputs.sales = sales;
   ws.inputs.outward = outwardOf(sales);
   ws.inputs.sources[0]?.notes.unshift(
      'Sample bills under your name, to look around.',
   );
   return ws;
}

/**
 * Purpose: the quarter's months before this one for a sample quarterly
 * client, each generated, matched and paid by PMT-06, so the quarterly
 * return has three real months to add up. Newest first.
 */
function samplePaidMonths(business: Business, period: string): Filing[] {
   return quarterOf(period)
      .filter((p) => p < period)
      .map((p) => {
         const month = generateMonth({
            seed: DEMO_SEED + Number(p.slice(0, 2)),
            period: p,
            bills: DEMO_BILLS,
            suppliers: DEMO_SUPPLIERS,
            mode: 'hard',
         });
         const paidOn = qrmpDueDate(p, business.stateCode);
         const draft = draftGstr3b(
            p,
            reconcile(month, paidOn),
            month.portal,
            outwardOf(
               demoSales(p, business.stateCode, salesFor(month.register)),
            ),
            paidOn,
         );
         return {
            period: p,
            reference: `SIM-${p}-SAMPLE`,
            filedAt: `${paidOn}T06:30:00.000Z`,
            cashTotal: draft.cashTotal,
            itcClaimed: creditOf(draft.setOff.creditUsed),
            form: 'PMT06' as const,
            figures: monthFigures(draft),
            mode: 'simulated' as const,
         };
      })
      .reverse();
}

/**
 * Purpose: a plausible month of sales tax from the purchases.
 */
function salesFor(register: MonthInputs['register']) {
   const bought = register.reduce((s, b) => s + b.tax.taxable, 0);
   const taxable = roundRupees(bought * SALES_MARKUP);
   const tax = taxable * SALES_GST_RATE;
   const igst = roundRupees(tax * SALES_INTERSTATE_SHARE);
   const half = roundRupees((tax - igst) / 2);
   return { taxable, tax: { igst, cgst: half, sgst: half, cess: 0 } };
}

/**
 * Purpose: demo contacts for some suppliers (.test is reserved and
 * never delivers), so the queue shows email and manual follow-ups.
 */
function demoContacts(
   register: MonthInputs['register'],
   at: string,
): Record<string, SupplierProfile> {
   const profiles: Record<string, SupplierProfile> = {};
   const seen = [...new Map(register.map((b) => [b.gstin, b])).values()];
   seen.forEach((bill, index) => {
      if (index % CONTACT_EVERY !== 0) return;
      const profile = localProfile(bill.gstin, bill.supplierName, at);
      const handle = bill.supplierName.toLowerCase().replace(/[^a-z]+/g, '.');
      profiles[profile.gstin] = {
         ...profile,
         email: `accounts@${handle.replace(/^\.|\.$/g, '')}.test`,
         contactSource: 'demo data',
      };
   });
   return profiles;
}
