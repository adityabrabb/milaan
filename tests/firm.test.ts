/**
 * Firm tests: the month loop end to end on the demo workspace (run,
 * propose, approve, execute, re-run), human-only approval,
 * idempotency, and step retries.
 */
import { describe, expect, it } from 'vitest';
import {
   MAX_LOOKUPS_PER_RUN,
   REMIND_GAP_DAYS,
   runMonth,
   type PipelineDeps,
} from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace } from '@/firm/seed';
import { runStep } from '@/firm/steps';
import { undoBookChange } from '@/firm/undo';
import type { SupplierIntel } from '@/firm/suppliers';
import type { Proposal, ProposalKind, Workspace } from '@/firm/types';

const NOW = new Date('2026-12-04T06:30:00Z');
const HUMAN = { kind: 'human' as const, name: 'owner' };
const AGENT = { kind: 'agent' as const, name: 'mcp:test' };
const noSleep = async () => undefined;
const deps: PipelineDeps = { now: () => NOW, intel: null, sleep: noSleep };

/**
 * Purpose: the first pending proposal of a kind.
 */
function pending(ws: Workspace, kind: ProposalKind): Proposal {
   const hit = ws.proposals.find(
      (p) => p.kind === kind && p.status === 'pending',
   );
   if (!hit) throw new Error(`no pending ${kind}`);
   return hit;
}

describe('month loop', () => {
   it('runs, proposes, and blocks filing while duplicates are booked', async () => {
      const ws = demoWorkspace(NOW);
      expect(ws.period).toBe('112026');
      const run = await runMonth(ws, deps, 'test');
      expect(run.status).toBe('ok');
      expect(run.steps.every((s) => s.status === 'ok')).toBe(true);
      expect(run.summary?.counts.DUPLICATE_IN_BOOKS).toBeGreaterThan(0);
      expect(run.draft?.canFile).toBe(false);
      const kinds = new Set(ws.proposals.map((p) => p.kind));
      expect(kinds).toEqual(
         new Set(['SEND_FOLLOWUP', 'FIX_BOOKS', 'BOOK_FROM_2B']),
      );
   });

   it('is idempotent on unchanged inputs', async () => {
      const ws = demoWorkspace(NOW);
      const first = await runMonth(ws, deps, 'test');
      const count = ws.proposals.length;
      const again = await runMonth(ws, deps, 'test');
      expect(again.id).toBe(first.id);
      expect(ws.proposals).toHaveLength(count);
      const forced = await runMonth(ws, deps, 'test', true);
      expect(forced.proposalIds).toHaveLength(0);
      expect(ws.proposals).toHaveLength(count);
   });

   it('fixes the books, then files once nothing blocks', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const fix = decide(
         ws,
         pending(ws, 'FIX_BOOKS').id,
         'approve',
         HUMAN,
         null,
         NOW,
      );
      expect(fix.status).toBe('executed');
      const rerun = await runMonth(ws, deps, 'test');
      expect(rerun.summary?.counts.DUPLICATE_IN_BOOKS).toBe(0);
      expect(rerun.summary?.counts.GSTIN_TYPO).toBe(0);
      expect(rerun.summary?.counts.TAX_HEAD_MISMATCH).toBe(0);
      expect(rerun.draft?.canFile).toBe(true);
      const file = decide(
         ws,
         pending(ws, 'FILE_GSTR3B').id,
         'approve',
         HUMAN,
         null,
         NOW,
      );
      expect(file.status).toBe('executed');
      expect(ws.filings[0]?.mode).toBe('simulated');
      await runMonth(ws, deps, 'test', true);
      expect(ws.proposals.filter((p) => p.kind === 'FILE_GSTR3B')).toHaveLength(
         1,
      );
   });

   it('withdraws a queued filing when a later check blocks it', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const fix = pending(ws, 'FIX_BOOKS');
      decide(ws, fix.id, 'approve', HUMAN, null, NOW);
      await runMonth(ws, deps, 'test');
      expect(pending(ws, 'FILE_GSTR3B').status).toBe('pending');
      undoBookChange(ws, fix.id, HUMAN, NOW);
      await runMonth(ws, deps, 'test', true);
      expect(() => pending(ws, 'FILE_GSTR3B')).toThrow('no pending');
      // ----- Fixed again, the same filing comes back for a yes.
      decide(ws, pending(ws, 'FIX_BOOKS').id, 'approve', HUMAN, null, NOW);
      await runMonth(ws, deps, 'test', true);
      expect(pending(ws, 'FILE_GSTR3B').status).toBe('pending');
   });

   it('books 2B-only bills so they match on the next run', async () => {
      const ws = demoWorkspace(NOW);
      const before = await runMonth(ws, deps, 'test');
      decide(ws, pending(ws, 'BOOK_FROM_2B').id, 'approve', HUMAN, null, NOW);
      const after = await runMonth(ws, deps, 'test');
      expect(after.summary?.counts.MISSING_IN_BOOKS).toBe(0);
      expect(after.summary?.counts.MATCHED).toBe(
         (before.summary?.counts.MATCHED ?? 0) +
            (before.summary?.counts.MISSING_IN_BOOKS ?? 0),
      );
   });

   it('reminds a supplier only after the gap since the last message', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const ask = pending(ws, 'SEND_FOLLOWUP');
      decide(ws, ask.id, 'approve', HUMAN, null, NOW);
      expect(ws.outbox).toHaveLength(1);
      expect(ws.outbox[0]?.delivery).toBe('simulated');
      const gstin =
         ask.payload.kind === 'SEND_FOLLOWUP'
            ? ask.payload.followUp.supplierGstin
            : '';
      const nextFor = () =>
         ws.proposals.find(
            (p) =>
               p.status === 'pending' &&
               p.payload.kind === 'SEND_FOLLOWUP' &&
               p.payload.followUp.supplierGstin === gstin,
         );
      await runMonth(ws, deps, 'test', true);
      expect(nextFor()).toBeUndefined();
      const later = new Date(NOW.getTime() + REMIND_GAP_DAYS * 86_400_000);
      await runMonth(ws, { ...deps, now: () => later }, 'test');
      const next = nextFor();
      expect(
         next?.payload.kind === 'SEND_FOLLOWUP' && next.payload.followUp.stage,
      ).toBe('remind');
   });
});

describe('approval rules', () => {
   it('refuses an agent decision and a second decision', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const p = pending(ws, 'SEND_FOLLOWUP');
      expect(() => decide(ws, p.id, 'approve', AGENT, null, NOW)).toThrow(
         /person/,
      );
      decide(ws, p.id, 'reject', HUMAN, 'already called them', NOW);
      expect(p.status).toBe('rejected');
      expect(() => decide(ws, p.id, 'approve', HUMAN, null, NOW)).toThrow(
         /rejected/,
      );
      expect(ws.audit.some((a) => a.action === 'reject')).toBe(true);
   });
});

describe('supplier intel', () => {
   it('never looks up the made-up demo suppliers', async () => {
      let calls = 0;
      const counting: SupplierIntel = {
         name: 'counting',
         lookup: async () => {
            calls += 1;
            return {};
         },
      };
      const ws = demoWorkspace(NOW);
      ws.suppliers = {};
      await runMonth(ws, { ...deps, intel: counting }, 'test');
      expect(calls).toBe(0);
   });

   it('falls back to the local check when the source keeps failing', async () => {
      let calls = 0;
      const flaky: SupplierIntel = {
         name: 'flaky',
         lookup: async () => {
            calls += 1;
            throw new Error('timeout');
         },
      };
      const ws = demoWorkspace(NOW);
      ws.suppliers = {};
      ws.syntheticGstins = [];
      const run = await runMonth(ws, { ...deps, intel: flaky }, 'test');
      expect(run.status).toBe('ok');
      const chased = run.followUps.length;
      expect(calls).toBe(Math.min(chased, MAX_LOOKUPS_PER_RUN) * 3);
      expect(
         Object.values(ws.suppliers).every((s) => s.verifiedBy === 'checksum'),
      ).toBe(true);
   });
});

describe('runStep', () => {
   it('retries with backoff then succeeds', async () => {
      const waits: number[] = [];
      let n = 0;
      const result = await runStep(
         'flaky',
         () => {
            n += 1;
            if (n < 3) throw new Error('nope');
            return 'ok';
         },
         {
            retries: 3,
            baseDelayMs: 100,
            sleep: async (ms) => void waits.push(ms),
         },
      );
      expect(result.value).toBe('ok');
      expect(result.log).toMatchObject({ status: 'ok', attempts: 3 });
      expect(waits).toEqual([100, 200]);
   });

   it('logs a failure without throwing', async () => {
      const result = await runStep('broken', () => {
         throw new Error('boom');
      });
      expect(result.value).toBeNull();
      expect(result.log).toMatchObject({ status: 'failed', note: 'boom' });
   });
});
