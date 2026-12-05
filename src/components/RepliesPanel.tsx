/**
 * Replies.
 *
 * Purpose: where a supplier's answer comes in. The owner pastes what
 * the supplier wrote (or, in the demo, taps a sample); Milaan reads
 * it and says what it will do. Each reply is kept as a slip with its
 * stamp, so the owner sees why a reminder is waiting or has stopped.
 */
import Link from 'next/link';
import { Note, Stamp } from '@/components/Hand';
import type { SupplierReply, Workspace } from '@/firm/types';
import { formatInstant } from '@/lib/labels';
import { INTENT_STAMP, replyEffect, replyStamp } from '@/lib/replies';
import { keepChasing, logReply } from '@/server/replies';

const REPLIES_SHOWN = 8;
const MAX_REPLY = 1000;

const SAMPLES = [
   ['promise', 'Will file by a date'],
   ['filed', 'Says it is filed'],
   ['dispute', 'Not our bill'],
] as const;

/**
 * Purpose: the suppliers Milaan has messaged, once each, newest first.
 */
function messaged(ws: Workspace): { gstin: string; name: string }[] {
   const seen = new Set<string>();
   const list: { gstin: string; name: string }[] = [];
   for (const m of ws.outbox) {
      if (seen.has(m.supplierGstin)) continue;
      seen.add(m.supplierGstin);
      list.push({
         gstin: m.supplierGstin,
         name: ws.suppliers[m.supplierGstin]?.name ?? m.supplierGstin,
      });
   }
   return list;
}

/**
 * Purpose: one reply, as a slip with its stamp and what it changes.
 */
function ReplySlip({
   reply,
   name,
   fresh,
}: {
   reply: SupplierReply;
   name: string;
   fresh: boolean;
}) {
   const open = reply.intent === 'disputes' && !reply.overruled;
   return (
      <li className={`reply${fresh ? ' fresh' : ''}`}>
         <div className="reply-head">
            <div>
               <div className="row-title">{name}</div>
               <div className="row-sub">
                  {formatInstant(reply.receivedAt)} · read by{' '}
                  {reply.readBy === 'gemini' ? 'Gemini' : 'the rules'}
                  {reply.invoices.length
                     ? ` · about ${reply.invoices.join(', ')}`
                     : ''}
               </div>
            </div>
            <Stamp tone={INTENT_STAMP[reply.intent].tone}>
               {replyStamp(reply)}
            </Stamp>
         </div>
         <blockquote className="reply-text">{reply.text}</blockquote>
         {reply.note ? <p className="reply-note">{reply.note}</p> : null}
         <p className="reply-effect">
            {open ? <Note>needs you</Note> : null} {replyEffect(reply)}
         </p>
         {open ? (
            <form action={keepChasing} className="reply-actions">
               <input type="hidden" name="id" value={reply.id} />
               <button className="btn" type="submit">
                  Keep chasing
               </button>
               <Link href="/upload">Correct my books</Link>
            </form>
         ) : null}
      </li>
   );
}

export function RepliesPanel({
   ws,
   gstin,
   freshId,
   error,
}: {
   ws: Workspace;
   gstin?: string;
   freshId?: string;
   error?: string;
}) {
   const suppliers = messaged(ws);
   const replies = (ws.replies ?? []).filter((r) => r.period === ws.period);
   return (
      <section
         className="panel span-12 replies"
         id="replies"
         aria-labelledby="replies-title"
      >
         <header>
            <h2 id="replies-title">Replies</h2>
            <span className="meta">
               Read by Gemini, checked before anything changes
            </span>
         </header>
         {error ? (
            <p className="notice neg-notice" role="alert">
               {error}
            </p>
         ) : null}
         {suppliers.length === 0 ? (
            <p className="empty">
               Replies come in once a message is sent.{' '}
               <Link href="/actions?step=suppliers">
                  Approve a supplier message
               </Link>
            </p>
         ) : (
            <form action={logReply} className="reply-form">
               <label>
                  Supplier
                  <select name="gstin" defaultValue={gstin}>
                     {suppliers.map((s) => (
                        <option key={s.gstin} value={s.gstin}>
                           {s.name}
                        </option>
                     ))}
                  </select>
               </label>
               <label className="reply-paste">
                  What they wrote back (WhatsApp, email, a call note)
                  <textarea
                     name="text"
                     rows={3}
                     maxLength={MAX_REPLY}
                     placeholder="Ji sir, 15 tareekh tak GSTR-1 mein daal denge"
                  />
               </label>
               <div className="reply-buttons">
                  <button className="btn primary" type="submit">
                     Read the reply
                  </button>
                  <span className="muted">or try one:</span>
                  {SAMPLES.map(([value, label]) => (
                     <button
                        className="btn"
                        type="submit"
                        name="sample"
                        value={value}
                        key={value}
                     >
                        {label}
                     </button>
                  ))}
               </div>
            </form>
         )}
         {replies.length > 0 ? (
            <ul className="reply-list">
               {replies.slice(0, REPLIES_SHOWN).map((r) => (
                  <ReplySlip
                     key={r.id}
                     reply={r}
                     name={
                        ws.suppliers[r.supplierGstin]?.name ?? r.supplierGstin
                     }
                     fresh={r.id === freshId}
                  />
               ))}
            </ul>
         ) : null}
      </section>
   );
}
