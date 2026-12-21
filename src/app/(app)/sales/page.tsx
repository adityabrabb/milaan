/**
 * Sales and GSTR-1.
 *
 * Purpose: the month's sales as GSTR-1 sees them, section by section,
 * with the JSON to upload on the portal. The same totals are the tax
 * on sales in GSTR-3B, so the two returns always agree.
 */
import Link from 'next/link';
import { Money } from '@/components/Money';
import { TitleRow } from '@/components/TitleRow';
import { creditOf } from '@/domain/gst/money';
import { gstr1DueDate, periodLabel } from '@/domain/gst/period';
import { quarterLabel, quarterlySalesDue } from '@/domain/gst/qrmp';
import { summariseGstr1 } from '@/domain/returns/gstr1';
import { formatDate, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const BUYERS_SHOWN = 8;

export default async function SalesPage() {
   const { ws } = await getFirm();
   const sales = ws.inputs.sales ?? [];
   const month = periodLabel(ws.period);
   const quarterly =
      ws.business.filing === 'quarterly' ? quarterlySalesDue(ws.period) : null;
   const due = formatDate(quarterly?.gstr1 ?? gstr1DueDate(ws.period));
   const dueLine = !quarterly
      ? `Due ${due}.`
      : `Quarterly filer: GSTR-1 for ${quarterLabel(ws.period)} is due ${due}` +
        (quarterly.iff
           ? `; this month’s B2B invoices can go early by IFF until ${formatDate(quarterly.iff)}.`
           : '.');
   if (sales.length === 0) {
      return (
         <>
            <TitleRow
               title={`GSTR-1 for ${month}`}
               sub={`${dueLine} Your sales return.`}
            />
            <section className="panel">
               <p className="empty">
                  No sales register yet. Upload this month&apos;s sales (Tally
                  sales register or any CSV with invoice number, date, buyer
                  GSTIN and tax) and Milaan builds GSTR-1 and the tax on sales
                  in GSTR-3B from it. <Link href="/upload">Upload sales</Link>
               </p>
            </section>
         </>
      );
   }
   const summary = summariseGstr1(sales, ws.business.gstin, ws.period);
   const buyers = new Map<
      string,
      { name: string; count: number; value: number }
   >();
   for (const s of sales.filter((x) => x.buyerGstin)) {
      const b = buyers.get(s.buyerGstin) ?? {
         name: s.buyerName,
         count: 0,
         value: 0,
      };
      b.count += 1;
      b.value += s.value;
      buyers.set(s.buyerGstin, b);
   }
   const top = [...buyers.entries()]
      .sort((a, b) => b[1].value - a[1].value)
      .slice(0, BUYERS_SHOWN);
   return (
      <>
         <TitleRow
            title={`${quarterly ? 'Sales' : 'GSTR-1'} for ${month}`}
            sub={`${dueLine} ${plural(sales.length, 'invoice')} from your sales register.`}
         >
            <a className="btn primary" href="/sales/gstr1.json" download>
               Download GSTR-1 JSON
            </a>
         </TitleRow>
         <div className="grid top">
            <section className="panel span-8" aria-labelledby="g1-title">
               <header>
                  <h2 id="g1-title">Sales by section</h2>
                  <span className="meta">Tables 4A, 5 and 7</span>
               </header>
               <div className="table-wrap">
                  <table>
                     <thead>
                        <tr>
                           <th>Section</th>
                           <th className="n">Invoices</th>
                           <th className="n">Taxable</th>
                           <th className="n">IGST</th>
                           <th className="n">CGST + SGST</th>
                           <th className="n">Tax</th>
                        </tr>
                     </thead>
                     <tbody>
                        {summary.sections.map((s) => (
                           <tr key={s.id}>
                              <td>{s.label}</td>
                              <td className="n">{s.invoices}</td>
                              <td className="n">
                                 <Money value={s.taxable} />
                              </td>
                              <td className="n">
                                 <Money value={s.tax.igst} />
                              </td>
                              <td className="n">
                                 <Money value={s.tax.cgst + s.tax.sgst} />
                              </td>
                              <td className="n">
                                 <Money value={creditOf(s.tax)} />
                              </td>
                           </tr>
                        ))}
                        <tr className="total">
                           <td>Total, into GSTR-3B 3.1(a)</td>
                           <td className="n">{sales.length}</td>
                           <td className="n">
                              <Money value={summary.outward.taxable} />
                           </td>
                           <td className="n">
                              <Money value={summary.outward.tax.igst} />
                           </td>
                           <td className="n">
                              <Money
                                 value={
                                    summary.outward.tax.cgst +
                                    summary.outward.tax.sgst
                                 }
                              />
                           </td>
                           <td className="n">
                              <Money value={creditOf(summary.outward.tax)} />
                           </td>
                        </tr>
                     </tbody>
                  </table>
               </div>
               <p className="table-foot">
                  Large sales to other states without a GSTIN (over ₹1 lakh) are
                  listed one by one; other such sales are summed by state and
                  rate. On the portal: Returns, GSTR-1, Prepare offline, Upload.
                  Filing GSTR-1 stays with you.
               </p>
            </section>
            <section className="panel span-4" aria-labelledby="g1-checks">
               <header>
                  <h2 id="g1-checks">Checks</h2>
               </header>
               {summary.warnings.length === 0 ? (
                  <p className="empty">
                     Every buyer GSTIN checks out and every sale charges the
                     right tax for its state.
                  </p>
               ) : (
                  <ul className="rows">
                     {summary.warnings.map((w) => (
                        <li className="row" key={w}>
                           <div className="row-main">{w}</div>
                        </li>
                     ))}
                  </ul>
               )}
            </section>
            <section className="panel span-12" aria-labelledby="g1-buyers">
               <header>
                  <h2 id="g1-buyers">Registered buyers</h2>
                  <span className="meta">
                     They claim credit on these bills, so they must match
                  </span>
               </header>
               <ul className="rows">
                  {top.map(([gstin, b]) => (
                     <li className="row" key={gstin}>
                        <div className="row-main">
                           <div className="row-title">{b.name}</div>
                           <div className="row-sub">
                              {gstin} · {plural(b.count, 'invoice')}
                           </div>
                        </div>
                        <div className="row-fig">
                           <Money value={Math.round(b.value)} />
                        </div>
                     </li>
                  ))}
               </ul>
            </section>
         </div>
      </>
   );
}
