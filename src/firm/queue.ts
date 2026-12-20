/**
 * Approval queue.
 *
 * Purpose: hold every outward or risky action until a person decides.
 * The agent (pipeline or MCP client) may only propose. Approving runs
 * the action at once through the executor; rejecting records why.
 * Re-proposing an action already decided is a no-op, and a newer
 * proposal for the same target supersedes a pending older one.
 */
import { audit } from '@/firm/audit';
import { execute } from '@/firm/executor';
import { shortHash } from '@/firm/hash';
import type { ProposalDraft } from '@/firm/proposals';
import type { Proposal, Workspace } from '@/firm/types';

// ----- Who acts. Only a human may decide; agents may only propose.
export interface Actor {
   kind: 'human' | 'agent';
   name: string;
}

export interface EnqueueResult {
   added: Proposal[];
   unchanged: number; // drafts whose key was already in the queue
   superseded: number;
}

/**
 * Purpose: add drafts to the queue, skipping keys already present and
 * superseding pending proposals for the same target.
 */
export function enqueue(
   ws: Workspace,
   drafts: ProposalDraft[],
   context: { runId: string; proposedBy: string; now: Date },
): EnqueueResult {
   // ----- An undone change may be proposed again, and so may one that
   // ----- was replaced before anyone decided it.
   const known = new Set(
      ws.proposals
         .filter((p) => !p.undoneAt && p.status !== 'superseded')
         .map((p) => p.key),
   );
   const fresh = drafts.filter((d) => !known.has(d.key));
   const freshTargets = new Set(fresh.map((d) => d.target));
   let superseded = 0;
   for (const p of ws.proposals) {
      if (p.status === 'pending' && freshTargets.has(p.target)) {
         p.status = 'superseded';
         p.decidedAt = context.now.toISOString();
         p.decidedBy = context.proposedBy;
         superseded += 1;
      }
   }
   const added = fresh.map((d) => toProposal(d, context));
   ws.proposals.unshift(...added);
   for (const p of added) {
      audit(
         ws,
         {
            actor: context.proposedBy,
            action: 'propose',
            target: p.id,
            detail: p.title,
         },
         context.now,
      );
   }
   return { added, unchanged: drafts.length - fresh.length, superseded };
}

/**
 * Purpose: approve (and execute) or reject a pending proposal. Throws
 * when the actor is not a human or the proposal is not pending.
 */
export function decide(
   ws: Workspace,
   proposalId: string,
   decision: 'approve' | 'reject',
   actor: Actor,
   note: string | null,
   now: Date,
): Proposal {
   if (actor.kind !== 'human') {
      throw new Error('Only a person can approve or reject an action.');
   }
   const proposal = ws.proposals.find((p) => p.id === proposalId);
   if (!proposal) throw new Error(`No proposal ${proposalId}.`);
   if (proposal.status !== 'pending') {
      throw new Error(`Proposal is already ${proposal.status}.`);
   }
   proposal.decidedAt = now.toISOString();
   proposal.decidedBy = actor.name;
   proposal.note = note;
   audit(
      ws,
      {
         actor: actor.name,
         action: decision,
         target: proposal.id,
         detail: note ?? '',
      },
      now,
   );
   if (decision === 'reject') {
      proposal.status = 'rejected';
      return proposal;
   }
   const outcome = execute(ws, proposal, now);
   proposal.status = outcome.ok ? 'executed' : 'failed';
   proposal.result = outcome.message;
   audit(
      ws,
      {
         actor: 'executor',
         action: outcome.ok ? 'execute' : 'execute-failed',
         target: proposal.id,
         detail: outcome.message,
      },
      now,
   );
   return proposal;
}

/**
 * Purpose: a queued proposal from a draft.
 */
function toProposal(
   draft: ProposalDraft,
   context: { runId: string; proposedBy: string; now: Date },
): Proposal {
   return {
      id: `A-${shortHash([draft.key, context.now.toISOString()])}`,
      key: draft.key,
      target: draft.target,
      kind: draft.kind,
      title: draft.title,
      detail: draft.detail,
      creditImpact: draft.creditImpact,
      payload: draft.payload,
      status: 'pending',
      runId: context.runId,
      proposedBy: context.proposedBy,
      createdAt: context.now.toISOString(),
      decidedAt: null,
      decidedBy: null,
      note: null,
      result: null,
   };
}
