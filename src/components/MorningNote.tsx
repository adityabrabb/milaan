/**
 * Morning note.
 *
 * Purpose: the note Milaan sends the owner each morning, as a carbon
 * slip in English and Hindi: today's note once the daily run has sent
 * it, otherwise a preview of what tomorrow's will say.
 */
import { Note } from '@/components/Hand';
import { ownerNote } from '@/firm/ownerNote';
import type { RunRecord, Workspace } from '@/firm/types';
import { todayInIndia } from '@/domain/gst/period';
import { formatInstant } from '@/lib/labels';

export function MorningNote({
   ws,
   run,
   today,
}: {
   ws: Workspace;
   run: RunRecord;
   today: string;
}) {
   const sent = ws.ownerNotes?.find(
      (n) => todayInIndia(new Date(n.at)) === today && n.period === ws.period,
   );
   const note = sent ?? ownerNote(ws, run, new Date(), today);
   return (
      <section className="morning" aria-labelledby="morning-title">
         <header>
            <h2 id="morning-title">Your morning note</h2>
            <Note tone="blue">{sent ? 'sent today' : 'preview'}</Note>
            <span className="meta">
               {sent
                  ? `On WhatsApp, ${formatInstant(sent.at)} (simulated)`
                  : 'Milaan sends this on WhatsApp every morning at 7 (simulated)'}
            </span>
         </header>
         <div className="morning-copies">
            <figure className="message slip" lang="en">
               <figcaption>
                  <span>English</span>
               </figcaption>
               <p>{note.en}</p>
            </figure>
            <figure className="message slip" lang="hi">
               <figcaption>
                  <span>हिन्दी</span>
               </figcaption>
               <p>{note.hi}</p>
            </figure>
         </div>
      </section>
   );
}
