/**
 * The munim's hand.
 *
 * Purpose: the marks an accountant makes in a khata, drawn for the
 * app: a pen tick, a ring round a total, a rubber stamp on a decision,
 * and a note in the margin. They carry no meaning on their own; the
 * text beside them always says the same thing in words.
 */
import type { ReactNode } from 'react';

/**
 * Purpose: a tick written with a pen, in the ink of its colour.
 */
export function InkTick({ className = '' }: { className?: string }) {
   return (
      <svg
         className={`ink-tick ${className}`}
         viewBox="0 0 28 28"
         aria-hidden="true"
         focusable="false"
      >
         <path
            d="M4.6 15.6c1.9 1.2 3.9 3.2 5.8 5.6 2.9-5 7.3-10.6 13.2-14.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
         />
      </svg>
   );
}

/**
 * Purpose: a total ringed in pen, the way a munim marks the figure
 * that matters on the page.
 */
export function Ringed({ children }: { children: ReactNode }) {
   return (
      <span className="ringed">
         {children}
         <svg
            className="ring"
            viewBox="0 0 300 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
         >
            <path
               d="M38 14C96 2 236 4 284 30c22 13 8 44-36 56-66 17-186 14-226-8C-6 62 6 30 40 18c30-10 92-14 150-10"
               fill="none"
               stroke="currentColor"
               strokeWidth="3"
               strokeLinecap="round"
            />
         </svg>
      </span>
   );
}

export type StampTone = 'blue' | 'red' | 'ink' | 'paper';

/**
 * Purpose: a rubber stamp, inked a little unevenly and set at an
 * angle, for a decision made.
 */
export function Stamp({
   children,
   tone = 'blue',
}: {
   children: ReactNode;
   tone?: StampTone;
}) {
   return <span className={`stamp-ink ${tone}`}>{children}</span>;
}

/**
 * Purpose: a note in the margin, in the munim's handwriting.
 */
export function Note({
   children,
   tone = 'red',
}: {
   children: ReactNode;
   tone?: StampTone;
}) {
   return <span className={`hand ${tone}`}>{children}</span>;
}
