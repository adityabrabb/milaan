/**
 * The month in four steps.
 *
 * Purpose: the home screen's spine. Each step shows where it stands
 * and the one thing to do; the step waiting on the owner is the one
 * that stands out, so the next move is never a search.
 */
import Link from 'next/link';
import { InkTick, Note } from '@/components/Hand';
import type { JourneyStep, StepState } from '@/lib/journey';

// ----- Step numbers as a khata numbers its pages.
const DEVANAGARI_DIGITS = ['१', '२', '३', '४'];

const STATE_LABEL: Record<StepState, string> = {
   done: 'done',
   yours: 'your turn',
   waiting: 'waiting',
   locked: 'not yet',
};

/**
 * Purpose: the ink of a step's margin note.
 */
function noteTone(state: StepState): 'blue' | 'red' | 'ink' {
   if (state === 'done') return 'blue';
   if (state === 'yours') return 'red';
   return 'ink';
}

/**
 * Purpose: the link each step offers, worded for its state.
 */
function stepLink(step: JourneyStep): { href: string; label: string } {
   if (step.id === 'files') {
      return {
         href: '/upload',
         label:
            step.state === 'yours'
               ? 'Upload your files'
               : 'Add or replace files',
      };
   }
   if (step.id === 'file' && step.state !== 'yours') {
      return { href: '/return', label: 'See the draft return' };
   }
   // ----- Yours with nothing to decide: approved, left for you to do.
   if (step.state === 'yours' && step.pending === 0) {
      return step.id === 'file'
         ? { href: '/return', label: 'File it' }
         : { href: '/suppliers#sent', label: 'Send them' };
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
                     {step.state === 'done' ? (
                        <InkTick className="step-tick" />
                     ) : (
                        <span className="step-n" aria-hidden="true">
                           {DEVANAGARI_DIGITS[i]}
                        </span>
                     )}
                     <Note tone={current ? 'paper' : noteTone(step.state)}>
                        {current ? 'start here' : STATE_LABEL[step.state]}
                     </Note>
                  </div>
                  <h2 className="step-title">{step.title}</h2>
                  <p className="step-line">{step.line}</p>
                  {step.quiet ? null : (
                     <Link
                        className={current ? 'btn primary' : 'step-link'}
                        href={link.href}
                     >
                        {link.label}
                     </Link>
                  )}
               </li>
            );
         })}
      </ol>
   );
}
