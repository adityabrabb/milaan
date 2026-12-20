/**
 * The quarter, month by month.
 *
 * Purpose: the three months a quarterly return adds up, so the owner
 * can see the totals are theirs, and what PMT-06 already paid.
 */
import { Money } from '@/components/Money';
import { creditOf } from '@/domain/gst/money';
import { periodLabel } from '@/domain/gst/period';
import type { Gstr3bDraft } from '@/domain/returns/gstr3b';

export function QuarterMonths({ draft }: { draft: Gstr3bDraft }) {
   if (!draft.months) return null;
   const rows = draft.months.map((m) => ({
      period: m.period,
      taxable: m.outward.taxable,
      tax: creditOf(m.outward.tax),
      credit:
         creditOf(m.itcAvailable) -
         creditOf(m.itcReversed) +
         creditOf(m.itcReclaimed),
   }));
   const sum = (key: 'taxable' | 'tax' | 'credit') =>
      rows.reduce((total, r) => total + r[key], 0);
   return (
      <section className="panel" aria-labelledby="months-title">
         <header>
            <h2 id="months-title">The months in it</h2>
            <span className="meta">{draft.quarter}</span>
         </header>
         <div className="table-wrap">
            <table>
               <thead>
                  <tr>
                     <th>Month</th>
                     <th className="n">Taxable sales</th>
                     <th className="n">Tax on sales</th>
                     <th className="n">Credit after reversals</th>
                  </tr>
               </thead>
               <tbody>
                  {rows.map((r) => (
                     <tr key={r.period}>
                        <td>{periodLabel(r.period)}</td>
                        <td className="n">
                           <Money value={r.taxable} />
                        </td>
                        <td className="n">
                           <Money value={r.tax} />
                        </td>
                        <td className="n">
                           <Money value={r.credit} ink="blue" />
                        </td>
                     </tr>
                  ))}
                  <tr className="total">
                     <td>{rows.length} months</td>
                     <td className="n">
                        <Money value={sum('taxable')} />
                     </td>
                     <td className="n">
                        <Money value={sum('tax')} />
                     </td>
                     <td className="n">
                        <Money value={sum('credit')} ink="blue" />
                     </td>
                  </tr>
               </tbody>
            </table>
         </div>
         <p className="table-foot">
            Cash for the quarter <Money value={draft.quarterCash ?? 0} />, less{' '}
            <Money value={draft.paidEarlier ?? 0} /> already paid by PMT-06:{' '}
            <Money value={draft.cashTotal} /> to pay.
         </p>
      </section>
   );
}
