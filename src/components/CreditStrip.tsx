/**
 * Credit strip.
 *
 * Purpose: the month's answer in four figures: credit safe to claim
 * (the lead, in blue ink), credit the portal does not back (red ink),
 * credit that moves to next month, and the GST left to pay in cash.
 */
import { Ringed } from '@/components/Hand';
import { Money } from '@/components/Money';
import { nextPeriod, periodLabel } from '@/domain/gst/period';
import type { ReconSummary } from '@/domain/recon/summary';
import type { Gstr3bDraft } from '@/domain/returns/gstr3b';
import { formatDate, plural } from '@/lib/labels';

export function CreditStrip({
   summary,
   draft,
   period,
}: {
   summary: ReconSummary;
   draft: Gstr3bDraft;
   period: string;
}) {
   const later = periodLabel(nextPeriod(period)).split(' ')[0];
   return (
      <section className="kpis" aria-label="Credit this month">
         <div className="kpi lead">
            <div className="kpi-label">Credit you can claim now</div>
            <div className="kpi-value">
               <Ringed>
                  <Money value={summary.creditClaimable} ink="blue" />
               </Ringed>
            </div>
            <div className="kpi-note">
               of <Money value={summary.creditInBooks} /> in your books
            </div>
         </div>
         <div className="kpi">
            <div className="kpi-label">Credit at risk</div>
            <div className="kpi-value">
               <Money value={summary.creditAtRisk} ink="red" />
            </div>
            <div className="kpi-note">
               {plural(summary.suppliersToChase, 'supplier')} to chase
            </div>
         </div>
         <div className="kpi">
            <div className="kpi-label">Moves to {later}</div>
            <div className="kpi-value">
               <Money value={summary.creditDeferred} />
            </div>
            <div className="kpi-note">
               {plural(summary.counts.NEXT_PERIOD, 'bill')} filed late
            </div>
         </div>
         <div className="kpi">
            <div className="kpi-label">GST to pay in cash</div>
            <div className="kpi-value">
               <Money value={draft.cashTotal} />
            </div>
            <div className="kpi-note">due {formatDate(draft.dueDate)}</div>
         </div>
      </section>
   );
}
