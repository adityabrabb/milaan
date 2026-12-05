/**
 * Suppliers.
 *
 * Purpose: who is holding up credit, how the firm will reach them and
 * how far each follow-up has gone, with every message already sent.
 */
import { Money, Pill } from '@/components/Money';
import { RepliesPanel } from '@/components/RepliesPanel';
import { TitleRow } from '@/components/TitleRow';
import { latestReply } from '@/firm/replies';
import type { SupplierReply } from '@/firm/types';
import { replyStamp } from '@/lib/replies';
import { STAGE_LABEL, formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const OUTBOX_SHOWN = 10;

export default async function SuppliersPage({
   searchParams,
}: {
   searchParams: Promise<{ gstin?: string; reply?: string; error?: string }>;
}) {
   const { gstin, reply, error } = await searchParams;
   const { ws, run } = await getFirm();
   const total = run.followUps.reduce((s, f) => s + f.creditAtRisk, 0);
   return (
      <>
         <TitleRow
            title="Suppliers"
            sub={`${plural(run.followUps.length, 'supplier')} hold up credit this month. Each is asked, reminded, then told the GST part of their payment is on hold.`}
         />
         <div className="grid top">
            <RepliesPanel ws={ws} gstin={gstin} freshId={reply} error={error} />
            <section className="panel span-12" aria-labelledby="chase-title">
               <header>
                  <h2 id="chase-title">To chase</h2>
                  <span className="meta">
                     <Money value={Math.round(total)} ink="red" /> held up
                  </span>
               </header>
               {run.followUps.length === 0 ? (
                  <p className="empty">Every supplier has filed.</p>
               ) : (
                  <div className="table-wrap">
                     <table>
                        <thead>
                           <tr>
                              <th>Supplier</th>
                              <th>Bills</th>
                              <th>Reach by</th>
                              <th>GSTIN check</th>
                              <th>Step</th>
                              <th className="n">Credit held up</th>
                           </tr>
                        </thead>
                        <tbody>
                           {run.followUps.map((f) => {
                              const profile = ws.suppliers[f.supplierGstin];
                              return (
                                 <tr key={f.supplierGstin}>
                                    <td>
                                       {f.supplierName}
                                       <span className="sub mono">
                                          {f.supplierGstin}
                                       </span>
                                    </td>
                                    <td>
                                       {f.bills
                                          .map((b) => b.invoiceNo)
                                          .join(', ')}
                                    </td>
                                    <td>
                                       {profile?.phone ?? profile?.email ?? (
                                          <span className="dash">
                                             No contact yet
                                          </span>
                                       )}
                                       {profile?.contactSource ? (
                                          <span className="sub">
                                             from {profile.contactSource}
                                          </span>
                                       ) : null}
                                    </td>
                                    <td>
                                       {profile?.gstinValid === false ? (
                                          <Pill tone="neg">Fails checksum</Pill>
                                       ) : (
                                          <Pill tone="pos">Valid</Pill>
                                       )}
                                       <span className="sub">
                                          {profile?.entityType ?? ''}
                                       </span>
                                    </td>
                                    <td className="nowrap">
                                       {STAGE_LABEL[f.stage]}
                                       <ReplyLine
                                          reply={latestReply(
                                             ws,
                                             f.supplierGstin,
                                          )}
                                       />
                                    </td>
                                    <td className="n">
                                       <Money
                                          value={f.creditAtRisk}
                                          ink="red"
                                       />
                                    </td>
                                 </tr>
                              );
                           })}
                        </tbody>
                     </table>
                  </div>
               )}
            </section>
            <section className="panel span-12" aria-labelledby="sent-title">
               <header>
                  <h2 id="sent-title">Sent</h2>
                  <span className="meta">
                     Delivery is simulated in this demo
                  </span>
               </header>
               {ws.outbox.length === 0 ? (
                  <p className="empty">
                     No messages yet. Approve a follow-up in Actions to send
                     one.
                  </p>
               ) : (
                  <ul className="rows">
                     {ws.outbox.slice(0, OUTBOX_SHOWN).map((m) => (
                        <li className="row" key={m.id}>
                           <div className="row-main">
                              <div className="row-title">
                                 {ws.suppliers[m.supplierGstin]?.name ??
                                    m.supplierGstin}
                              </div>
                              <div className="row-sub">
                                 {m.channel} ·{' '}
                                 {m.to ?? 'copied for manual send'}
                              </div>
                           </div>
                           <span className="stamp">
                              {formatInstant(m.sentAt)}
                           </span>
                        </li>
                     ))}
                  </ul>
               )}
            </section>
         </div>
      </>
   );
}

/**
 * Purpose: the supplier's latest reply, under the follow-up step.
 */
function ReplyLine({ reply }: { reply: SupplierReply | null }) {
   if (!reply) return null;
   return <span className="sub">Replied: {replyStamp(reply)}</span>;
}
