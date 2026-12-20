/**
 * MCP tool bodies.
 *
 * Purpose: what an outside agent (Claude, Cursor, an accountant's own
 * bot) may see and do. It can read the month and ask the firm to check
 * again; it can never approve, send or file. Those stay with the
 * owner in the app, which is the point of the approval queue.
 */
import { isFiled } from '@/firm/filing';
import { groupOf, GROUPS, KIND_LABEL } from '@/lib/labels';
import type { RunRecord, Workspace } from '@/firm/types';

// ----- Rows returned per list call unless the caller asks for fewer.
export const DEFAULT_LIMIT = 25;
export const MAX_LIMIT = 200;

/**
 * Purpose: the month at a glance.
 */
export function monthSummary(ws: Workspace, run: RunRecord) {
   const s = run.summary;
   const pending = ws.proposals.filter((p) => p.status === 'pending');
   return {
      business: ws.business.legalName,
      gstin: ws.business.gstin,
      period: ws.period,
      lastRun: { id: run.id, at: run.finishedAt, status: run.status },
      creditInBooks: s?.creditInBooks ?? 0,
      creditClaimableNow: s?.creditClaimable ?? 0,
      creditAtRisk: s?.creditAtRisk ?? 0,
      creditMovingToNextMonth: s?.creditDeferred ?? 0,
      overClaimIfFiledFromBooks: s?.overClaimIfFromBooks ?? 0,
      suppliersToChase: s?.suppliersToChase ?? 0,
      billCounts: s?.counts ?? {},
      gstr3b: run.draft
         ? {
              dueDate: run.draft.dueDate,
              daysLeft: run.draft.daysLeft,
              cashToPay: run.draft.cashTotal,
              canFile: run.draft.canFile,
           }
         : null,
      actionsWaitingForOwner: pending.length,
      filed: ws.filings.some((f) => f.period === ws.period && isFiled(f)),
   };
}

/**
 * Purpose: bills of one group (or all), largest credit at risk first.
 */
export function listBills(
   run: RunRecord,
   group: string | undefined,
   limit: number,
) {
   const rows = run.findings
      .filter((f) => !group || groupOf(f.kind) === group)
      .sort((a, b) => b.creditAtRisk - a.creditAtRisk);
   return {
      groups: GROUPS.map((g) => g.id),
      total: rows.length,
      bills: rows.slice(0, limit).map((f) => ({
         supplier: f.supplierName,
         gstin: f.supplierGstin,
         invoiceNo: f.invoiceNo,
         date: f.date,
         status: KIND_LABEL[f.kind],
         group: groupOf(f.kind),
         creditInBooks: f.creditInBooks,
         creditIn2B: f.creditInPortal,
         claimableNow: f.creditClaimable,
         atRisk: f.creditAtRisk,
         why: f.reasons,
      })),
   };
}

/**
 * Purpose: the approval queue as the owner sees it, read-only.
 */
export function listActions(ws: Workspace, status: string | undefined) {
   return ws.proposals
      .filter((p) => !status || p.status === status)
      .map((p) => ({
         id: p.id,
         kind: p.kind,
         title: p.title,
         detail: p.detail,
         creditImpact: p.creditImpact,
         status: p.status,
         proposedBy: p.proposedBy,
         decidedBy: p.decidedBy,
         result: p.result,
      }));
}

/**
 * Purpose: the GSTR-3B draft and its pre-filing checks.
 */
export function returnDraft(run: RunRecord) {
   return run.draft ?? { error: 'No draft: the last run failed.' };
}
