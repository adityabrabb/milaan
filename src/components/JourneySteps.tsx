/**
 * The month in four steps.
 *
 * Purpose: the home screen's spine. Each step shows where it stands
 * and the one thing to do; the step waiting on the owner is the one
 * that stands out, so the next move is never a search.
 */
import Link from 'next/link';
import type { JourneyStep, StepState } from '@/lib/journey';

const STATE_LABEL: Record<StepState, string> = {
   done: 'Done',
   yours: 'Your turn',
   waiting: 'Waiting',
   locked: 'Not yet',
};

/**
 * Purpose: the link each step offers, worded for its state.
 */
function stepLink(step: JourneyStep): { href: string; label: string } {
   if (step.id === 'files') {
      return { href: '/upload', label: 'Add or replace files' };
   }
   if (step.id === 'file' && step.state !== 'yours') {
      return { href: '/return', label: 'See the draft return' };
   }
   if (step.state === 'yours') {
      return {
         href: `/actions?step=${step.id}`,
         label:
            step.id === 'file' ? 'Review and file' : `Review ${step.pending}`,
      };
   }
   if (step.id === 'suppliers') {
      return { href: '/suppliers', label: 'See suppliers' };
   }
   return {
      href: `/actions?step=${step.id}&show=done`,
      label: 'See what was done',
   };
}

export function JourneySteps({
   steps,
   currentId,
}: {
   steps: JourneyStep[];
   currentId: string | null;
}) {
   return (
      <ol className="journey" aria-label="This month, step by step">
         {steps.map((step, i) => {
            const link = stepLink(step);
            const current = step.id === currentId;
            return (
               <li
                  key={step.id}
                  className={`step ${step.state}${current ? ' current' : ''}`}
                  aria-current={current ? 'step' : undefined}
               >
                  <div className="step-head">
                     <span className="step-n" aria-hidden="true">
                        {step.state === 'done' ? '✓' : i + 1}
                     </span>
                     <span className="step-state">
                        {STATE_LABEL[step.state]}
                     </span>
                  </div>
                  <h2 className="step-title">{step.title}</h2>
                  <p className="step-line">{step.line}</p>
                  <Link
                     className={current ? 'btn primary' : 'step-link'}
                     href={link.href}
                  >
                     {link.label}
                  </Link>
               </li>
            );
         })}
      </ol>
   );
}
