/**
 * To approve.
 *
 * Purpose: the approval queue as a guided pass through the month.
 * One tab per step (books, suppliers, filing) and one for what is
 * decided. The step's next decision is open on the right; a decision
 * moves straight on to the one after, and a finished step points to
 * the next.
 */
import Link from 'next/link';
import { ProposalDetail } from '@/components/actions/ProposalDetail';
import { ProposalList } from '@/components/actions/ProposalList';
import { StepDone } from '@/components/actions/StepDone';
import { Stamp } from '@/components/Hand';
import { TitleRow } from '@/components/TitleRow';
import { isLive, toSendByOwner } from '@/firm/delivery';
import { approveAllMessages } from '@/server/actions';
import {
   asStepId,
   buildJourney,
   currentStep,
   nextStepAfter,
   pendingFor,
   type StepId,
} from '@/lib/journey';
import { STATUS_LABEL, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const STEP_TABS: { id: StepId; label: string }[] = [
   { id: 'books', label: 'Your books' },
   { id: 'suppliers', label: 'Suppliers' },
   { id: 'file', label: 'Filing' },
];

export default async function ActionsPage({
   searchParams,
}: {
   searchParams: Promise<{
      step?: string;
      show?: string;
      id?: string;
      done?: string;
      sent?: string;
   }>;
}) {
   const params = await searchParams;
   const { ws, run } = await getFirm();
   const steps =
      run.summary && run.draft ? buildJourney(ws, run.summary, run.draft) : [];
   const decided = ws.proposals
      .filter((p) => p.status !== 'pending' && p.status !== 'superseded')
      .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''));
   const showDone = params.show === 'done';
   const step: StepId =
      asStepId(params.step) ?? currentStep(steps)?.id ?? 'books';
   const list = showDone ? decided : pendingFor(ws, step);
   const selected =
      ws.proposals.find((p) => p.id === params.id) ?? list[0] ?? null;
   const waiting = steps.reduce((n, s) => n + s.pending, 0);
   const justDone = ws.proposals.find((p) => p.id === params.done);
   const sent = Number(params.sent ?? 0);
   const next = nextStepAfter(steps, step);
   const toSend = toSendByOwner(ws).length;
   return (
      <>
         <TitleRow
            title="To approve"
            sub={`Milaan prepares; you decide. ${plural(waiting, 'decision')} left. Nothing is sent, changed or filed without your yes.`}
         />
         {justDone ? (
            <p className="notice done-notice" role="status">
               <Stamp tone={justDone.status === 'executed' ? 'blue' : 'ink'}>
                  {STATUS_LABEL[justDone.status]}
               </Stamp>
               <span>
                  {justDone.title}. {justDone.result ?? ''}
               </span>
            </p>
         ) : null}
         {sent > 0 ? (
            <p className="notice done-notice" role="status">
               <Stamp>Approved</Stamp>
               <span>
                  {plural(sent, 'message')} approved.{' '}
                  {toSend > 0 ? (
                     <Link href="/suppliers">
                        {plural(toSend, 'message')} for you to send
                     </Link>
                  ) : isLive(ws) ? (
                     <Link href="/suppliers#sent">See how each one went</Link>
                  ) : (
                     'Sending is simulated here.'
                  )}
               </span>
            </p>
         ) : null}
         <nav className="tabs" aria-label="Steps">
            {STEP_TABS.map((t) => {
               const n = pendingFor(ws, t.id).length;
               return (
                  <Link
                     key={t.id}
                     href={`/actions?step=${t.id}`}
                     aria-current={
                        !showDone && t.id === step ? 'page' : undefined
                     }
                  >
                     {t.label}
                     {n > 0 ? <span className="tab-count">{n}</span> : null}
                  </Link>
               );
            })}
            <Link
               href={`/actions?step=${step}&show=done`}
               aria-current={showDone ? 'page' : undefined}
            >
               Decided {decided.length}
            </Link>
         </nav>
         {!showDone && list.length === 0 ? (
            <StepDone step={step} next={next} />
         ) : (
            <div className="grid top">
               <div className="span-5 stack">
                  {!showDone && step === 'suppliers' && list.length > 1 ? (
                     <form action={approveAllMessages} className="bulk">
                        <input type="hidden" name="step" value="suppliers" />
                        <button className="btn" type="submit">
                           Approve all {list.length} messages
                        </button>
                        <span className="hint">
                           Each one is drafted on the right; read a few first.
                        </span>
                     </form>
                  ) : null}
                  <div className="panel">
                     <ProposalList
                        proposals={list}
                        selectedId={selected?.id ?? null}
                        query={
                           showDone ? `step=${step}&show=done` : `step=${step}`
                        }
                     />
                  </div>
               </div>
               <div className="span-7 sticky">
                  {selected ? (
                     <ProposalDetail proposal={selected} />
                  ) : (
                     <p className="empty">Choose one to see it in full.</p>
                  )}
               </div>
            </div>
         )}
      </>
   );
}
