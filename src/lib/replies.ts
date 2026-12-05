/**
 * Reply wording.
 *
 * Purpose: how the screens say what a supplier's reply means and what
 * Milaan does about it, in one plain line and one stamp.
 */
import type { ReplyIntent } from '@/domain/chase/replies';
import type { StampTone } from '@/components/Hand';
import { holdUntil } from '@/firm/replies';
import type { SupplierReply } from '@/firm/types';
import { formatDate } from '@/lib/labels';

export const INTENT_STAMP: Record<
   ReplyIntent,
   { text: string; tone: StampTone }
> = {
   will_file: { text: 'Will file', tone: 'blue' },
   filed: { text: 'Says filed', tone: 'blue' },
   disputes: { text: 'Disputed', tone: 'red' },
   unclear: { text: 'Unclear', tone: 'ink' },
};

/**
 * Purpose: the stamp on a reply, with the promised day when there is
 * one.
 */
export function replyStamp(reply: SupplierReply): string {
   const base = INTENT_STAMP[reply.intent].text;
   return reply.promisedBy ? `${base} · ${formatDate(reply.promisedBy)}` : base;
}

/**
 * Purpose: what Milaan does because of a reply, in one line.
 */
export function replyEffect(reply: SupplierReply): string {
   const until = holdUntil(reply);
   if (reply.intent === 'disputes') {
      return reply.overruled
         ? 'You chose to keep chasing. Reminders go on.'
         : 'Reminders stop until you decide: keep chasing, or correct ' +
              'your books on Your files.';
   }
   if (until === null || until === 'owner') {
      return 'Milaan could not tell what they mean. Reminders carry on.';
   }
   if (reply.intent === 'filed') {
      return (
         'Milaan checks GSTR-2B again and only reminds them if the bill ' +
         `is still missing on ${formatDate(until)}.`
      );
   }
   return `No reminder before ${formatDate(until)}.`;
}
