/**
 * Resend email.
 *
 * Purpose: send one follow-up email through Resend's API. The message
 * id goes along as the idempotency key, so a retry after a lost answer
 * never sends the supplier the same email twice.
 */
import type { Mailer } from '@/firm/delivery';
import { runStep } from '@/firm/steps';
import { pick, postJson, text, type FetchFn } from '@/integrations/http';

const ENDPOINT = 'https://api.resend.com/emails';
const SEND_TIMEOUT_MS = 10_000;
const SEND_RETRIES = 2;

/**
 * Purpose: a mailer for this key and sender address.
 */
export function resendMailer(
   apiKey: string,
   from: string,
   fetchFn?: FetchFn,
): Mailer {
   return async (mail) => {
      const result = await runStep(
         'send email',
         async () => {
            const reply = await postJson(
               ENDPOINT,
               { from, to: [mail.to], subject: mail.subject, text: mail.text },
               {
                  Authorization: `Bearer ${apiKey}`,
                  'Idempotency-Key': mail.key,
               },
               { fetchFn, timeoutMs: SEND_TIMEOUT_MS },
            );
            const id = text(pick(reply, ['id']));
            if (!id) throw new Error('Resend gave no id for the email');
            return id;
         },
         { retries: SEND_RETRIES },
      );
      if (!result.value) throw new Error(result.log.note);
      return result.value;
   };
}

/**
 * Purpose: the configured mailer, or null without a key and sender.
 */
export function configuredMailer(): Mailer | null {
   const key = process.env.RESEND_API_KEY;
   const from = process.env.MILAAN_FROM_EMAIL;
   return key && from ? resendMailer(key, from) : null;
}
