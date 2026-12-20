/**
 * Firm service.
 *
 * Purpose: the one place pages and actions reach the firm. Reading the
 * firm makes sure the latest run matches today's inputs (running the
 * pipeline when they changed), so every page shows current work.
 */
import { todayInIndia } from '@/domain/gst/period';
import { runId, runMonth, type PipelineDeps } from '@/firm/pipeline';
import type { RunRecord, Workspace } from '@/firm/types';
import { configuredMailer } from '@/integrations/resend';
import { dueDateWatcher, supplierIntel } from '@/server/intel';
import { DEMO_CLIENT, updateWorkspace } from '@/server/store';

export interface FirmView {
   ws: Workspace;
   run: RunRecord;
   today: string;
}

/**
 * Purpose: pipeline dependencies for this server.
 */
export function pipelineDeps(): PipelineDeps {
   return {
      now: () => new Date(),
      intel: supplierIntel(),
      watchDueDate: dueDateWatcher(),
      canEmail: configuredMailer() !== null,
   };
}

/**
 * Purpose: dependencies for a run started by opening a page: no slow
 * outside calls, so the page never waits on the web. Outside lookups
 * run on "Check again" and on the daily scheduled run.
 */
function quickDeps(): PipelineDeps {
   return { ...pipelineDeps(), intel: null, watchDueDate: null };
}

/**
 * Purpose: the workspace and its current run, running the month first
 * if the inputs or the date changed since the last run.
 */
export function readFirm(client: string = DEMO_CLIENT): Promise<FirmView> {
   return updateWorkspace(async (ws) => {
      const today = todayInIndia(new Date());
      const latest = ws.runs[0];
      const run =
         latest && latest.id === runId(ws, today)
            ? latest
            : await runMonth(ws, quickDeps(), 'auto');
      return { ws, run, today };
   }, client);
}
