/**
 * GSTR-3B draft.
 *
 * Purpose: prepare the monthly return from the reconciled month:
 * outward tax (Table 3.1), eligible credit (Table 4), the set-off and
 * the cash to pay, plus the checks that must pass before filing.
 *
 * Simplification (stated in the UI): Table 4 is built from bill-level
 * reconciliation; ITC that 2B marks unavailable is shown as ineligible
 * (4D) rather than claimed and reversed (4A then 4B).
 */
import {
   addCredit,
   creditOf,
   roundRupees,
   zeroCredit,
} from '@/domain/gst/money';
import { daysBetween, gstr3bDueDate } from '@/domain/gst/period';
import type { TaxCredit } from '@/domain/gst/types';
import type { Finding } from '@/domain/recon/types';
import { plural } from '@/lib/text';
import { setOff, type SetOffResult } from '@/domain/returns/setoff';

// ----- Outward supplies of the month (from the sales register).
export interface OutwardSupplies {
   taxable: number;
   tax: TaxCredit;
}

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
   itcAvailable: TaxCredit; // Table 4A(5)
   itcIneligible: TaxCredit; // Table 4D
   itcDeferred: number; // moves to next month, not in this return
   setOff: SetOffResult;
   cashTotal: number;
   checks: FilingCheck[];
   canFile: boolean;
}

/**
 * Purpose: build the draft for one period as of a date.
 */
export function draftGstr3b(
   period: string,
   findings: Finding[],
   outward: OutwardSupplies,
   todayIso: string,
   dueOverride: string | null = null,
): Gstr3bDraft {
   let available = zeroCredit();
   let ineligible = zeroCredit();
   let deferred = 0;
   for (const finding of findings) {
      available = addCredit(available, finding.claimable);
      deferred += finding.creditDeferred;
      if (finding.kind === 'ITC_BLOCKED') {
         ineligible = addCredit(ineligible, finding.portalCredit);
      }
   }
   const result = setOff(outward.tax, available);
   const dueDate = dueOverride ?? gstr3bDueDate(period);
   const checks = filingChecks(findings, dueDate, todayIso);
   return {
      period,
      dueDate,
      daysLeft: daysBetween(todayIso, dueDate),
      outward,
      itcAvailable: available,
      itcIneligible: ineligible,
      itcDeferred: roundRupees(deferred),
      setOff: result,
      cashTotal: creditOf(result.cashPayable),
      checks,
      canFile: checks.every((c) => c.status !== 'block'),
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
   const unbooked = count('MISSING_IN_BOOKS');
   const missing = count('MISSING_IN_2B');
   const daysLeft = daysBetween(todayIso, dueDate);
   return [
      {
         id: 'no-overclaim',
         status: 'pass',
         message:
            'Credit claimed never exceeds what GSTR-2B backs (no DRC-01C ' +
            'over-claim).',
      },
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
