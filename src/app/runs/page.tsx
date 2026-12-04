/**
 * Run log.
 *
 * Purpose: proof of how the firm works: every run of the month with
 * its steps, attempts and timings, and the trail of who did what.
 */
import { Pill } from '@/components/Money';
import { TitleRow } from '@/components/TitleRow';
import { checkAgain } from '@/server/actions';
import { STEP_TONE, formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const AUDIT_SHOWN = 20;

export default async function RunsPage() {
   const { ws, run } = await getFirm();
   return (
      <>
         <TitleRow
            title="Run log"
            sub="Same inputs, same run: a run's id is a hash of everything it read, so re-running unchanged data proposes nothing twice."
         >
            <form action={checkAgain}>
               <button className="btn primary" type="submit">
                  Run again now
               </button>
            </form>
         </TitleRow>
         <div className="grid top">
            <section className="panel span-7" aria-labelledby="steps-title">
               <header>
                  <h2 id="steps-title">Latest run</h2>
                  <span className="meta">
                     <span className="mono">{run.id}</span> ·{' '}
                     {formatInstant(run.finishedAt)} · started by {run.trigger}
                  </span>
               </header>
               <div className="table-wrap">
                  <table>
                     <thead>
                        <tr>
                           <th>Step</th>
                           <th>Result</th>
                           <th className="n">Tries</th>
                           <th className="n">Time</th>
                        </tr>
                     </thead>
                     <tbody>
                        {run.steps.map((s) => (
                           <tr key={s.name}>
                              <td>
                                 {s.name}
                                 {s.note ? (
                                    <span className="sub">{s.note}</span>
                                 ) : null}
                              </td>
                              <td>
                                 <Pill tone={STEP_TONE[s.status]}>
                                    {s.status}
                                 </Pill>
                              </td>
                              <td className="n num">{s.attempts}</td>
                              <td className="n num">{s.ms} ms</td>
                           </tr>
                        ))}
                     </tbody>
                  </table>
               </div>
               <p className="table-foot">
                  {plural(run.proposalIds.length, 'new action')} queued by this
                  run.
               </p>
            </section>
            <section className="panel span-5" aria-labelledby="trail-title">
               <header>
                  <h2 id="trail-title">Trail</h2>
                  <span className="meta">
                     {plural(ws.runs.length, 'run')} kept
                  </span>
               </header>
               <ul className="rows">
                  {ws.audit.slice(0, AUDIT_SHOWN).map((a, i) => (
                     <li className="row" key={`${a.at}-${i}`}>
                        <div className="row-main">
                           <div className="row-title">
                              {a.actor} · {a.action}
                           </div>
                           <div className="row-sub">{a.detail || a.target}</div>
                        </div>
                        <span className="stamp">{formatInstant(a.at)}</span>
                     </li>
                  ))}
               </ul>
            </section>
         </div>
      </>
   );
}
