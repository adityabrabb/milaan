/**
 * Reconciliation summary.
 *
 * Purpose: the headline numbers of a month: credit in the books vs the
 * portal, what is safe to claim, what is at risk, and how much a claim
 * made straight from the books would over-claim.
 */
import {
   addCredit,
   creditOf,
   roundRupees,
   zeroCredit,
} from '@/domain/gst/money';
import { cleanGstin } from '@/domain/gst/gstin';
import type { Bill, TaxCredit } from '@/domain/gst/types';
import { supplierReason } from '@/domain/recon/supplierRule';
import {
   FINDING_KINDS,
   type Finding,
   type FindingKind,
} from '@/domain/recon/types';

export interface ReconSummary {
   bills: number;
   counts: Record<FindingKind, number>;
   creditInBooks: number;
   creditIn2B: number; // available credit in this period's 2B
   claimable: TaxCredit;
   creditClaimable: number;
   creditAtRisk: number;
   creditDeferred: number;
   creditUnbooked: number; // in 2B, never booked
   overClaimIfFromBooks: number; // DRC-01C exposure of a naive claim
   suppliersToChase: number;
}

/**
 * Purpose: roll findings and source bills up into the summary.
 */
export function summarise(
   findings: Finding[],
   register: Bill[],
   portal: Bill[],
): ReconSummary {
   const counts = Object.fromEntries(
      FINDING_KINDS.map((kind) => [kind, 0]),
   ) as Record<FindingKind, number>;
   let claimable = zeroCredit();
   let atRisk = 0;
   let deferred = 0;
   let unbooked = 0;
   const chase = new Set<string>();

   for (const finding of findings) {
      counts[finding.kind] += 1;
      claimable = addCredit(claimable, finding.claimable);
      atRisk += finding.creditAtRisk;
      deferred += finding.creditDeferred;
      if (finding.kind === 'MISSING_IN_BOOKS') {
         unbooked += finding.creditInPortal;
      }
      if (supplierReason(finding)) chase.add(cleanGstin(finding.supplierGstin));
   }

   const inBooks = sumCredit(register);
   const in2B = sumCredit(portal.filter((bill) => bill.itcAvailable));
   return {
      bills: findings.length,
      counts,
      creditInBooks: inBooks,
      creditIn2B: in2B,
      claimable,
      creditClaimable: creditOf(claimable),
      creditAtRisk: roundRupees(atRisk),
      creditDeferred: roundRupees(deferred),
      creditUnbooked: roundRupees(unbooked),
      overClaimIfFromBooks: roundRupees(Math.max(0, inBooks - in2B)),
      suppliersToChase: chase.size,
   };
}

/**
 * Purpose: total credit of a list of bills.
 */
function sumCredit(bills: Bill[]): number {
   return roundRupees(bills.reduce((sum, b) => sum + creditOf(b.tax), 0));
}
