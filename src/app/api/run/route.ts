/**
 * Scheduled run.
 *
 * Purpose: the firm's daily heartbeat. A scheduler (Render cron, GitHub
 * Actions) POSTs here with the shared secret; the month is re-run with
 * the outside sources on, so new 2B filings, found contacts and due-date
 * notices turn into fresh proposals without anyone opening the app.
 */
import { timingSafeEqual } from 'node:crypto';
import { runMonth } from '@/firm/pipeline';
import { pipelineDeps } from '@/server/firm';
import { updateWorkspace } from '@/server/store';

/**
 * Purpose: constant-time comparison of the presented secret.
 */
function authorised(request: Request): boolean {
   const secret = process.env.CRON_SECRET;
   const given = request.headers.get('x-cron-secret') ?? '';
   if (!secret || given.length !== secret.length) return false;
   return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function POST(request: Request): Promise<Response> {
   if (!authorised(request)) {
      return Response.json({ error: 'unauthorised' }, { status: 401 });
   }
   const run = await updateWorkspace((ws) =>
      runMonth(ws, pipelineDeps(), 'schedule', true),
   );
   return Response.json({
      run: run.id,
      status: run.status,
      steps: run.steps.map((s) => ({ name: s.name, status: s.status })),
      newActions: run.proposalIds.length,
   });
}
