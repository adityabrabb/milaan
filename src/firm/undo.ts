/**
 * Undo a book change.
 *
 * Purpose: put the purchase register back as it was before an approved
 * book fix, when the owner changes their mind. Each edit is reversed
 * only if the row still holds what the fix wrote, so a later change is
 * never thrown away. The fix can then be proposed again.
 */
import type { Bill } from '@/domain/gst/types';
import { audit } from '@/firm/audit';
import type { Actor } from '@/firm/queue';
import type { BookCorrection, Proposal, Workspace } from '@/firm/types';
import { plural } from '@/lib/text';

/**
 * Purpose: two bills equal in every field but their register id.
 */
function sameExceptId(a: Bill, b: Bill): boolean {
   return JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' });
}

/**
 * Purpose: reverse one correction on the rows; false when the row has
 * changed since and is left alone.
 */
function reverse(rows: Bill[], c: BookCorrection): boolean {
   if (c.change === 'add') {
      const at = rows.findIndex((b) => c.after && sameExceptId(b, c.after));
      if (at < 0) return false;
      rows.splice(at, 1);
      return true;
   }
   if (c.change === 'remove') {
      if (!c.before || rows.some((b) => b.id === c.before?.id)) return false;
      // ----- Back in its old place: rows are kept in id order.
      const id = c.before.id;
      const at = rows.findIndex((b) => b.id.localeCompare(id) > 0);
      rows.splice(at < 0 ? rows.length : at, 0, { ...c.before });
      return true;
   }
   const at = rows.findIndex((b) => b.id === c.registerId);
   const current = rows[at];
   if (!current || !c.after || !c.before) return false;
   if (JSON.stringify(current) !== JSON.stringify(c.after)) return false;
   rows[at] = { ...c.before };
   return true;
}

/**
 * Purpose: undo an approved book fix. Throws when the actor is not a
 * person or the proposal is not an applied book change.
 */
export function undoBookChange(
   ws: Workspace,
   proposalId: string,
   actor: Actor,
   now: Date,
): Proposal {
   if (actor.kind !== 'human') {
      throw new Error('Only a person can undo a change.');
   }
   const proposal = ws.proposals.find((p) => p.id === proposalId);
   const payload = proposal?.payload;
   if (
      !proposal ||
      proposal.status !== 'executed' ||
      proposal.undoneAt ||
      (payload?.kind !== 'FIX_BOOKS' && payload?.kind !== 'BOOK_FROM_2B')
   ) {
      throw new Error('Only an applied book change can be undone.');
   }
   const rows = ws.inputs.register.map((b) => ({ ...b }));
   let reversed = 0;
   for (const c of [...payload.corrections].reverse()) {
      if (reverse(rows, c)) reversed += 1;
   }
   const kept = payload.corrections.length - reversed;
   ws.inputs.register = rows;
   proposal.undoneAt = now.toISOString();
   proposal.result =
      `${proposal.result ?? ''} Undone: ${plural(reversed, 'change')} ` +
      'reversed' +
      (kept ? `, ${kept} left as they were changed since.` : '.');
   audit(
      ws,
      {
         actor: actor.name,
         action: 'undo',
         target: proposal.id,
         detail: `${plural(reversed, 'change')} reversed`,
      },
      now,
   );
   return proposal;
}
