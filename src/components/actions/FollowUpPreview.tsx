/**
 * Follow-up preview.
 *
 * Purpose: exactly what the supplier will receive, in English and
 * Hindi, where it goes, and the bills it asks about.
 */
import type { FollowUpPayload } from '@/firm/types';
import { STAGE_LABEL } from '@/lib/labels';
import { Money } from '@/components/Money';

const CHANNEL_LABEL = {
   whatsapp: 'WhatsApp',
   email: 'Email',
   manual: 'No contact on file: copy and send yourself',
} as const;

export function FollowUpPreview({ followUp }: { followUp: FollowUpPayload }) {
   return (
      <div className="stack">
         <dl className="facts">
            <div>
               <dt>To</dt>
               <dd>
                  {followUp.supplierName}{' '}
                  <span className="mono muted">{followUp.supplierGstin}</span>
               </dd>
            </div>
            <div>
               <dt>Via</dt>
               <dd>
                  {CHANNEL_LABEL[followUp.channel]}
                  {followUp.to ? ` · ${followUp.to}` : ''}
               </dd>
            </div>
            <div>
               <dt>Step</dt>
               <dd>{STAGE_LABEL[followUp.stage]}</dd>
            </div>
            <div>
               <dt>Credit held up</dt>
               <dd>
                  <Money value={followUp.creditAtRisk} ink="red" />
               </dd>
            </div>
         </dl>
         <div className="messages">
            <figure className="message">
               <figcaption>English</figcaption>
               <p>{followUp.message.en}</p>
            </figure>
            <figure className="message" lang="hi">
               <figcaption>हिन्दी</figcaption>
               <p>{followUp.message.hi}</p>
            </figure>
         </div>
      </div>
   );
}
