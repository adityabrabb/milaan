/**
 * Overview.
 *
 * Purpose: answer "how much credit can I claim this month, and what
 * stands between me and filing?" with the figure first, the month's
 * bills at a glance, and the decisions waiting.
 */
import Link from 'next/link';
import { checkAgain } from '@/server/actions';
import { ChaseList } from '@/components/ChaseList';
import { CreditStrip } from '@/components/CreditStrip';
import { LedgerStrip } from '@/components/LedgerStrip';
import { WaitingList } from '@/components/WaitingList';
import { TitleRow } from '@/components/TitleRow';
import { formatRupees } from '@/domain/gst/format';
import { periodLabel } from '@/domain/gst/period';
import { formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

export default async function OverviewPage() {
   const { ws, run } = await getFirm();
   const { summary, draft } = run;
   if (!summary || !draft) {
      return (
         <TitleRow title="Overview" sub="The last run failed: see the run log.">
            <Link className="btn primary" href="/runs">
               Open run log
            </Link>
         </TitleRow>
      );
   }
   const pending = ws.proposals.filter((p) => p.status === 'pending').length;
   const finding =
      summary.creditAtRisk > 0
         ? `${formatRupees(summary.creditAtRisk)} of credit is at risk. ` +
           `${plural(summary.suppliersToChase, 'supplier')} ` +
           `to chase, ${plural(pending, 'action')} waiting for you.`
         : 'Every booked bill is backed by GSTR-2B.';
   return (
      <>
         <TitleRow title={`${periodLabel(ws.period)} return`} sub={finding}>
            <form action={checkAgain}>
               <span className="stamp">
                  Checked {formatInstant(run.finishedAt)}
               </span>{' '}
               <button className="btn" type="submit">
                  Check again
               </button>
            </form>
            <Link className="btn primary" href="/actions">
               Review {plural(pending, 'action')}
            </Link>
         </TitleRow>
         <div className="grid top">
            <div className="span-12">
               <CreditStrip
                  summary={summary}
                  draft={draft}
                  period={ws.period}
               />
            </div>
            <div className="span-12">
               <LedgerStrip findings={run.findings} />
            </div>
            <div className="span-7">
               <WaitingList proposals={ws.proposals} />
            </div>
            <div className="span-5">
               <ChaseList followUps={run.followUps} />
            </div>
         </div>
      </>
   );
}
