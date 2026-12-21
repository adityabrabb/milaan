/**
 * Suppliers.
 *
 * Purpose: who is holding up credit, how the firm will reach them and
 * how far each follow-up has gone, the approved messages the owner still
 * has to send, and every message already sent.
 */
import { Money, Pill } from '@/components/Money';
import { RepliesPanel } from '@/components/RepliesPanel';
import { TitleRow } from '@/components/TitleRow';
import { latestReply } from '@/firm/replies';
import { isLive, ownerLink, toSendByOwner } from '@/firm/delivery';
import type { OutboxMessage, SupplierReply, Workspace } from '@/firm/types';
import { confirmSent } from '@/server/handover';
import { replyStamp } from '@/lib/replies';
import { STAGE_LABEL, formatInstant, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const OUTBOX_SHOWN = 10;

const DELIVERY_LABEL: Record<OutboxMessage['delivery'], string> = {
   simulated: 'Simulated',
   queued: 'Waiting to go',
   emailed: 'Emailed',
   owner: 'For you to send',
   'owner-sent': 'Sent by you',
};

export default async function SuppliersPage({
   searchParams,
}: {
   searchParams: Promise<{ gstin?: string; reply?: string; error?: string }>;
}) {
   const { gstin, reply, error } = await searchParams;
   const { ws, run } = await getFirm();
   const toSend = toSendByOwner(ws);
   const gone = ws.outbox.filter((m) => m.delivery !== 'owner');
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
            {toSend.length > 0 ? <ToSend ws={ws} messages={toSend} /> : null}
            <section
               className="panel span-12"
               id="sent"
               aria-labelledby="sent-title"
            >
               <header>
                  <h2 id="sent-title">
                     Sent{gone.length > 0 ? ` (${gone.length})` : ''}
                  </h2>
                  {isLive(ws) ? null : (
                     <span className="meta">
                        Simulated: nothing leaves this demo
                     </span>
                  )}
               </header>
               {gone.length === 0 ? (
                  <p className="empty">
                     No messages yet. Approve a follow-up in Actions to send
                     one.
                  </p>
               ) : (
                  <ul className="rows">
                     {gone.slice(0, OUTBOX_SHOWN).map((m) => (
                        <li className="row" key={m.id}>
                           <div className="row-main">
                              <div className="row-title">
                                 {ws.suppliers[m.supplierGstin]?.name ??
                                    m.supplierGstin}
                              </div>
                              <div className="row-sub">
                                 {DELIVERY_LABEL[m.delivery]} · {m.channel} ·{' '}
                                 {m.to ?? 'no contact on file'}
                              </div>
                           </div>
                           <span className="stamp">
                              {formatInstant(m.sentAt)}
                           </span>
                        </li>
                     ))}
                  </ul>
               )}
               {gone.length > OUTBOX_SHOWN ? (
                  <p className="table-foot">
                     Latest {OUTBOX_SHOWN} of {gone.length}.
                  </p>
               ) : null}
            </section>
         </div>
      </>
   );
}

/**
 * Purpose: the approved messages the owner sends from their own phone
 * or mail, one tap each, and the button that says it has gone.
 */
function ToSend({
   ws,
   messages,
}: {
   ws: Workspace;
   messages: OutboxMessage[];
}) {
   return (
      <section className="panel span-12" aria-labelledby="tosend-title">
         <header>
            <h2 id="tosend-title">For you to send</h2>
            <span className="meta">
               Opens your own WhatsApp or mail, filled in
            </span>
         </header>
         <ul className="rows">
            {messages.map((m) => (
               <li className="row" key={m.id}>
                  <div className="row-main">
                     <div className="row-title">
                        {ws.suppliers[m.supplierGstin]?.name ?? m.supplierGstin}
                     </div>
                     <div className="row-sub">
                        {m.to ?? 'No contact on file: pick them in WhatsApp'}
                        {m.problem ? ` · Not emailed: ${m.problem}` : ''}
                     </div>
                  </div>
                  <a
                     className="btn"
                     href={ownerLink(m)}
                     target="_blank"
                     rel="noreferrer"
                  >
                     Open message
                  </a>
                  <form action={confirmSent}>
                     <input type="hidden" name="id" value={m.id} />
                     <button className="btn primary" type="submit">
                        I sent it
                     </button>
                  </form>
               </li>
            ))}
         </ul>
      </section>
   );
}

/**
 * Purpose: the supplier's latest reply, under the follow-up step.
 */
function ReplyLine({ reply }: { reply: SupplierReply | null }) {
   if (!reply) return null;
   return <span className="sub">Replied: {replyStamp(reply)}</span>;
}
