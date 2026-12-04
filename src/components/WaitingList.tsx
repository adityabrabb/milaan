/**
 * Waiting for you.
 *
 * Purpose: the actions the firm has prepared and needs the owner to
 * decide, largest credit first, each one click from its review.
 */
import Link from 'next/link';
import { Money } from '@/components/Money';
import type { Proposal } from '@/firm/types';
import { PROPOSAL_LABEL, plural } from '@/lib/labels';

const SHOWN = 5;

export function WaitingList({ proposals }: { proposals: Proposal[] }) {
   const pending = proposals
      .filter((p) => p.status === 'pending')
      .sort((a, b) => b.creditImpact - a.creditImpact);
   return (
      <section className="panel" aria-labelledby="waiting-title">
         <header>
            <h2 id="waiting-title">Waiting for you</h2>
            <Link className="card-link" href="/actions">
               All {plural(pending.length, 'action')}
            </Link>
         </header>
         {pending.length === 0 ? (
            <p className="empty">
               Nothing to decide. The firm is waiting on suppliers.
            </p>
         ) : (
            <ul className="rows">
               {pending.slice(0, SHOWN).map((p) => (
                  <li className="row" key={p.id}>
                     <div className="row-main">
                        <div className="row-title">{p.title}</div>
                        <div className="row-sub">{PROPOSAL_LABEL[p.kind]}</div>
                     </div>
                     <div className="row-fig">
                        <Money value={p.creditImpact} />
                     </div>
                     <Link className="btn" href={`/actions?id=${p.id}`}>
                        Review
                     </Link>
                  </li>
               ))}
            </ul>
         )}
      </section>
   );
}
