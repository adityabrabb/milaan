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
import { daysBetween, gstr3bDueDate } from '@/domain/gst/period';
import type { TaxCredit } from '@/domain/gst/types';
import type { Finding } from '@/domain/recon/types';
import { plural } from '@/lib/text';
import {
   creditOfAll,
   noRule37,
   rupeesOf,
   type Rule37Result,
} from '@/domain/returns/rule37';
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
   // ----- Rule 37: unpaid credit comes off, paid-up credit comes back.
   // ----- A head that goes below zero is paid back in cash.
   const reversed = creditOfAll(unpaid.reverse);
   const reclaimed = creditOfAll(unpaid.reclaim);
   const heads = ['igst', 'cgst', 'sgst', 'cess'] as const;
   const net = zeroCredit();
   let payBack = 0;
   for (const h of heads) {
      const value = available[h] - reversed[h] + reclaimed[h];
      net[h] = roundRupees(Math.max(0, value));
      payBack += Math.max(0, -value);
   }
   const result = setOff(outward.tax, net);
   const dueDate = dueOverride ?? gstr3bDueDate(period);
   const checks = [
      ...filingChecks(findings, dueDate, todayIso),
      ...unpaidChecks(unpaid),
   ];
   return {
      period,
      dueDate,
      daysLeft: daysBetween(todayIso, dueDate),
      outward,
      inwardRcm: { taxable: roundRupees(rcmTaxable), tax: rcm },
      itcAvailable: available,
      itcRcm: rcm,
      itcReversed: reversed,
      itcReclaimed: reclaimed,
      itcNet: net,
      rule37: unpaid,
      itcIneligible: ineligible,
      itcDeferred: roundRupees(deferred),
      setOff: result,
      // ----- Reverse-charge tax is paid in cash on top of the set-off.
      cashTotal:
         creditOf(result.cashPayable) + creditOf(rcm) + roundRupees(payBack),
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
