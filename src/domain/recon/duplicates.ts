/**
 * Duplicate detection in the purchase register.
 *
 * Purpose: find bills booked more than once. Claiming a duplicate
 * over-claims credit, which is what triggers a DRC-01C notice.
 */
import type { Bill } from '@/domain/gst/types';
import { amountsAgree, billKey } from '@/domain/recon/keys';

export interface DuplicateSplit {
   unique: Bill[];
   duplicates: { bill: Bill; originalId: string }[];
}

/**
 * Purpose: keep the first booking of each bill and list later
 * bookings as duplicates. A later row is a duplicate only when both
 * its key and its amounts match an earlier one: two rows sharing an
 * invoice number but not amounts are two bills (one probably has a
 * typo), and the matcher sorts them out. Order is preserved.
 */
export function splitDuplicates(register: Bill[]): DuplicateSplit {
   const keptByKey = new Map<string, Bill[]>();
   const unique: Bill[] = [];
   const duplicates: DuplicateSplit['duplicates'] = [];
   for (const bill of register) {
      const key = billKey(bill);
      const kept = keptByKey.get(key) ?? [];
      const original = kept.find((k) => amountsAgree(k, bill));
      if (original) {
         duplicates.push({ bill, originalId: original.id });
      } else {
         kept.push(bill);
         keptByKey.set(key, kept);
         unique.push(bill);
      }
   }
   return { unique, duplicates };
}
