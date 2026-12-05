/**
 * Scheduled run.
 *
 * Purpose: run every client's month on demand. The server already runs
 * them each morning on its own (see server/daily.ts); an outside
 * scheduler (Render cron, GitHub Actions) can also POST here with the
 * shared secret, for hosts that put the server to sleep.
 */
import { timingSafeEqual } from 'node:crypto';
import { runEveryClient } from '@/server/daily';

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
   return Response.json({ clients: await runEveryClient(false) });
}
