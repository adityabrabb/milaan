/**
 * Supplier follow-ups.
 *
 * Purpose: decide which suppliers to chase this month, for which bills
 * and how firmly. A supplier is chased when credit the business booked
 * is not (or not fully) backed by the supplier's filing. Firmness rises
 * with how many times they were already asked.
 */
import { roundRupees } from '@/domain/gst/money';
import { cleanGstin } from '@/domain/gst/gstin';
import {
   supplierReason,
   type SupplierReason,
} from '@/domain/recon/supplierRule';
import type { Finding } from '@/domain/recon/types';

// ----- Escalation ladder: ask, remind, then hold the GST part of the
// supplier's payment until they file (common trade practice).
export const CHASE_STAGES = ['ask', 'remind', 'hold-payment'] as const;
export type ChaseStage = (typeof CHASE_STAGES)[number];

export interface ChaseBill {
   findingId: string;
   invoiceNo: string;
   date: string;
   credit: number; // credit at risk on this bill
   reason: SupplierReason;
}

export interface FollowUp {
   supplierGstin: string;
   supplierName: string;
   bills: ChaseBill[];
   creditAtRisk: number;
   stage: ChaseStage;
   timesAsked: number;
}

/**
 * Purpose: one follow-up per supplier with credit at risk, largest
 * exposure first. timesAsked maps a clean GSTIN to how many messages
 * were already sent to that supplier for this period.
 */
export function planFollowUps(
   findings: Finding[],
   timesAsked: Record<string, number>,
): FollowUp[] {
   const bySupplier = new Map<string, FollowUp>();
   for (const finding of findings) {
      const reason = supplierReason(finding);
      if (!reason) continue;
      const gstin = cleanGstin(finding.supplierGstin);
      const asked = timesAsked[gstin] ?? 0;
      const entry = bySupplier.get(gstin) ?? {
         supplierGstin: gstin,
         supplierName: finding.supplierName,
         bills: [],
         creditAtRisk: 0,
         stage: stageFor(asked),
         timesAsked: asked,
      };
      entry.bills.push({
         findingId: finding.id,
         invoiceNo: finding.invoiceNo,
         date: finding.date,
         credit: finding.creditAtRisk,
         reason,
      });
      entry.creditAtRisk = roundRupees(
         entry.creditAtRisk + finding.creditAtRisk,
      );
      bySupplier.set(gstin, entry);
   }
   return [...bySupplier.values()].sort(
      (a, b) => b.creditAtRisk - a.creditAtRisk,
   );
}

/**
 * Purpose: the ladder rung after a number of earlier messages; the
 * last rung repeats.
 */
export function stageFor(timesAsked: number): ChaseStage {
   const last = CHASE_STAGES.length - 1;
   return CHASE_STAGES[Math.min(Math.max(0, timesAsked), last)] ?? 'ask';
}
