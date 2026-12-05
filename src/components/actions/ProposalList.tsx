/**
 * Proposal list.
 *
 * Purpose: the queue down the left of the approval screen, the
 * selected one marked, each with its status and the credit it carries.
 * `query` keeps the step (and the decided view) when one is picked.
 */
import Link from 'next/link';
import { Money, Pill } from '@/components/Money';
import type { Proposal } from '@/firm/types';
import { PROPOSAL_LABEL, STATUS_LABEL, STATUS_TONE } from '@/lib/labels';

export function ProposalList({
   proposals,
   selectedId,
   query,
}: {
   proposals: Proposal[];
   selectedId: string | null;
   query: string;
}) {
   if (proposals.length === 0) {
      return <p className="empty">No actions here.</p>;
   }
   return (
      <ul className="rows pick-list">
         {proposals.map((p) => (
            <li key={p.id}>
               <Link
                  className="row pick"
                  href={`/actions?${query}&id=${p.id}`}
                  aria-current={p.id === selectedId ? 'true' : undefined}
               >
                  <div className="row-main">
                     <div className="row-title">{p.title}</div>
                     <div className="row-sub">{PROPOSAL_LABEL[p.kind]}</div>
                  </div>
                  <div className="row-fig">
                     <Money value={p.creditImpact} />
                     {p.status === 'pending' ? null : (
                        <Pill tone={STATUS_TONE[p.status]}>
                           {STATUS_LABEL[p.status]}
                        </Pill>
                     )}
                  </div>
               </Link>
            </li>
         ))}
      </ul>
   );
}
