/**
 * Monthly reconciliation.
 *
 * Purpose: the whole matching step in one call: duplicates out, bills
 * paired, every bill classified. Deterministic: the same input always
 * gives the same findings in the same order.
 */
import {
   classifyDuplicate,
   classifyMissingIn2B,
   classifyMissingInBooks,
   classifyPair,
} from '@/domain/recon/classify';
import { splitDuplicates } from '@/domain/recon/duplicates';
import { pairBills } from '@/domain/recon/pairing';
import type { Finding, ReconInput } from '@/domain/recon/types';

/**
 * Purpose: reconcile one month and return one finding per bill.
 */
export function reconcile(input: ReconInput): Finding[] {
   const { unique, duplicates } = splitDuplicates(input.register);
   const paired = pairBills(unique, input.portal, input.nextPortal);
   return [
      ...paired.pairs.map(classifyPair),
      ...paired.unpairedRegister.map(classifyMissingIn2B),
      ...duplicates.map((d) => classifyDuplicate(d.bill, d.originalId)),
      ...paired.unpairedPortal.map(classifyMissingInBooks),
   ];
}
