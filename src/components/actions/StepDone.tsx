/**
 * Step done.
 *
 * Purpose: what the owner sees when a step has nothing left to
 * decide: a plain line on why, and the way on to the next step (or
 * back to the month when nothing else waits).
 */
import Link from 'next/link';
import { InkTick, Note } from '@/components/Hand';
import type { JourneyStep, StepId } from '@/lib/journey';

const DONE_LINE: Record<StepId, string> = {
   files: 'Your files are in.',
   books: 'Your books agree with GSTR-2B. Nothing to correct.',
   suppliers:
      'No messages to approve. Milaan checks GSTR-2B every day and ' +
      'drafts the next reminder when one is due.',
   file:
      'Nothing to file yet. The return opens for your yes once your ' +
      'books are fixed.',
};

export function StepDone({
   step,
   next,
}: {
   step: StepId;
   next: JourneyStep | null;
}) {
   return (
      <section className="panel step-done" aria-labelledby="done-title">
         <InkTick className="big-tick" />
         <Note tone="blue">all clear</Note>
         <h2 id="done-title">Nothing waiting here</h2>
         <p>{DONE_LINE[step]}</p>
         {next ? (
            <Link className="btn primary" href={`/actions?step=${next.id}`}>
               Next: {next.title} ({next.pending})
            </Link>
         ) : (
            <Link className="btn primary" href="/">
               Back to your month
            </Link>
         )}
      </section>
   );
}
