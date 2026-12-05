/**
 * Your month.
 *
 * Purpose: answer "what do I do now?" first, then "how much credit
 * can I claim?". The month is four steps with the current one picked
 * out; the credit figures and the month's bills sit under it.
 */
import Link from 'next/link';
import { checkAgain } from '@/server/actions';
import { CreditStrip } from '@/components/CreditStrip';
import { JourneySteps } from '@/components/JourneySteps';
import { LedgerStrip } from '@/components/LedgerStrip';
import { TitleRow } from '@/components/TitleRow';
import { formatRupees } from '@/domain/gst/format';
import { periodLabel } from '@/domain/gst/period';
import { buildJourney, currentStep } from '@/lib/journey';
import { formatDate, formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

export default async function MonthPage() {
   const { ws, run } = await getFirm();
   const { summary, draft } = run;
   if (!summary || !draft) {
      return (
         <TitleRow
            title="Your month"
            sub="The last check failed: see the run log."
         >
            <Link className="btn primary" href="/runs">
               Open run log
            </Link>
         </TitleRow>
      );
   }
   const steps = buildJourney(ws, summary, draft);
   const now = currentStep(steps);
   const decisions = steps.reduce((n, s) => n + s.pending, 0);
   const sub = now
      ? `${plural(decisions, 'decision')} between you and filing. ` +
        `Start with “${now.title}”.`
      : `Nothing needs you right now. Due ${formatDate(draft.dueDate)}.`;
   return (
      <>
         <TitleRow title={`Your ${periodLabel(ws.period)} return`} sub={sub}>
            <form action={checkAgain} className="check-form">
               <span className="stamp">
                  Checked {formatInstant(run.finishedAt)}
               </span>{' '}
               <button className="btn" type="submit">
                  Check again
               </button>
            </form>
         </TitleRow>
         <div className="grid top">
            <div className="span-12">
               <JourneySteps steps={steps} currentId={now?.id ?? null} />
            </div>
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
         </div>
         {summary.overClaimIfFromBooks > 0 ? (
            <p className="table-foot">
               Filing straight from your books would over-claim{' '}
               {formatRupees(summary.overClaimIfFromBooks)}. Milaan claims only
               what GSTR-2B backs.
            </p>
         ) : null}
      </>
   );
}
