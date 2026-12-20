/**
 * Proposal detail.
 *
 * Purpose: one action in full: what it will do (the message, the book
 * edits or the filing), why, and the decision, or the record of the
 * decision once made.
 */
import Link from 'next/link';
import { decideAction, undoAction } from '@/server/actions';
import { CorrectionTable } from '@/components/actions/CorrectionTable';
import { FollowUpPreview } from '@/components/actions/FollowUpPreview';
import { Note, Stamp, type StampTone } from '@/components/Hand';
import { Money } from '@/components/Money';
import type { Proposal } from '@/firm/types';
import {
   PROPOSAL_LABEL,
   STATUS_LABEL,
   formatDate,
   formatInstant,
} from '@/lib/labels';

// ----- The stamp each decision gets.
const STAMP: Record<string, { text: string; tone: StampTone }> = {
   executed: { text: 'Approved', tone: 'blue' },
   rejected: { text: 'Rejected', tone: 'ink' },
   failed: { text: 'Failed', tone: 'red' },
   superseded: { text: 'Replaced', tone: 'ink' },
};

/**
 * Purpose: the stamp a decided action carries.
 */
function stampOf(p: Proposal): { text: string; tone: StampTone } {
   if (p.undoneAt) return { text: 'Undone', tone: 'ink' };
   return STAMP[p.status] ?? { text: p.status, tone: 'ink' };
}

/**
 * Purpose: whether an applied change can still be taken back.
 */
function canUndo(p: Proposal): boolean {
   return (
      p.status === 'executed' &&
      !p.undoneAt &&
      (p.kind === 'FIX_BOOKS' || p.kind === 'BOOK_FROM_2B')
   );
}

/**
 * Purpose: the body that shows what the action does.
 */
function Body({ proposal }: { proposal: Proposal }) {
   const payload = proposal.payload;
   if (payload.kind === 'SEND_FOLLOWUP') {
      return <FollowUpPreview followUp={payload.followUp} />;
   }
   if (payload.kind === 'FILE_GSTR3B') {
      const f = payload.filing;
      return (
         <dl className="facts">
            <div>
               <dt>Credit used</dt>
               <dd>
                  <Money value={f.itcClaimed} ink="blue" />
               </dd>
            </div>
            <div>
               <dt>Cash to pay</dt>
               <dd>
                  <Money value={f.cashTotal} />
               </dd>
            </div>
            <div>
               <dt>Due</dt>
               <dd>{formatDate(f.draft.dueDate)}</dd>
            </div>
            <div>
               <dt>Draft</dt>
               <dd>
                  <Link className="card-link" href="/return">
                     Open the return
                  </Link>
               </dd>
            </div>
         </dl>
      );
   }
   return <CorrectionTable corrections={payload.corrections} />;
}

/**
 * Purpose: approve or reject, with an optional note.
 */
function Decision({ id }: { id: string }) {
   return (
      <form action={decideAction} className="decision">
         <input type="hidden" name="id" value={id} />
         <details className="note-fold">
            <summary>Add a note</summary>
            <div className="field">
               <label htmlFor="note">Note (optional)</label>
               <input className="input" id="note" name="note" maxLength={280} />
            </div>
         </details>
         <div className="decision-buttons">
            <button
               className="btn"
               type="submit"
               name="decision"
               value="reject"
            >
               Reject
            </button>
            <button
               className="btn primary"
               type="submit"
               name="decision"
               value="approve"
            >
               Approve and do it
            </button>
         </div>
      </form>
   );
}

export function ProposalDetail({ proposal }: { proposal: Proposal }) {
   return (
      <section className="panel stack" aria-labelledby="detail-title">
         <header>
            <div>
               <h2 id="detail-title">{proposal.title}</h2>
               <p className="muted">{proposal.detail}</p>
            </div>
            {proposal.status === 'pending' ? (
               <Note>needs your yes</Note>
            ) : (
               <Stamp tone={stampOf(proposal).tone}>
                  {stampOf(proposal).text} · मिलान
               </Stamp>
            )}
         </header>
         {proposal.status === 'pending' ? (
            <Decision id={proposal.id} />
         ) : (
            <p className="record">
               {STATUS_LABEL[proposal.status]}
               {proposal.decidedBy ? ` by ${proposal.decidedBy}` : ''}
               {proposal.decidedAt
                  ? `, ${formatInstant(proposal.decidedAt)}`
                  : ''}
               . {proposal.result ?? proposal.note ?? ''}
               {proposal.undoneAt
                  ? ` (undone ${formatInstant(proposal.undoneAt)})`
                  : ''}
               {proposal.status === 'executed' &&
               proposal.payload.kind === 'SEND_FOLLOWUP' ? (
                  <>
                     {' '}
                     <Link
                        href={`/suppliers?gstin=${proposal.payload.followUp.supplierGstin}#replies`}
                     >
                        Supplier replied? Log it
                     </Link>
                  </>
               ) : null}
            </p>
         )}
         {canUndo(proposal) ? (
            <form action={undoAction} className="undo-form">
               <input type="hidden" name="id" value={proposal.id} />
               <button className="btn" type="submit">
                  Undo this change
               </button>
               <span className="muted">
                  Puts your books back as they were; the fix waits for a yes
                  again.
               </span>
            </form>
         ) : null}
         <Body proposal={proposal} />
         <p className="meta">
            {PROPOSAL_LABEL[proposal.kind]} proposed by {proposal.proposedBy},{' '}
            {formatInstant(proposal.createdAt)} · key{' '}
            <span className="mono">{proposal.key.slice(0, 40)}</span>
         </p>
      </section>
   );
}
