/**
 * The quarter's GSTR-3B.
 *
 * Purpose: a quarterly filer (QRMP) pays month by month but files one
 * return for three months. This adds the three months' own figures up,
 * table by table, sets the quarter's credit off against the quarter's
 * tax, and takes off what PMT-06 already deposited. A month Milaan has
 * no figures for is named and stops the filing; it is never counted as
 * zero.
 */
import { formatRupees } from '@/domain/gst/format';
import { addCredit, roundRupees, zeroCredit } from '@/domain/gst/money';
import { periodLabel } from '@/domain/gst/period';
import { quarterLabel, quarterOf } from '@/domain/gst/qrmp';
import type { TaxCredit } from '@/domain/gst/types';
import {
   settle,
   type FilingCheck,
   type Gstr3bDraft,
   type OutwardSupplies,
} from '@/domain/returns/gstr3b';

// ----- One month's part of the quarterly return, kept when its PMT-06
// ----- is paid so later uploads cannot change it.
export interface MonthFigures {
   period: string;
   outward: OutwardSupplies; // Table 3.1(a)
   inwardRcm: OutwardSupplies; // Table 3.1(d)
   itcAvailable: TaxCredit; // Table 4A, reclaims left out
   itcRcm: TaxCredit;
   itcReversed: TaxCredit;
   itcReclaimed: TaxCredit;
   itcIneligible: TaxCredit;
}

// ----- An earlier month of the quarter: what PMT-06 deposited and, for
// ----- months paid through Milaan, the figures behind it.
export interface PaidMonth {
   period: string;
   cash: number;
   figures: MonthFigures | null;
}

/**
 * Purpose: the part of a month's draft the quarter needs.
 */
export function monthFigures(draft: Gstr3bDraft): MonthFigures {
   return {
      period: draft.period,
      outward: draft.outward,
      inwardRcm: draft.inwardRcm,
      itcAvailable: draft.itcAvailable,
      itcRcm: draft.itcRcm,
      itcReversed: draft.itcReversed,
      itcReclaimed: draft.itcReclaimed,
      itcIneligible: draft.itcIneligible,
   };
}

/**
 * Purpose: supplies of several months as one.
 */
function addSupplies(list: OutwardSupplies[]): OutwardSupplies {
   return {
      taxable: roundRupees(list.reduce((sum, s) => sum + s.taxable, 0)),
      tax: list.reduce((sum, s) => addCredit(sum, s.tax), zeroCredit()),
   };
}

/**
 * Purpose: the quarter's return from its last month's draft and the
 * months already paid. The rule 37 bills stay the last month's, since
 * the earlier months' were recorded when their PMT-06 was paid.
 */
export function quarterDraft(
   last: Gstr3bDraft,
   paid: PaidMonth[],
): Gstr3bDraft {
   const earlier = quarterOf(last.period).filter((p) => p !== last.period);
   const known = earlier.flatMap(
      (p) => paid.find((m) => m.period === p)?.figures ?? [],
   );
   const missing = earlier.filter((p) => !known.some((m) => m.period === p));
   const months = [...known, monthFigures(last)];
   const credit = (pick: (m: MonthFigures) => TaxCredit) =>
      months.reduce((sum, m) => addCredit(sum, pick(m)), zeroCredit());
   const figures = {
      outward: addSupplies(months.map((m) => m.outward)),
      inwardRcm: addSupplies(months.map((m) => m.inwardRcm)),
      itcAvailable: credit((m) => m.itcAvailable),
      itcRcm: credit((m) => m.itcRcm),
      itcReversed: credit((m) => m.itcReversed),
      itcReclaimed: credit((m) => m.itcReclaimed),
   };
   const settled = settle(figures);
   const paidEarlier = roundRupees(
      paid
         .filter((m) => earlier.includes(m.period))
         .reduce((sum, m) => sum + m.cash, 0),
   );
   const checks = [
      ...last.checks,
      quarterCheck(last.period, missing, settled.cashTotal, paidEarlier),
   ];
   return {
      ...last,
      ...figures,
      ...settled,
      itcIneligible: credit((m) => m.itcIneligible),
      months,
      quarterCash: settled.cashTotal,
      paidEarlier,
      cashTotal: roundRupees(Math.max(0, settled.cashTotal - paidEarlier)),
      checks,
      canFile: checks.every((c) => c.status !== 'block'),
   };
}

/**
 * Purpose: whether all three months are in the return, in words.
 */
function quarterCheck(
   period: string,
   missing: string[],
   cash: number,
   paid: number,
): FilingCheck {
   const id = 'qrmp';
   const quarter = quarterLabel(period);
   if (missing.length > 0) {
      const names = missing.map(periodLabel).join(' and ');
      return {
         id,
         status: 'block',
         message:
            `The return for ${quarter} needs all three months. Milaan has ` +
            `no paid PMT-06 for ${names}: upload that month’s files, approve ` +
            'its PMT-06 and enter the CIN once it is paid.',
      };
   }
   const over = roundRupees(paid - cash);
   return {
      id,
      status: 'pass',
      message:
         `All three months of ${quarter} added up: ${formatRupees(cash)} in ` +
         `cash for the quarter, ${formatRupees(paid)} already paid by PMT-06` +
         (over > 0
            ? `. The extra ${formatRupees(over)} stays in your cash ledger.`
            : '.'),
   };
}
