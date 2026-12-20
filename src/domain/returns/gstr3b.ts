/**
 * GSTR-3B draft.
 *
 * Purpose: prepare the monthly return from the reconciled month:
 * outward tax (Table 3.1), eligible credit (Table 4), the set-off and
 * the cash to pay, plus the checks that must pass before filing.
 *
 * Reverse-charge bills add their tax to Table 3.1(d), paid in cash
 * (credit cannot pay it), and their credit to Table 4A(3). Credit past
 * the section 16(4) time limit, or that 2B marks unavailable, is shown
 * as ineligible (4D). Simplification (stated in the UI): Table 4 is
 * built from bill-level reconciliation, so blocked credit is shown in
 * 4D rather than claimed and reversed (4A then 4B). Credit on bills
 * unpaid after 180 days is reversed in 4(B)(2) and claimed back once
 * paid (rule 37).
 */
import {
   addCredit,
   creditOf,
   roundRupees,
   zeroCredit,
} from '@/domain/gst/money';
import { formatRupees } from '@/domain/gst/format';
import type { FilingForm } from '@/domain/gst/qrmp';
import type { MonthFigures } from '@/domain/returns/quarter';
import { daysBetween, gstr3bDueDate } from '@/domain/gst/period';
import type { Bill, TaxCredit } from '@/domain/gst/types';
import type { Finding } from '@/domain/recon/types';
import { plural } from '@/lib/text';
import {
   creditOfAll,
   noRule37,
   rupeesOf,
   type Rule37Result,
} from '@/domain/returns/rule37';
import { checkOverClaim } from '@/domain/returns/overClaim';
import { setOff, type SetOffResult } from '@/domain/returns/setoff';

// ----- Outward supplies of the month (from the sales register).
export interface OutwardSupplies {
   taxable: number;
   tax: TaxCredit;
}

// ----- Bills an over-claim names before it says "and n more".
const OVERCLAIM_NAMED = 3;

export type CheckStatus = 'pass' | 'warn' | 'block';

export interface FilingCheck {
   id: string;
   status: CheckStatus;
   message: string;
}

export interface Gstr3bDraft {
   period: string;
   dueDate: string;
   daysLeft: number;
   outward: OutwardSupplies; // Table 3.1(a)
   inwardRcm: OutwardSupplies; // Table 3.1(d), paid in cash
   itcAvailable: TaxCredit; // Table 4A, every head claimed
   itcRcm: TaxCredit; // Table 4A(3), part of itcAvailable
   itcReversed: TaxCredit; // Table 4(B)(2): unpaid after 180 days
   itcReclaimed: TaxCredit; // paid since: claimed back in 4A(5)
   itcNet: TaxCredit; // Table 4C, what the set-off uses
   rule37: Rule37Result; // the bills behind the two lines above
   itcIneligible: TaxCredit; // Table 4D
   itcDeferred: number; // moves to next month, not in this return
   setOff: SetOffResult;
   cashTotal: number;
   checks: FilingCheck[];
   canFile: boolean;
   // ----- Set by applyScheme for quarterly filers (QRMP).
   form?: FilingForm;
   quarter?: string; // e.g. "Oct–Dec 2026"
   paidEarlier?: number; // PMT-06 deposits this quarter
   // ----- On a quarterly return the tables above are the quarter's.
   months?: MonthFigures[]; // the months added up, first to last
   quarterCash?: number; // the quarter's cash before PMT-06 deposits
}

// ----- What the set-off needs, for a month or a quarter.
export interface ReturnFigures {
   outward: OutwardSupplies;
   itcAvailable: TaxCredit;
   itcRcm: TaxCredit;
   itcReversed: TaxCredit;
   itcReclaimed: TaxCredit;
}

const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;

/**
 * Purpose: net credit, set-off and cash for a return's figures. Rule
 * 37: unpaid credit comes off, paid-up credit comes back; a head that
 * goes below zero is paid back in cash. Reverse-charge tax is paid in
 * cash on top of the set-off.
 */
export function settle(f: ReturnFigures): {
   itcNet: TaxCredit;
   setOff: SetOffResult;
   cashTotal: number;
} {
   const net = zeroCredit();
   let payBack = 0;
   for (const h of HEADS) {
      const value = f.itcAvailable[h] - f.itcReversed[h] + f.itcReclaimed[h];
      net[h] = roundRupees(Math.max(0, value));
      payBack += Math.max(0, -value);
   }
   const result = setOff(f.outward.tax, net);
   return {
      itcNet: net,
      setOff: result,
      cashTotal: roundRupees(
         creditOf(result.cashPayable) + creditOf(f.itcRcm) + payBack,
      ),
   };
}

/**
 * Purpose: build the draft for one period as of a date. `portal` is the
 * period's own GSTR-2B, which the claim is checked against.
 */
export function draftGstr3b(
   period: string,
   findings: Finding[],
   portal: Bill[],
   outward: OutwardSupplies,
   todayIso: string,
   dueOverride: string | null = null,
   unpaid: Rule37Result = noRule37(),
): Gstr3bDraft {
   let available = zeroCredit();
   let ineligible = zeroCredit();
   let rcm = zeroCredit();
   let rcmTaxable = 0;
   let deferred = 0;
   for (const finding of findings) {
      available = addCredit(available, finding.claimable);
      deferred += finding.creditDeferred;
      if (finding.kind === 'ITC_BLOCKED' || finding.kind === 'TIME_BARRED') {
         ineligible = addCredit(ineligible, finding.portalCredit);
      }
      if (finding.kind === 'REVERSE_CHARGE') {
         rcm = addCredit(rcm, finding.claimable);
         rcmTaxable += finding.taxableValue;
      }
   }
   const figures = {
      outward,
      itcAvailable: available,
      itcRcm: rcm,
      itcReversed: creditOfAll(unpaid.reverse),
      itcReclaimed: creditOfAll(unpaid.reclaim),
   };
   const dueDate = dueOverride ?? gstr3bDueDate(period);
   const supplierCredit = zeroCredit(); // 4A without reverse charge
   for (const h of HEADS) {
      supplierCredit[h] = roundRupees(available[h] - rcm[h]);
   }
   const checks = [
      overClaimCheck(findings, supplierCredit, portal),
      ...filingChecks(findings, dueDate, todayIso),
      ...unpaidChecks(unpaid),
   ];
   return {
      period,
      dueDate,
      daysLeft: daysBetween(todayIso, dueDate),
      ...figures,
      ...settle(figures),
      inwardRcm: { taxable: roundRupees(rcmTaxable), tax: rcm },
      rule37: unpaid,
      itcIneligible: ineligible,
      itcDeferred: roundRupees(deferred),
      checks,
      canFile: checks.every((c) => c.status !== 'block'),
   };
}

/**
 * Purpose: what rule 37 changes in this return, as checks.
 */
function unpaidChecks(unpaid: Rule37Result): FilingCheck[] {
   const checks: FilingCheck[] = [];
   if (unpaid.reverse.length > 0) {
      checks.push({
         id: 'rule-37',
         status: 'warn',
         message:
            `${plural(unpaid.reverse.length, 'bill')} unpaid for over 180 ` +
            `days: ${formatRupees(rupeesOf(unpaid.reverse))} of credit ` +
            'reversed (rule 37, Table 4(B)(2)).',
      });
   }
   if (unpaid.reclaim.length > 0) {
      checks.push({
         id: 'rule-37-paid',
         status: 'pass',
         message:
            `${plural(unpaid.reclaim.length, 'bill')} paid since its ` +
            `credit was reversed: ${formatRupees(rupeesOf(unpaid.reclaim))} ` +
            'claimed back.',
      });
   }
   return checks;
}

/**
 * Purpose: whether GSTR-2B backs every rupee claimed. Claiming more is
 * what draws a DRC-01C notice, so it stops the filing.
 */
function overClaimCheck(
   findings: Finding[],
   claimed: TaxCredit,
   portal: Bill[],
): FilingCheck {
   const result = checkOverClaim(findings, claimed, portal);
   if (result.excess <= 0) {
      return {
         id: 'no-overclaim',
         status: 'pass',
         message:
            `${formatRupees(result.claimed)} claimed, checked bill by bill ` +
            `against the ${formatRupees(result.backed)} GSTR-2B allows: no ` +
            'over-claim.',
      };
   }
   const named = result.invoices.slice(0, OVERCLAIM_NAMED).join(', ');
   const more = result.invoices.length - OVERCLAIM_NAMED;
   return {
      id: 'no-overclaim',
      status: 'block',
      message:
         `Over-claim: ${formatRupees(result.excess)} of credit is not ` +
         'backed by GSTR-2B and would draw a DRC-01C notice' +
         (named ? ` (${named}${more > 0 ? ` and ${more} more` : ''})` : '') +
         '.',
   };
}

/**
 * Purpose: what must be true before filing. Blocks stop filing; warns
 * are shown on the approval card.
 */
export function filingChecks(
   findings: Finding[],
   dueDate: string,
   todayIso: string,
): FilingCheck[] {
   const count = (kind: Finding['kind']) =>
      findings.filter((f) => f.kind === kind).length;
   const duplicates = count('DUPLICATE_IN_BOOKS');
   const barred = count('TIME_BARRED');
   const rcmBills = count('REVERSE_CHARGE');
   const unbooked = count('MISSING_IN_BOOKS');
   const missing = count('MISSING_IN_2B');
   const daysLeft = daysBetween(todayIso, dueDate);
   return [
      {
         id: 'duplicates',
         status: duplicates > 0 ? 'block' : 'pass',
         message:
            duplicates > 0
               ? `${plural(duplicates, 'duplicate booking')} to remove first.`
               : 'No duplicate bookings.',
      },
      {
         id: 'unbooked',
         status: unbooked > 0 ? 'warn' : 'pass',
         message:
            unbooked > 0
               ? `${plural(unbooked, 'bill')} in 2B but not in your books.`
               : 'Every 2B bill is in the books.',
      },
      {
         id: 'missing',
         status: missing > 0 ? 'warn' : 'pass',
         message:
            missing > 0
               ? `${plural(missing, 'bill')} not yet in 2B: their credit waits.`
               : 'Every booked bill is in 2B.',
      },
      ...(barred > 0
         ? [
              {
                 id: 'time-limit',
                 status: 'warn' as const,
                 message:
                    `${plural(barred, 'bill')} past the section 16(4) time ` +
                    'limit: their credit is left out.',
              },
           ]
         : []),
      ...(rcmBills > 0
         ? [
              {
                 id: 'reverse-charge',
                 status: 'pass' as const,
                 message:
                    `${plural(rcmBills, 'reverse-charge bill')}: tax paid in ` +
                    'cash (3.1(d)) and claimed back (4A(3)).',
              },
           ]
         : []),
      {
         id: 'deadline',
         status: daysLeft < 0 ? 'warn' : 'pass',
         message:
            daysLeft < 0
               ? `${plural(-daysLeft, 'day')} past the due date: late ` +
                 'fee and interest apply.'
               : `${plural(daysLeft, 'day')} to the due date.`,
      },
   ];
}
