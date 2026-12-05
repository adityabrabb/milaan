/**
 * Replies and reminders.
 *
 * Purpose: what a supplier's reply means for the next reminder. A
 * promise to file waits until the promised day; "it is filed" waits a
 * few days for GSTR-2B to show it; a dispute stops reminders until
 * the owner decides; an unclear reply changes nothing. A reply can
 * only ever delay a reminder: it never sends, books or files anything.
 */
import { addDays } from '@/domain/gst/period';
import type { SupplierReply, Workspace } from '@/firm/types';

// ----- Days to wait when a supplier says it is filed, or promises
// ----- without a date, before asking again.
export const RECHECK_DAYS = 3;
const KEPT_REPLIES = 200;

/**
 * Purpose: the newest reply from a supplier this period, or null.
 */
export function latestReply(
   ws: Workspace,
   gstin: string,
): SupplierReply | null {
   return (
      (ws.replies ?? []).find(
         (r) => r.supplierGstin === gstin && r.period === ws.period,
      ) ?? null
   );
}

/**
 * Purpose: the day (ISO) the next reminder may go out after a reply;
 * 'owner' while a dispute waits on the owner; null when the reply does
 * not hold reminders back.
 */
export function holdUntil(reply: SupplierReply): string | 'owner' | null {
   const received = reply.receivedAt.slice(0, 10);
   if (reply.intent === 'disputes') return reply.overruled ? null : 'owner';
   if (reply.intent === 'will_file') {
      return reply.promisedBy
         ? addDays(reply.promisedBy, 1)
         : addDays(received, RECHECK_DAYS);
   }
   if (reply.intent === 'filed') return addDays(received, RECHECK_DAYS);
   return null;
}

/**
 * Purpose: whether a supplier's reply still holds its reminder back
 * on this day (ISO).
 */
export function replyHolds(ws: Workspace, gstin: string, today: string) {
   const reply = latestReply(ws, gstin);
   const until = reply ? holdUntil(reply) : null;
   return until === 'owner' || (until !== null && today < until);
}

/**
 * Purpose: keep a reply, newest first. A reply that holds reminders
 * back also withdraws any reminder to that supplier still waiting for
 * the owner's yes, so nothing goes out that the reply made pointless.
 * Returns how many were withdrawn.
 */
export function keepReply(ws: Workspace, reply: SupplierReply): number {
   ws.replies = [reply, ...(ws.replies ?? [])].slice(0, KEPT_REPLIES);
   if (holdUntil(reply) === null) return 0;
   let withdrawn = 0;
   for (const p of ws.proposals) {
      if (
         p.status === 'pending' &&
         p.payload.kind === 'SEND_FOLLOWUP' &&
         p.payload.followUp.supplierGstin === reply.supplierGstin
      ) {
         p.status = 'superseded';
         withdrawn += 1;
      }
   }
   return withdrawn;
}
