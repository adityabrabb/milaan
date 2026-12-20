/**
 * Action executor.
 *
 * Purpose: carry out an approved proposal. Book edits change the
 * purchase register, a follow-up goes to the outbox (see delivery.ts)
 * and a return is made ready to file (see filing.ts). Each idempotency
 * key executes at most once.
 */
import { applyCorrections } from '@/firm/corrections';
import { queueMessage } from '@/firm/delivery';
import { approveFiling } from '@/firm/filing';
import { plural } from '@/lib/text';
import type { BookCorrection, Proposal, Workspace } from '@/firm/types';

export interface ExecuteOutcome {
   ok: boolean;
   message: string;
}

/**
 * Purpose: run a proposal's action against the workspace.
 */
export function execute(
   ws: Workspace,
   proposal: Proposal,
   now: Date,
): ExecuteOutcome {
   const done = ws.proposals.find(
      (p) => p.key === proposal.key && p.status === 'executed' && !p.undoneAt,
   );
   if (done && done.id !== proposal.id) {
      return { ok: true, message: `Already done by ${done.id}; skipped.` };
   }
   const payload = proposal.payload;
   switch (payload.kind) {
      case 'SEND_FOLLOWUP':
         return {
            ok: true,
            message: queueMessage(ws, proposal, payload.followUp, now),
         };
      case 'FIX_BOOKS':
      case 'BOOK_FROM_2B':
         return editBooks(ws, payload.corrections);
      case 'FILE_GSTR3B':
         return approveFiling(ws, proposal, payload.filing, now);
   }
}

/**
 * Purpose: apply register edits; partial success is still success,
 * with the skipped rows listed.
 */
function editBooks(
   ws: Workspace,
   corrections: BookCorrection[],
): ExecuteOutcome {
   const result = applyCorrections(ws.inputs.register, corrections);
   ws.inputs.register = result.register;
   const skipped = result.skipped.length
      ? ` Skipped ${plural(result.skipped.length, 'row')}: ` +
        `${result.skipped.join('; ')}.`
      : '';
   return {
      ok: result.applied > 0,
      message:
         `Applied ${plural(result.applied, 'change')} to the register.` +
         skipped,
   };
}
