/**
 * Monthly pipeline.
 *
 * Purpose: do the month's GST job end to end, as logged steps: check
 * the inputs, reconcile, verify suppliers, plan follow-ups, draft the
 * return, and queue proposals for approval. A run's id is a hash of
 * everything it reads, so running again on unchanged inputs returns
 * the earlier run instead of redoing (and re-proposing) the work.
 */
import { planFollowUps, type FollowUp } from '@/domain/chase/followups';
import { followUpMessage } from '@/domain/chase/messages';
import { cleanGstin } from '@/domain/gst/gstin';
import {
   addDays,
   gstr1DueDate,
   gstr3bDueDate,
   periodLabel,
   todayInIndia,
} from '@/domain/gst/period';
import type { DueDateNotice } from '@/integrations/olostep';
import { reconcile } from '@/domain/recon/reconcile';
import { summarise } from '@/domain/recon/summary';
import type { Finding } from '@/domain/recon/types';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { rule37 } from '@/domain/returns/rule37';
import { applyScheme } from '@/domain/returns/scheme';
import type { PaidMonth } from '@/domain/returns/quarter';
import { quarterOf } from '@/domain/gst/qrmp';
import { audit } from '@/firm/audit';
import { planCorrections } from '@/firm/corrections';
import { isLive } from '@/firm/delivery';
import { shortHash } from '@/firm/hash';
import { buildProposals } from '@/firm/proposals';
import { filingFor, isFiled } from '@/firm/filing';
import { enqueue } from '@/firm/queue';
import { replyHolds } from '@/firm/replies';
import { runStep, type StepResult } from '@/firm/steps';
import { booksAsBrought } from '@/firm/undo';
import {
   enrichedProfile,
   localProfile,
   type SupplierIntel,
} from '@/firm/suppliers';
import type {
   PlannedFollowUp,
   RunRecord,
   StepLog,
   SupplierProfile,
   Workspace,
} from '@/firm/types';

export interface PipelineDeps {
   now: () => Date;
   intel: SupplierIntel | null;
   watchDueDate?: DueDateWatcher | null;
   canEmail?: boolean; // the server can send email itself
   sleep?: (ms: number) => Promise<void>;
}

export type DueDateWatcher = (
   periodName: string,
   normalDue: string,
) => Promise<DueDateNotice>;

const RUNS_KEPT = 10;
const INTEL_RETRIES = 2;
const INTEL_FRESH_DAYS = 30;
// ----- Outside lookups per run, largest exposure first: bounds the
// run's time and the credits it spends.
export const MAX_LOOKUPS_PER_RUN = 5;
const MS_PER_DAY = 86_400_000;
// ----- Days a supplier gets between one message and the next rung of
// ----- the ladder, so a reminder never follows the ask the same day.
export const REMIND_GAP_DAYS = 3;
// ----- When the supplier's GSTR-1 date has passed, ask for this soon.
const LATE_FILE_BY_DAYS = 3;

/**
 * Purpose: this quarter's earlier months, as paid by PMT-06.
 */
function paidThisQuarter(ws: Workspace): PaidMonth[] {
   const months = quarterOf(ws.period).filter((p) => p < ws.period);
   return ws.filings
      .filter(
         (f) => f.form === 'PMT06' && isFiled(f) && months.includes(f.period),
      )
      .map((f) => ({
         period: f.period,
         cash: f.cashTotal,
         figures: f.figures ?? null,
      }));
}

/**
 * Purpose: run the month (or return the identical earlier run).
 */
export async function runMonth(
   ws: Workspace,
   deps: PipelineDeps,
   trigger: string,
   force = false,
): Promise<RunRecord> {
   const now = deps.now();
   const today = todayInIndia(now);
   const id = runId(ws, today);
   const previous = ws.runs.find((r) => r.id === id && r.status === 'ok');
   if (previous && !force) return previous;

   const steps: StepLog[] = [];
   const log = <T>(result: StepResult<T>): T | null => {
      steps.push(result.log);
      return result.value;
   };
   const { register, portal, nextPortal, outward } = ws.inputs;

   const checked = log(await runStep('Check inputs', () => checkInputs(ws)));
   if (!checked) return record(ws, id, trigger, now, steps, null);
   const findings = log(
      await runStep('Reconcile purchase register with GSTR-2B', () =>
         reconcile({ register, portal, nextPortal }, today),
      ),
   );
   if (!findings) return record(ws, id, trigger, now, steps, null);
   const summary = log(
      await runStep('Summarise credit', () =>
         summarise(findings, register, portal, booksAsBrought(ws)),
      ),
   );
   const chase = planFollowUps(findings, ws.timesAsked);
   log(
      await runStep('Verify suppliers', () =>
         verifySuppliers(ws, chase, deps, now),
      ),
   );
   const followUps =
      log(
         await runStep('Plan supplier follow-ups', () =>
            withMessages(ws, chase, today),
         ),
      ) ?? [];
   if (deps.watchDueDate) {
      const watch = deps.watchDueDate;
      log(
         await runStep(
            'Check due-date notices',
            () => watchNotices(ws, watch, now),
            { retries: INTEL_RETRIES, sleep: deps.sleep },
         ),
      );
   }
   const notice = ws.dueNotice;
   const extendedDue =
      notice?.period === ws.period && notice.extended ? notice.dueDate : null;
   const draft = log(
      await runStep('Draft GSTR-3B', () =>
         applyScheme(
            draftGstr3b(
               ws.period,
               findings,
               portal,
               outward,
               today,
               extendedDue,
               rule37(
                  ws.inputs.payables ?? null,
                  ws.reversals ?? [],
                  ws.period,
               ),
            ),
            ws.business.filing ?? 'monthly',
            ws.business.stateCode,
            paidThisQuarter(ws),
            today,
         ),
      ),
   );
   const run = record(ws, id, trigger, now, steps, {
      findings,
      summary,
      followUps,
      draft,
   });
   if (draft) {
      const queued = log(
         await runStep('Queue actions for approval', () =>
            propose(ws, run.id, findings, followUps, draft, deps),
         ),
      );
      run.proposalIds = queued ?? [];
      run.steps = steps;
   }
   return run;
}

/**
 * Purpose: refresh the due-date notice at most once a day per period.
 */
async function watchNotices(
   ws: Workspace,
   watch: DueDateWatcher,
   now: Date,
): Promise<string> {
   const last = ws.dueNotice;
   const age = last ? now.getTime() - Date.parse(last.checkedAt) : Infinity;
   if (last?.period === ws.period && age < MS_PER_DAY) return 'checked today';
   const found = await watch(periodLabel(ws.period), gstr3bDueDate(ws.period));
   ws.dueNotice = { period: ws.period, checkedAt: now.toISOString(), ...found };
   return found.extended ? `extended to ${found.dueDate}` : 'no extension';
}

/**
 * Purpose: the run id for the workspace's current inputs and date.
 */
export function runId(ws: Workspace, today: string): string {
   return `RUN-${shortHash([ws.period, ws.inputs, ws.timesAsked, today])}`;
}

/**
 * Purpose: input sanity notes; throws only when nothing can be done.
 */
function checkInputs(ws: Workspace): string[] {
   const { register, portal } = ws.inputs;
   if (register.length === 0 && portal.length === 0) {
      throw new Error('No purchase register or GSTR-2B loaded.');
   }
   const notes = [`${register.length} booked, ${portal.length} in 2B`];
   const otherPeriod = register.filter((b) => b.period !== ws.period).length;
   if (otherPeriod > 0) {
      notes.push(`${otherPeriod} booked bill(s) dated outside the period`);
   }
   return notes;
}

/**
 * Purpose: profile every supplier being chased. Outside lookups are
 * cached for INTEL_FRESH_DAYS and fall back to the local check.
 */
async function verifySuppliers(
   ws: Workspace,
   chase: FollowUp[],
   deps: PipelineDeps,
   now: Date,
): Promise<string[]> {
   const checkedAt = now.toISOString();
   const looked: string[] = [];
   let lookups = 0;
   for (const f of chase) {
      const gstin = cleanGstin(f.supplierGstin);
      const known = ws.suppliers[gstin];
      if (known && isFresh(known, now)) continue;
      const base = localProfile(gstin, f.supplierName, checkedAt);
      let profile: SupplierProfile = { ...base, ...pickContact(known) };
      const synthetic = ws.syntheticGstins?.includes(gstin) ?? false;
      if (deps.intel && !synthetic && lookups < MAX_LOOKUPS_PER_RUN) {
         lookups += 1;
         const intel = deps.intel;
         const result = await runStep(
            `lookup ${gstin}`,
            () => enrichedProfile(intel, base),
            {
               retries: INTEL_RETRIES,
               fallback: () => profile,
               sleep: deps.sleep,
            },
         );
         profile = result.value ?? profile;
      }
      ws.suppliers[gstin] = profile;
      looked.push(gstin);
   }
   return looked;
}

/**
 * Purpose: a profile checked by an outside source recently enough.
 */
function isFresh(profile: SupplierProfile, now: Date): boolean {
   if (profile.verifiedBy === 'checksum') return false;
   const age = now.getTime() - Date.parse(profile.checkedAt);
   return age < INTEL_FRESH_DAYS * MS_PER_DAY;
}

/**
 * Purpose: keep a contact someone already entered by hand.
 */
function pickContact(known: SupplierProfile | undefined) {
   if (!known) return {};
   const { website, email, phone, contactSource } = known;
   return { website, email, phone, contactSource };
}

/**
 * Purpose: attach both language messages to each follow-up.
 */
function withMessages(
   ws: Workspace,
   chase: FollowUp[],
   today: string,
): PlannedFollowUp[] {
   const due = gstr1DueDate(ws.period);
   const fileBy = due > today ? due : addDays(today, LATE_FILE_BY_DAYS);
   return chase.map((f) => ({
      ...f,
      message: followUpMessage(f, {
         businessName: ws.business.legalName,
         period: ws.period,
         fileBy,
      }),
   }));
}

/**
 * Purpose: the follow-ups whose supplier is due a message: never
 * messaged, or last messaged at least REMIND_GAP_DAYS ago, and not
 * held back by their reply (a promise, "it is filed", a dispute).
 */
function dueForMessage(
   ws: Workspace,
   followUps: PlannedFollowUp[],
   now: Date,
): PlannedFollowUp[] {
   const lastSent = new Map<string, number>();
   for (const m of ws.outbox) {
      const at = Date.parse(m.sentAt);
      if (at > (lastSent.get(m.supplierGstin) ?? 0)) {
         lastSent.set(m.supplierGstin, at);
      }
   }
   const gap = REMIND_GAP_DAYS * MS_PER_DAY;
   const today = todayInIndia(now);
   return followUps.filter((f) => {
      if (replyHolds(ws, f.supplierGstin, today)) return false;
      const at = lastSent.get(f.supplierGstin);
      return at === undefined || now.getTime() - at >= gap;
   });
}

/**
 * Purpose: build and queue the run's proposals; returns their ids.
 */
function propose(
   ws: Workspace,
   id: string,
   findings: Finding[],
   followUps: PlannedFollowUp[],
   draft: NonNullable<RunRecord['draft']>,
   deps: PipelineDeps,
): string[] {
   const now = deps.now();
   const drafts = buildProposals({
      period: ws.period,
      followUps: dueForMessage(ws, followUps, now),
      corrections: planCorrections(
         findings,
         ws.inputs.register,
         ws.inputs.portal,
      ),
      draft,
      suppliers: ws.suppliers,
      emailFirst: (deps.canEmail ?? false) && isLive(ws),
   });
   const approved = filingFor(ws, ws.period) !== null;
   const open = approved
      ? drafts.filter((d) => d.kind !== 'FILE_GSTR3B')
      : drafts;
   // ----- A filing queued before something blocked it must not stay
   // ----- open for a yes.
   if (!draft.canFile) {
      for (const p of ws.proposals) {
         if (p.status === 'pending' && p.kind === 'FILE_GSTR3B') {
            p.status = 'superseded';
         }
      }
   }
   const result = enqueue(ws, open, {
      runId: id,
      proposedBy: 'pipeline',
      now,
   });
   return result.added.map((p) => p.id);
}

/**
 * Purpose: store a run (newest first, capped) and audit it.
 */
function record(
   ws: Workspace,
   id: string,
   trigger: string,
   started: Date,
   steps: StepLog[],
   result: Pick<
      RunRecord,
      'findings' | 'summary' | 'followUps' | 'draft'
   > | null,
): RunRecord {
   const run: RunRecord = {
      id,
      period: ws.period,
      startedAt: started.toISOString(),
      finishedAt: new Date().toISOString(),
      status: result ? 'ok' : 'failed',
      trigger,
      steps,
      summary: result?.summary ?? null,
      findings: result?.findings ?? [],
      followUps: result?.followUps ?? [],
      draft: result?.draft ?? null,
      proposalIds: [],
   };
   ws.runs = [run, ...ws.runs.filter((r) => r.id !== id)].slice(0, RUNS_KEPT);
   audit(
      ws,
      { actor: trigger, action: 'run', target: id, detail: run.status },
      started,
   );
   return run;
}
