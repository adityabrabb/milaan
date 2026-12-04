/**
 * Actions.
 *
 * Purpose: the approval queue. Everything the firm wants to do that
 * reaches outside or changes the books waits here for a person:
 * the list on the left, the selected action in full on the right.
 */
import Link from 'next/link';
import { ProposalDetail } from '@/components/actions/ProposalDetail';
import { ProposalList } from '@/components/actions/ProposalList';
import { TitleRow } from '@/components/TitleRow';
import type { Proposal } from '@/firm/types';
import { plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const VIEWS = [
   {
      id: 'waiting',
      label: 'Waiting',
      keep: (p: Proposal) => p.status === 'pending',
   },
   {
      id: 'done',
      label: 'Decided',
      keep: (p: Proposal) =>
         p.status !== 'pending' && p.status !== 'superseded',
   },
   { id: 'all', label: 'All', keep: () => true },
] as const;

export default async function ActionsPage({
   searchParams,
}: {
   searchParams: Promise<{ show?: string; id?: string }>;
}) {
   const { show = 'waiting', id } = await searchParams;
   const { ws } = await getFirm();
   const view = VIEWS.find((v) => v.id === show) ?? VIEWS[0];
   const list = ws.proposals
      .filter(view.keep)
      .sort((a, b) => b.creditImpact - a.creditImpact);
   const selected = ws.proposals.find((p) => p.id === id) ?? list[0] ?? null;
   const waiting = ws.proposals.filter((p) => p.status === 'pending').length;
   return (
      <>
         <TitleRow
            title="Actions"
            sub={`The firm prepares; you decide. ${plural(waiting, 'action')} waiting. Nothing is sent, changed or filed without your approval.`}
         />
         <nav className="tabs" aria-label="Filter actions">
            {VIEWS.map((v) => (
               <Link
                  key={v.id}
                  href={`/actions?show=${v.id}`}
                  aria-current={v.id === view.id ? 'page' : undefined}
               >
                  {v.label} {ws.proposals.filter(v.keep).length}
               </Link>
            ))}
         </nav>
         <div className="grid top">
            <div className="span-5 panel">
               <ProposalList
                  proposals={list}
                  selectedId={selected?.id ?? null}
                  show={view.id}
               />
            </div>
            <div className="span-7 sticky">
               {selected ? (
                  <ProposalDetail proposal={selected} />
               ) : (
                  <p className="empty">Choose an action to see it in full.</p>
               )}
            </div>
         </div>
      </>
   );
}
