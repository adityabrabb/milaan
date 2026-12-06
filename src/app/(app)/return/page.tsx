/**
 * GSTR-3B.
 *
 * Purpose: the return the firm has prepared: tax on sales, credit by
 * head, how the credit pays the tax, the cash left to pay, and the
 * checks that must pass before it can be filed.
 */
import Link from 'next/link';
import { InkTick } from '@/components/Hand';
import { Money, Pill } from '@/components/Money';
import { LeftOut } from '@/components/LeftOut';
import { TitleRow } from '@/components/TitleRow';
import { creditOf } from '@/domain/gst/money';
import { periodLabel } from '@/domain/gst/period';
import type { TaxCredit } from '@/domain/gst/types';
import { formatDate, formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const HEADS: { key: keyof TaxCredit; label: string }[] = [
   { key: 'igst', label: 'Integrated tax (IGST)' },
   { key: 'cgst', label: 'Central tax (CGST)' },
   { key: 'sgst', label: 'State tax (SGST)' },
   { key: 'cess', label: 'Cess' },
];

const CHECK_TONE = { pass: 'pos', warn: 'warn', block: 'neg' } as const;
const CHECK_WORD = { pass: 'Pass', warn: 'Review', block: 'Blocks filing' };

export default async function ReturnPage() {
   const { ws, run } = await getFirm();
   const { draft, summary } = run;
   if (!draft) {
      return <TitleRow title="GSTR-3B" sub="No draft: the last run failed." />;
   }
   const filed = ws.filings.find((f) => f.period === draft.period);
   // ----- Reverse-charge tax: owed on purchases, always paid in cash.
   const rcmTax = draft.inwardRcm ? creditOf(draft.inwardRcm.tax) : 0;
   // ----- Rule 37: credit off for bills unpaid after 180 days, and back
   // ----- for bills paid since.
   const adjustments = [
      {
         label: 'Less: bills unpaid after 180 days',
         sub: 'Rule 37, Table 4(B)(2): paid back until the supplier is paid',
         sign: '− ',
         value: draft.itcReversed ? creditOf(draft.itcReversed) : 0,
         ink: 'red' as const,
      },
      {
         label: 'Add: paid since, claimed back',
         sub: 'Credit reversed earlier under rule 37',
         sign: '+ ',
         value: draft.itcReclaimed ? creditOf(draft.itcReclaimed) : 0,
         ink: 'blue' as const,
      },
   ].filter((a) => a.value > 0);
   const status = filed
      ? `Filed ${formatInstant(filed.filedAt)} (simulated), reference ${filed.reference}.`
      : `Due ${formatDate(draft.dueDate)}, ${plural(Math.max(0, draft.daysLeft), 'day')} left.`;
   return (
      <>
         <TitleRow
            title={
               draft.form === 'PMT06'
                  ? `PMT-06 for ${periodLabel(draft.period)}`
                  : draft.form === 'GSTR3B-Q'
                    ? `GSTR-3B for ${draft.quarter}`
                    : `GSTR-3B for ${periodLabel(draft.period)}`
            }
            sub={status}
         >
            {filed ? null : draft.canFile ? (
               <Link className="btn primary" href="/actions">
                  Review filing
               </Link>
            ) : (
               <Link className="btn primary" href="/actions">
                  Fix what blocks it
               </Link>
            )}
         </TitleRow>
         <div className="grid top">
            <section className="panel span-8" aria-labelledby="setoff-title">
               <header>
                  <h2 id="setoff-title">Tax, credit and cash</h2>
                  <span className="meta">Tables 3.1(a), 3.1(d), 4 and 6.1</span>
               </header>
               <div className="table-wrap">
                  <table>
                     <thead>
                        <tr>
                           <th>Head</th>
                           <th className="n">Tax due</th>
                           <th className="n">Credit available</th>
                           <th className="n">Credit used</th>
                           <th className="n">Cash to pay</th>
                           <th className="n">Carried forward</th>
                        </tr>
                     </thead>
                     <tbody>
                        {HEADS.map((h) => (
                           <tr key={h.key}>
                              <td>{h.label}</td>
                              <td className="n">
                                 <Money value={draft.outward.tax[h.key]} />
                              </td>
                              <td className="n">
                                 <Money
                                    value={draft.itcAvailable[h.key]}
                                    ink="blue"
                                 />
                              </td>
                              <td className="n">
                                 <Money
                                    value={draft.setOff.creditUsed[h.key]}
                                 />
                              </td>
                              <td className="n">
                                 <Money
                                    value={draft.setOff.cashPayable[h.key]}
                                 />
                              </td>
                              <td className="n">
                                 <Money
                                    value={draft.setOff.carryForward[h.key]}
                                 />
                              </td>
                           </tr>
                        ))}
                        {rcmTax > 0 ? (
                           <tr>
                              <td>
                                 Reverse charge on purchases
                                 <div className="row-sub">
                                    Table 3.1(d): paid in cash, claimed back in
                                    4A(3)
                                 </div>
                              </td>
                              <td className="n">
                                 <Money value={rcmTax} />
                              </td>
                              <td className="n">
                                 <span className="muted">in heads above</span>
                              </td>
                              <td className="n">
                                 <Money value={0} />
                              </td>
                              <td className="n">
                                 <Money value={rcmTax} />
                              </td>
                              <td className="n">
                                 <Money value={0} />
                              </td>
                           </tr>
                        ) : null}
                        {adjustments.map((a) => (
                           <tr key={a.label}>
                              <td>
                                 {a.label}
                                 <div className="row-sub">{a.sub}</div>
                              </td>
                              <td className="n" />
                              <td className="n">
                                 {a.sign}
                                 <Money value={a.value} ink={a.ink} />
                              </td>
                              <td className="n" colSpan={3} />
                           </tr>
                        ))}
                        <tr className="total">
                           <td>Total</td>
                           <td className="n">
                              <Money
                                 value={creditOf(draft.outward.tax) + rcmTax}
                              />
                           </td>
                           <td className="n">
                              <Money
                                 value={creditOf(
                                    draft.itcNet ?? draft.itcAvailable,
                                 )}
                                 ink="blue"
                              />
                           </td>
                           <td className="n">
                              <Money
                                 value={creditOf(draft.setOff.creditUsed)}
                              />
                           </td>
                           <td className="n">
                              <Money value={draft.cashTotal} />
                           </td>
                           <td className="n">
                              <Money
                                 value={creditOf(draft.setOff.carryForward)}
                              />
                           </td>
                        </tr>
                     </tbody>
                  </table>
               </div>
               <p className="table-foot">
                  Taxable sales <Money value={draft.outward.taxable} />
                  {ws.inputs.sales?.length ? (
                     <>
                        , from the same invoices as your{' '}
                        <Link href="/sales">GSTR-1</Link>
                     </>
                  ) : null}
                  . Credit is set off in the legal order: IGST first; CGST and
                  SGST never pay each other.
               </p>
            </section>
            <section className="panel span-4" aria-labelledby="checks-title">
               <header>
                  <h2 id="checks-title">Before filing</h2>
               </header>
               <ul className="rows">
                  {draft.checks.map((c) => (
                     <li className="row check" key={c.id}>
                        <div className="row-main">{c.message}</div>
                        {c.status === 'pass' ? (
                           <span className="check-mark">
                              <InkTick />
                              <span className="visually-hidden">
                                 {CHECK_WORD[c.status]}
                              </span>
                           </span>
                        ) : (
                           <Pill tone={CHECK_TONE[c.status]}>
                              {CHECK_WORD[c.status]}
                           </Pill>
                        )}
                     </li>
                  ))}
               </ul>
            </section>
            {summary ? (
               <div className="span-12">
                  <LeftOut summary={summary} findings={run.findings} />
               </div>
            ) : null}
         </div>
      </>
   );
}
