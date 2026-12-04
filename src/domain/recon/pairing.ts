/**
 * Pairing passes.
 *
 * Purpose: tie each purchase-register bill to at most one portal bill,
 * strictest rule first, so a strict match is never displaced by a
 * looser one. Each portal bill is used once.
 *
 *   1. same key, amounts agree
 *   2. same supplier, near invoice number, amounts agree
 *   3. mistyped GSTIN, near invoice number, amounts agree
 *   4. same key, amounts differ (a value mismatch)
 *   5. next month's 2B (the supplier filed late)
 */
import {
   GSTIN_TYPO_MAX_EDITS,
   INVOICE_SIMILARITY_MIN,
   SAME_DATE_BONUS,
} from '@/domain/gst/constants';
import { cleanGstin, editDistance } from '@/domain/gst/gstin';
import { invoiceSimilarity } from '@/domain/gst/invoiceNo';
import type { Bill } from '@/domain/gst/types';
import { amountsAgree, billKey } from '@/domain/recon/keys';
import type { BillPair, PairMethod } from '@/domain/recon/types';

export interface PairingResult {
   pairs: BillPair[];
   unpairedRegister: Bill[];
   unpairedPortal: Bill[]; // this period's 2B only
}

// ----- A pool of portal bills, each usable once.
class PortalPool {
   private readonly free = new Set<string>();
   private readonly byKey = new Map<string, Bill[]>();
   private readonly byGstin = new Map<string, Bill[]>();

   constructor(readonly bills: Bill[]) {
      for (const bill of bills) {
         this.free.add(bill.id);
         pushTo(this.byKey, billKey(bill), bill);
         pushTo(this.byGstin, cleanGstin(bill.gstin), bill);
      }
   }

   // ----- Purpose: first free bill with the same key; when asked,
   // only one whose amounts also agree.
   takeExact(bill: Bill, needAmounts: boolean): Bill | null {
      const hit = (this.byKey.get(billKey(bill)) ?? []).find(
         (p) => this.free.has(p.id) && (!needAmounts || amountsAgree(bill, p)),
      );
      return hit ? this.take(hit) : null;
   }

   // ----- Purpose: free bill of the same supplier whose invoice number
   // is close and whose amounts agree; the closest number wins.
   takeFuzzy(bill: Bill): Bill | null {
      const peers = this.byGstin.get(cleanGstin(bill.gstin)) ?? [];
      return this.takeBest(
         bill,
         peers.filter((p) => amountsAgree(bill, p)),
      );
   }

   // ----- Purpose: free bill whose GSTIN is a few edits away from a
   // GSTIN the 2B has never seen, with a close number and equal amounts.
   takeGstinTypo(bill: Bill): Bill | null {
      const gstin = cleanGstin(bill.gstin);
      if (this.byGstin.has(gstin)) return null;
      return this.takeBest(
         bill,
         this.bills.filter(
            (p) =>
               amountsAgree(bill, p) &&
               editDistance(gstin, cleanGstin(p.gstin)) <= GSTIN_TYPO_MAX_EDITS,
         ),
      );
   }

   remaining(): Bill[] {
      return this.bills.filter((p) => this.free.has(p.id));
   }

   // ----- Purpose: take the free candidate with the best match score,
   // if it clears the floor.
   private takeBest(bill: Bill, candidates: Bill[]): Bill | null {
      let best: Bill | null = null;
      let bestScore = INVOICE_SIMILARITY_MIN;
      for (const candidate of candidates) {
         if (!this.free.has(candidate.id)) continue;
         const score = matchScore(bill, candidate);
         if (score >= bestScore) {
            best = candidate;
            bestScore = score;
         }
      }
      return best ? this.take(best) : null;
   }

   private take(bill: Bill): Bill {
      this.free.delete(bill.id);
      return bill;
   }
}

/**
 * Purpose: run every pass over the register and return pairs plus the
 * bills nothing matched.
 */
export function pairBills(
   register: Bill[],
   portal: Bill[],
   nextPortal: Bill[],
): PairingResult {
   const current = new PortalPool(portal);
   const next = new PortalPool(nextPortal);
   const passes: [PairMethod, (b: Bill) => Bill | null][] = [
      ['exact', (b) => current.takeExact(b, true)],
      ['fuzzy', (b) => current.takeFuzzy(b)],
      ['gstin-typo', (b) => current.takeGstinTypo(b)],
      ['exact', (b) => current.takeExact(b, false)],
      ['next-period', (b) => next.takeExact(b, false) ?? next.takeFuzzy(b)],
   ];

   const pairs: BillPair[] = [];
   let open = register;
   for (const [method, take] of passes) {
      const stillOpen: Bill[] = [];
      for (const bill of open) {
         const match = take(bill);
         if (match) pairs.push({ register: bill, portal: match, method });
         else stillOpen.push(bill);
      }
      open = stillOpen;
   }
   return {
      pairs,
      unpairedRegister: open,
      unpairedPortal: current.remaining(),
   };
}

/**
 * Purpose: how alike two bills' invoice numbers are, plus a bonus when
 * they carry the same date.
 */
function matchScore(a: Bill, b: Bill): number {
   const bonus = a.date === b.date ? SAME_DATE_BONUS : 0;
   return invoiceSimilarity(a.invoiceNo, b.invoiceNo) + bonus;
}

/**
 * Purpose: append to a list stored in a map under a key.
 */
function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
   const list = map.get(key);
   if (list) list.push(value);
   else map.set(key, [value]);
}
