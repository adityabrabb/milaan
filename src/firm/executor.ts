/**
 * Action executor.
 *
 * Purpose: carry out an approved proposal. Book edits change the
 * purchase register for real. Sending and filing are simulated and
 * labelled so: a live version sends through WhatsApp Business / email
 * and files through a GST Suvidha Provider, which need licences.
 * Each idempotency key executes at most once.
 */
import { noRule37 } from '@/domain/returns/rule37';
import { applyCorrections } from '@/firm/corrections';
import { shortHash } from '@/firm/hash';
import { plural } from '@/lib/text';
import type {
   BookCorrection,
   FilingPayload,
   FollowUpPayload,
   Proposal,
   Workspace,
} from '@/firm/types';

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
         return sendFollowUp(ws, proposal, payload.followUp, now);
      case 'FIX_BOOKS':
      case 'BOOK_FROM_2B':
         return editBooks(ws, payload.corrections);
      case 'FILE_GSTR3B':
         return fileReturn(ws, payload.filing, now);
   }
}

/**
 * Purpose: queue the message (simulated delivery) and move the
 * supplier one rung up the ladder.
 */
function sendFollowUp(
   ws: Workspace,
   proposal: Proposal,
   followUp: FollowUpPayload,
   now: Date,
): ExecuteOutcome {
   ws.outbox.unshift({
      id: `M-${shortHash([proposal.key, now.toISOString()])}`,
      proposalId: proposal.id,
      supplierGstin: followUp.supplierGstin,
      channel: followUp.channel,
      to: followUp.to,
      body: `${followUp.message.en}\n\n${followUp.message.hi}`,
      sentAt: now.toISOString(),
      delivery: 'simulated',
   });
   const gstin = followUp.supplierGstin;
   ws.timesAsked[gstin] = (ws.timesAsked[gstin] ?? 0) + 1;
   const where = followUp.to ? ` to ${followUp.to}` : ' (copy and send)';
   return {
      ok: true,
      message: `Message ready${where} via ${followUp.channel} (simulated).`,
   };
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

/**
 * Purpose: record a simulated filing with a reference number.
 */
function fileReturn(
   ws: Workspace,
   filing: FilingPayload,
   now: Date,
): ExecuteOutcome {
   if (ws.filings.some((f) => f.period === filing.period)) {
      return { ok: false, message: `${filing.period} is already filed.` };
   }
   const reference = `SIM-${filing.period}-${shortHash([filing, now])}`;
   ws.filings.unshift({
      period: filing.period,
      reference,
      filedAt: now.toISOString(),
      cashTotal: filing.cashTotal,
      itcClaimed: filing.itcClaimed,
      form: filing.draft.form ?? 'GSTR3B',
      mode: 'simulated',
   });
   // ----- Rule 37: keep what this return reversed, mark what it took back.
   const { reverse, reclaim } = filing.draft.rule37 ?? noRule37();
   const back = new Set(reclaim.map((r) => r.key));
   ws.reversals = [
      ...reverse,
      ...(ws.reversals ?? []).map((r) =>
         back.has(r.key) && !r.reclaimedIn
            ? { ...r, reclaimedIn: filing.period }
            : r,
      ),
   ];
   const done = filing.draft.form === 'PMT06' ? 'Paid by PMT-06' : 'Filed';
   return {
      ok: true,
      message: `${done} (simulated), reference ${reference}.`,
   };
}
