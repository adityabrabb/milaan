/**
 * Monthly reconciliation.
 *
 * Purpose: the whole matching step in one call: reverse-charge bills
 * set apart (their credit does not wait on 2B), duplicates out, bills
 * paired, every bill classified, and the time limit on credit applied.
 * Deterministic: the same input always gives the same findings in the
 * same order.
 */
import {
   classifyDuplicate,
   classifyMissingIn2B,
   classifyMissingInBooks,
   classifyPair,
   classifyReverseCharge,
} from '@/domain/recon/classify';
import { splitDuplicates } from '@/domain/recon/duplicates';
import { billKey } from '@/domain/recon/keys';
import { pairBills } from '@/domain/recon/pairing';
import { applyTimeBar } from '@/domain/recon/timeBar';
import type { Bill } from '@/domain/gst/types';
import type { Finding, ReconInput } from '@/domain/recon/types';

/**
 * Purpose: reverse-charge bills in the books, each with the 2B bill
 * that reports it (if any), and the 2B bills left for normal matching.
 */
function splitReverseCharge(register: Bill[], portal: Bill[]) {
   const rcm = register.filter((b) => b.reverseCharge);
   const reported = new Map(
      portal.filter((b) => b.reverseCharge).map((b) => [billKey(b), b]),
   );
   const pairs = rcm.map((bill) => {
      const match = reported.get(billKey(bill)) ?? null;
      if (match) reported.delete(billKey(bill));
      return { bill, match };
   });
   const used = new Set(pairs.flatMap((p) => (p.match ? [p.match.id] : [])));
   return {
      pairs,
      register: register.filter((b) => !b.reverseCharge),
      portal: portal.filter((b) => !used.has(b.id)),
   };
}

/**
 * Purpose: reconcile one month and return one finding per bill. With a
 * claim date, credit past the section 16(4) limit is not claimed.
 */
export function reconcile(input: ReconInput, claimOn?: string): Finding[] {
   const rcm = splitReverseCharge(input.register, input.portal);
   const { unique, duplicates } = splitDuplicates(rcm.register);
   const paired = pairBills(unique, rcm.portal, input.nextPortal);
   const findings = [
      ...paired.pairs.map(classifyPair),
      ...rcm.pairs.map((p) => classifyReverseCharge(p.bill, p.match)),
      ...paired.unpairedRegister.map(classifyMissingIn2B),
      ...duplicates.map((d) => classifyDuplicate(d.bill, d.originalId)),
      ...paired.unpairedPortal.map(classifyMissingInBooks),
   ];
   return claimOn ? applyTimeBar(findings, claimOn) : findings;
}
