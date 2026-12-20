/**
 * Delivering follow-ups.
 *
 * Purpose: get an approved message to the supplier. A live client's
 * message goes out by email when the server has a mail key and the
 * supplier an address; otherwise the owner sends it from their own
 * WhatsApp or mail with one tap and says so. A supplier moves up the
 * ladder only once a message has really gone. Demo and sample clients,
 * and generated suppliers, are always simulated: nothing leaves.
 */
import { periodLabel } from '@/domain/gst/period';
import { audit } from '@/firm/audit';
import { shortHash } from '@/firm/hash';
import type { Actor } from '@/firm/queue';
import type {
   FollowUpPayload,
   OutboxMessage,
   Proposal,
   Workspace,
} from '@/firm/types';

// ----- One email to send. The key makes a repeated send harmless.
export interface Mail {
   to: string;
   subject: string;
   text: string;
   key: string;
}

// ----- Sends one email and returns the provider's id for it.
export type Mailer = (mail: Mail) => Promise<string>;

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
// ----- Domains reserved for examples and tests never deliver.
const RESERVED = /\.(test|example|invalid|localhost)$/i;
const INDIA_CODE = '91';
const MOBILE_DIGITS = 10;

/**
 * Purpose: whether this client works on its own real files, so sending
 * and filing are for real.
 */
export function isLive(ws: Workspace): boolean {
   return ws.mode === 'live';
}

/**
 * Purpose: put an approved follow-up in the outbox, and say what
 * happens to it next.
 */
export function queueMessage(
   ws: Workspace,
   proposal: Proposal,
   followUp: FollowUpPayload,
   now: Date,
): string {
   const gstin = followUp.supplierGstin;
   const made = ws.syntheticGstins?.includes(gstin) ?? false;
   const simulated = !isLive(ws) || made;
   const byEmail =
      followUp.channel === 'email' &&
      EMAIL.test(followUp.to ?? '') &&
      !RESERVED.test(followUp.to ?? '');
   const message: OutboxMessage = {
      id: `M-${shortHash([proposal.key, now.toISOString()])}`,
      proposalId: proposal.id,
      supplierGstin: gstin,
      channel: followUp.channel,
      to: followUp.to,
      body: `${followUp.message.en}\n\n${followUp.message.hi}`,
      sentAt: now.toISOString(),
      delivery: simulated ? 'simulated' : byEmail ? 'queued' : 'owner',
      period: ws.period,
   };
   // ----- A newer message replaces one the owner never sent.
   ws.outbox = ws.outbox.filter(
      (m) => m.supplierGstin !== gstin || !isWaiting(m),
   );
   ws.outbox.unshift(message);
   if (simulated) {
      countAsked(ws, message);
      const where = followUp.to ? ` to ${followUp.to}` : ' (copy and send)';
      return `Message ready${where} via ${followUp.channel} (simulated).`;
   }
   return byEmail
      ? `Approved. Emailing ${followUp.to}.`
      : 'Approved. Send it from the Suppliers page.';
}

/**
 * Purpose: a message approved but not gone yet.
 */
export function isWaiting(message: OutboxMessage): boolean {
   return message.delivery === 'queued' || message.delivery === 'owner';
}

/**
 * Purpose: the messages the owner still has to send themselves.
 */
export function toSendByOwner(ws: Workspace): OutboxMessage[] {
   return ws.outbox.filter((m) => m.delivery === 'owner');
}

/**
 * Purpose: move the supplier one rung up the ladder, for this month's
 * messages only.
 */
function countAsked(ws: Workspace, message: OutboxMessage): void {
   if (message.period && message.period !== ws.period) return;
   const gstin = message.supplierGstin;
   ws.timesAsked[gstin] = (ws.timesAsked[gstin] ?? 0) + 1;
}

/**
 * Purpose: note on the message's action what became of it.
 */
function tell(ws: Workspace, message: OutboxMessage, result: string): void {
   const proposal = ws.proposals.find((p) => p.id === message.proposalId);
   if (proposal) proposal.result = result;
}

/**
 * Purpose: email every queued message. One that cannot be sent goes to
 * the owner to send, with the reason; none is lost or sent twice.
 */
export async function deliverQueued(
   ws: Workspace,
   mailer: Mailer | null,
   now: Date,
): Promise<{ sent: number; toOwner: number }> {
   let sent = 0;
   let toOwner = 0;
   for (const message of ws.outbox) {
      if (message.delivery !== 'queued' || !message.to) continue;
      try {
         if (!mailer) throw new Error('No mail service is set up');
         const id = await mailer({
            to: message.to,
            subject:
               `GST credit on our bills, ${periodLabel(message.period ?? ws.period)}` +
               ` (${ws.business.legalName})`,
            text: message.body,
            key: message.id,
         });
         message.delivery = 'emailed';
         message.providerId = id;
         message.sentAt = now.toISOString();
         countAsked(ws, message);
         tell(ws, message, `Emailed to ${message.to}.`);
         sent += 1;
      } catch (error) {
         const why = error instanceof Error ? error.message : 'send failed';
         message.delivery = 'owner';
         message.problem = why;
         tell(ws, message, `Not emailed (${why}). Send it yourself.`);
         toOwner += 1;
      }
      audit(
         ws,
         {
            actor: 'executor',
            action: message.delivery === 'emailed' ? 'email' : 'email-failed',
            target: message.id,
            detail: message.problem ?? message.to,
         },
         now,
      );
   }
   return { sent, toOwner };
}

/**
 * Purpose: the owner says they sent a message themselves.
 */
export function markSent(
   ws: Workspace,
   messageId: string,
   actor: Actor,
   now: Date,
): OutboxMessage {
   if (actor.kind !== 'human') {
      throw new Error('Only a person can say a message was sent.');
   }
   const message = ws.outbox.find((m) => m.id === messageId);
   if (message?.delivery !== 'owner') {
      throw new Error('That message is not waiting to be sent.');
   }
   message.delivery = 'owner-sent';
   message.sentAt = now.toISOString();
   countAsked(ws, message);
   tell(ws, message, 'Sent by you.');
   audit(
      ws,
      { actor: actor.name, action: 'sent', target: message.id, detail: '' },
      now,
   );
   return message;
}

/**
 * Purpose: an Indian phone number for a WhatsApp link, or null when it
 * is not a 10-digit number.
 */
function whatsappNumber(phone: string): string | null {
   const digits = phone.replace(/\D/g, '').replace(/^0+/, '');
   if (digits.length === MOBILE_DIGITS) return `${INDIA_CODE}${digits}`;
   const full = INDIA_CODE.length + MOBILE_DIGITS;
   return digits.length === full && digits.startsWith(INDIA_CODE)
      ? digits
      : null;
}

/**
 * Purpose: a link that opens the owner's own WhatsApp or mail with the
 * message filled in. With no contact, WhatsApp lets them pick one.
 */
export function ownerLink(message: OutboxMessage): string {
   const text = encodeURIComponent(message.body);
   const to = message.to ?? '';
   if (EMAIL.test(to)) {
      const subject = encodeURIComponent('GST credit on our bills');
      return `mailto:${to}?subject=${subject}&body=${text}`;
   }
   const number = whatsappNumber(to);
   return `https://wa.me/${number ?? ''}?text=${text}`;
}
