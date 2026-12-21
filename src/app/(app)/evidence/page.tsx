/**
 * Evidence.
 *
 * Purpose: how well the matcher works, measured: synthetic months with
 * every error planted at a known rate, scored bill by bill against the
 * right answer, in a clean and a hard (noisy) mode. Below, how well
 * Gemini reads bill images.
 */
import report from '../../../../eval/report.json';
import { BillReading } from '@/components/BillReading';
import { Money } from '@/components/Money';
import { TitleRow } from '@/components/TitleRow';
import type { EvalReport } from '@/eval/report';
import { KIND_LABEL, formatInstant, plural } from '@/lib/labels';

const PERCENT = 100;

/**
 * Purpose: a ratio as "99.7%".
 */
function pct(value: number): string {
   return `${(value * PERCENT).toFixed(1)}%`;
}

export default function EvidencePage() {
   const data = report as EvalReport;
   return (
      <>
         <TitleRow
            title="Evidence"
            sub={`${plural(data.seeds, 'synthetic month')} per mode, ${data.billsPerMonth} bills each, every mistake planted with its right answer. Run it yourself: npm run eval.`}
         />
         <div className="grid top">
            {data.modes.map((m) => (
               <section
                  className="panel span-6"
                  key={m.mode}
                  aria-labelledby={`mode-${m.mode}`}
               >
                  <header>
                     <h2 id={`mode-${m.mode}`}>
                        {m.mode === 'clean' ? 'Clean files' : 'Messy files'}
                     </h2>
                     <span className="meta">
                        {plural(m.score.bills, 'bill')} scored
                     </span>
                  </header>
                  <dl className="facts">
                     <div>
                        <dt>Bills classified right</dt>
                        <dd className="num">{pct(m.score.accuracy)}</dd>
                     </div>
                     <div>
                        <dt>Credit flagged at risk</dt>
                        <dd>
                           <Money value={m.score.creditAtRiskFound} />
                           <div className="row-sub">
                              <Money value={m.score.creditAtRiskTrue} /> truly
                              at risk
                           </div>
                        </dd>
                     </div>
                     <div>
                        <dt>Time per month</dt>
                        <dd className="num">{m.msPerMonthMean} ms</dd>
                     </div>
                  </dl>
                  <div className="table-wrap">
                     <table>
                        <thead>
                           <tr>
                              <th>Finding</th>
                              <th className="n">Bills</th>
                              <th className="n">Precision</th>
                              <th className="n">Recall</th>
                           </tr>
                        </thead>
                        <tbody>
                           {m.score.perKind.map((k) => (
                              <tr key={k.kind}>
                                 <td>{KIND_LABEL[k.kind]}</td>
                                 <td className="n num">{k.support}</td>
                                 <td className="n num">{pct(k.precision)}</td>
                                 <td className="n num">{pct(k.recall)}</td>
                              </tr>
                           ))}
                        </tbody>
                     </table>
                  </div>
               </section>
            ))}
            <BillReading />
         </div>
         <p className="table-foot">
            Messy files re-type half the invoice numbers, a third of the GSTINs,
            shift a fifth of the dates by a day and add paise rounding drift.
            Report generated {formatInstant(data.generatedAt)}.
         </p>
      </>
   );
}
