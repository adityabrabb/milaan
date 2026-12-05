/**
 * Server start.
 *
 * Purpose: what the server does once when it starts: start the firm's
 * daily clock (Node runtime only).
 */
export async function register(): Promise<void> {
   if (process.env.NEXT_RUNTIME !== 'nodejs') return;
   const { startDailyRun } = await import('@/server/daily');
   startDailyRun();
}
