/**
 * The firm's day.
 *
 * Purpose: run every client's month once a day without anyone opening
 * the app, with the outside sources on, so new 2B filings, found
 * contacts, due-date notices and reminders that fall due turn into
 * fresh work waiting for the owner, who gets a short morning note.
 * The server starts this itself; an outside scheduler can also call
 * /api/run.
 */
import { todayInIndia } from '@/domain/gst/period';
import { deliverQueued } from '@/firm/delivery';
import { keepNote, ownerNote } from '@/firm/ownerNote';
import { runMonth } from '@/firm/pipeline';
import { configuredMailer } from '@/integrations/resend';
import { listClients } from '@/server/clients';
import { pipelineDeps } from '@/server/firm';
import {
   DEMO_CLIENT,
   loadWorkspace,
   pruneDemos,
   updateWorkspace,
} from '@/server/store';

// ----- Check every hour; run once a day from this hour (India time).
const CHECK_EVERY_MS = 60 * 60 * 1000;
const FIRST_CHECK_MS = 60 * 1000;
const RUN_FROM_HOUR_IST = 7;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;
const HOURS_PER_DAY = 24;
const TRIGGER = 'schedule';

export interface ClientRun {
   client: string;
   status: 'ok' | 'failed' | 'skipped';
   newActions: number;
   note: string;
}

let started = false;

/**
 * Purpose: whether a client's month already had its scheduled run on
 * this day (ISO, India).
 */
async function ranToday(client: string, today: string): Promise<boolean> {
   const ws = await loadWorkspace(client);
   return ws.runs.some(
      (r) =>
         r.trigger === TRIGGER && todayInIndia(new Date(r.startedAt)) === today,
   );
}

/**
 * Purpose: run every client's month now. With onlyOnce, a client that
 * already had today's scheduled run is skipped.
 */
export async function runEveryClient(onlyOnce: boolean): Promise<ClientRun[]> {
   const today = todayInIndia(new Date());
   await pruneDemos(new Date());
   // ----- Visitors' demo shops are left out: they are run when opened.
   const ids = [DEMO_CLIENT, ...(await listClients()).map((c) => c.id)];
   const results: ClientRun[] = [];
   for (const client of ids) {
      try {
         if (onlyOnce && (await ranToday(client, today))) {
            results.push({
               client,
               status: 'skipped',
               newActions: 0,
               note: '',
            });
            continue;
         }
         const run = await updateWorkspace(async (ws) => {
            const now = new Date();
            // ----- Anything approved but cut off before it was emailed.
            await deliverQueued(ws, configuredMailer(), now);
            const done = await runMonth(ws, pipelineDeps(), TRIGGER, true);
            if (done.summary) keepNote(ws, ownerNote(ws, done, now, today));
            return done;
         }, client);
         results.push({
            client,
            status: run.status,
            newActions: run.proposalIds.length,
            note: run.steps.find((s) => s.status === 'failed')?.note ?? '',
         });
      } catch (error) {
         const note = error instanceof Error ? error.message : 'failed';
         results.push({ client, status: 'failed', newActions: 0, note });
      }
   }
   return results;
}

/**
 * Purpose: the hour of the day in India.
 */
function hourInIndia(now: Date): number {
   return (
      Math.floor((now.getTime() + IST_OFFSET_MS) / MS_PER_HOUR) % HOURS_PER_DAY
   );
}

/**
 * Purpose: one tick of the clock: run the day's months if it is late
 * enough and they have not run yet.
 */
async function tick(): Promise<void> {
   await pruneDemos(new Date());
   if (hourInIndia(new Date()) < RUN_FROM_HOUR_IST) return;
   const results = await runEveryClient(true);
   const ran = results.filter((r) => r.status !== 'skipped');
   if (ran.length > 0) {
      console.info(
         `[milaan] daily run: ${ran.length} client(s), ` +
            `${ran.reduce((n, r) => n + r.newActions, 0)} new action(s)`,
      );
   }
}

/**
 * Purpose: start the daily clock, once per server. MILAAN_DAILY_RUN=off
 * turns it off (an outside scheduler then calls /api/run).
 */
export function startDailyRun(): void {
   if (started || process.env.MILAAN_DAILY_RUN === 'off') return;
   started = true;
   const safeTick = () => {
      tick().catch((error: unknown) => {
         console.error('[milaan] daily run failed', error);
      });
   };
   console.info('[milaan] daily clock started');
   setTimeout(safeTick, FIRST_CHECK_MS).unref();
   setInterval(safeTick, CHECK_EVERY_MS).unref();
}
