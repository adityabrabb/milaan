/**
 * File it on the portal.
 *
 * Purpose: shown once a live client's return is approved: what to do on
 * the GST portal, the file to upload there, and where to enter the
 * reference it gives back. Milaan cannot file by itself, so it never
 * says it did.
 */
import { Money } from '@/components/Money';
import { periodLabel } from '@/domain/gst/period';
import { referenceName } from '@/firm/filing';
import type { Filing } from '@/firm/types';
import { enterReference, takeBackReturn } from '@/server/handover';

export function FilePanel({
   filing,
   current,
   changed,
}: {
   filing: Filing;
   current: boolean; // the month being worked on, not an earlier one
   changed: boolean; // the draft has moved on since the owner's yes
}) {
   const challan = filing.form === 'PMT06';
   const name = referenceName(filing);
   return (
      <section className="panel stack" aria-labelledby="file-title">
         <header>
            <h2 id="file-title">
               {challan ? 'Pay' : 'File'} {periodLabel(filing.period)} on the
               GST portal
            </h2>
            <span className="meta">
               Approved: <Money value={filing.cashTotal} /> in cash
            </span>
         </header>
         {changed ? (
            <p className="notice warn" role="status">
               The figures have changed since you approved. Take the approval
               back and look at the new draft before you file.
            </p>
         ) : null}
         {challan ? (
            <ol className="plain-steps">
               <li>
                  On gst.gov.in, open Services › Payments › Create Challan and
                  choose the monthly payment for quarterly filers.
               </li>
               <li>Enter the cash for each tax head and pay.</li>
               <li>Copy the CIN from the receipt here.</li>
            </ol>
         ) : (
            <ol className="plain-steps">
               <li>
                  <a
                     href={`/return/gstr3b.json?period=${filing.period}`}
                     download
                  >
                     Download the return
                  </a>{' '}
                  and upload it on gst.gov.in under Returns › GSTR-3B › Prepare
                  offline.
               </li>
               <li>
                  Check the portal shows the same figures, pay, and file with
                  your OTP or signature.
               </li>
               <li>Copy the ARN from the confirmation here.</li>
            </ol>
         )}
         <form action={enterReference} className="photo-form">
            <input type="hidden" name="period" value={filing.period} />
            <div className="field">
               <label htmlFor="reference">{name} from the portal</label>
               <input
                  className="input mono"
                  id="reference"
                  name="reference"
                  required
                  maxLength={30}
                  autoComplete="off"
               />
            </div>
            <div>
               <button className="btn primary" type="submit">
                  {challan ? 'Mark as paid' : 'Mark as filed'}
               </button>
            </div>
         </form>
         <form action={takeBackReturn} className="undo-form">
            <input type="hidden" name="period" value={filing.period} />
            <button className="btn" type="submit">
               Take back my approval
            </button>
            <span className="muted">
               Only if you have not filed it.
               {current ? ' The return is drafted again.' : ''}
            </span>
         </form>
      </section>
   );
}
