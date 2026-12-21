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
import { Stamp } from '@/components/Hand';
import { JourneySteps } from '@/components/JourneySteps';
import { LedgerStrip } from '@/components/LedgerStrip';
import { MorningNote } from '@/components/MorningNote';
import { TitleRow } from '@/components/TitleRow';
import { formatRupees } from '@/domain/gst/format';
import { periodLabel } from '@/domain/gst/period';
import { buildJourney, currentStep, firstJourney } from '@/lib/journey';
import { formatDate, formatInstant, plural } from '@/lib/labels';
import { activeClient } from '@/server/clients';
import { getFirm } from '@/server/view';

export default async function MonthPage({
   searchParams,
}: {
   searchParams: Promise<{ welcome?: string }>;
}) {
   const { welcome } = await searchParams;
   const { ws, run, today } = await getFirm();
   const { summary, draft } = run;
   const code = welcome ? (await activeClient())?.code : null;
   const card = code ? <CodeCard code={code} /> : null;
   if (ws.inputs.register.length === 0 && ws.inputs.portal.length === 0) {
      return (
         <>
            <TitleRow
               title={`Welcome, ${ws.business.legalName}`}
               sub={
                  `Your ${periodLabel(ws.period)} return starts with your ` +
                  'files. Bring them in and Milaan does the rest.'
               }
            />
            {card}
            <JourneySteps steps={firstJourney()} currentId="files" />
         </>
      );
   }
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
   const sub = !now
      ? 'Nothing needs you right now.'
      : decisions > 0
        ? `${plural(decisions, 'decision')} between you and filing. ` +
          `Start with “${now.title}”.`
        : `Nothing left to decide. Next: “${now.title}”, ` +
          `due ${formatDate(draft.dueDate)}.`;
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
         {card}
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
               <MorningNote ws={ws} run={run} today={today} />
            </div>
            <div className="span-12">
               <LedgerStrip findings={run.findings} />
            </div>
         </div>
         {summary.overClaimIfFromBooks > 0 ? (
            <p className="table-foot">
               Filing straight from the books you brought would have
               over-claimed {formatRupees(summary.overClaimIfFromBooks)}. Milaan
               claims only what GSTR-2B backs.
            </p>
         ) : null}
      </>
   );
}

/**
 * Purpose: the access code, shown once on a new client's first screen.
 */
function CodeCard({ code }: { code: string }) {
   return (
      <section className="code-card" aria-labelledby="code-title">
         <Stamp tone="blue">Registered · मिलान</Stamp>
         <div>
            <h2 id="code-title">Your access code</h2>
            <span className="code-value">{code}</span>
            <p>
               Write it down. It opens these books on any device; it is also on
               the Your files page.
            </p>
         </div>
      </section>
   );
}
