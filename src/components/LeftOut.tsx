/**
 * Credit left out.
 *
 * Purpose: why the return claims less than the books hold: each reason
 * with its amount, and what claiming straight from the books would
 * cost (an over-claim that draws a DRC-01C notice).
 */
import { Money } from '@/components/Money';
import { formatRupees } from '@/domain/gst/format';
import type { ReconSummary } from '@/domain/recon/summary';
import type { Finding } from '@/domain/recon/types';

export function LeftOut({
   summary,
   findings,
}: {
   summary: ReconSummary;
   findings: Finding[];
}) {
   const sumOf = (kind: string) =>
      findings
         .filter((f) => f.kind === kind)
         .reduce((s, f) => s + f.creditAtRisk, 0);
   const blocked = sumOf('ITC_BLOCKED');
   const barred = sumOf('TIME_BARRED');
   const reasons = [
      {
         label: 'Not backed by GSTR-2B',
         sub: 'Supplier has not filed, amounts differ, or booked twice',
         value: summary.creditAtRisk - blocked - barred,
         ink: 'red' as const,
      },
      {
         label: 'Marked not available in 2B',
         sub: 'Table 4D: the law blocks this credit',
         value: blocked,
      },
      ...(barred > 0
         ? [
              {
                 label: 'Past the time limit',
                 sub: 'Section 16(4): a past year’s bill, claimable only until 30 Nov',
                 value: barred,
              },
           ]
         : []),
      {
         label: 'Moves to next month',
         sub: 'Filed late by the supplier; claimed when it appears',
         value: summary.creditDeferred,
      },
   ];
   return (
      <section className="panel" aria-labelledby="leftout-title">
         <header>
            <h2 id="leftout-title">Credit left out of this return</h2>
            <span className="meta">
               In your books <Money value={summary.creditInBooks} /> · in 2B{' '}
               <Money value={summary.creditIn2B} />
            </span>
         </header>
         <ul className="rows leftout">
            {reasons.map((r) => (
               <li className="row" key={r.label}>
                  <div className="row-main">
                     <div className="row-title">{r.label}</div>
                     <div className="row-sub">{r.sub}</div>
                  </div>
                  <div className="row-fig">
                     <Money value={Math.round(r.value)} ink={r.ink} />
                  </div>
               </li>
            ))}
         </ul>
         {summary.overClaimIfFromBooks > 0 ? (
            <p className="table-foot">
               Claiming straight from the books you brought would have
               over-claimed {formatRupees(summary.overClaimIfFromBooks)} against
               2B: the mismatch the department flags with a DRC-01C notice.
            </p>
         ) : null}
      </section>
   );
}
