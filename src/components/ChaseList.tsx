/**
 * Suppliers to chase.
 *
 * Purpose: who is holding up the most credit, how many of their bills
 * are missing, and how far up the follow-up ladder they are.
 */
import Link from 'next/link';
import { Money } from '@/components/Money';
import type { PlannedFollowUp } from '@/firm/types';
import { STAGE_LABEL, plural } from '@/lib/labels';

const SHOWN = 5;

export function ChaseList({ followUps }: { followUps: PlannedFollowUp[] }) {
   return (
      <section className="panel" aria-labelledby="chase-title">
         <header>
            <h2 id="chase-title">Suppliers holding up credit</h2>
            <Link className="card-link" href="/suppliers">
               All {plural(followUps.length, 'supplier')}
            </Link>
         </header>
         {followUps.length === 0 ? (
            <p className="empty">Every supplier has filed.</p>
         ) : (
            <ul className="rows">
               {followUps.slice(0, SHOWN).map((f) => (
                  <li className="row" key={f.supplierGstin}>
                     <div className="row-main">
                        <div className="row-title">{f.supplierName}</div>
                        <div className="row-sub">
                           {plural(f.bills.length, 'bill')} ·{' '}
                           {STAGE_LABEL[f.stage]}
                        </div>
                     </div>
                     <div className="row-fig">
                        <Money value={f.creditAtRisk} ink="red" />
                     </div>
                  </li>
               ))}
            </ul>
         )}
      </section>
   );
}
