/**
 * Journey tests: the month's four steps on the demo workspace, from a
 * fresh month to every decision made.
 */
import { describe, expect, it } from 'vitest';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace, emptyWorkspace } from '@/firm/seed';
import type { Workspace } from '@/firm/types';
import {
   asStepId,
   buildJourney,
   currentStep,
   firstJourney,
   nextStepAfter,
   pendingFor,
} from '@/lib/journey';

const NOW = new Date('2026-12-04T06:30:00Z');
const HUMAN = { kind: 'human' as const, name: 'owner' };
const deps: PipelineDeps = {
   now: () => NOW,
   intel: null,
   sleep: async () => undefined,
};

/**
 * Purpose: the journey for the workspace's latest run.
 */
function journey(ws: Workspace) {
   const run = ws.runs[0];
   if (!run?.summary || !run.draft) throw new Error('no run');
   return buildJourney(ws, run.summary, run.draft);
}

describe('journey', () => {
   it('starts a fresh month on fixing the books, filing locked', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const steps = journey(ws);
      expect(steps.map((s) => s.state)).toEqual([
         'done',
         'yours',
         'yours',
         'locked',
      ]);
      expect(currentStep(steps)?.id).toBe('books');
      expect(nextStepAfter(steps, 'books')?.id).toBe('suppliers');
   });

   it('opens filing once the books are fixed', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      for (const p of pendingFor(ws, 'books')) {
         decide(ws, p.id, 'approve', HUMAN, null, NOW);
      }
      await runMonth(ws, deps, 'test', true);
      const steps = journey(ws);
      expect(steps[1]?.state).toBe('done');
      expect(steps[3]?.state).toBe('yours');
      expect(currentStep(steps)?.id).toBe('suppliers');
   });

   it('waits on suppliers after every message is sent', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      for (const p of pendingFor(ws, 'suppliers')) {
         decide(ws, p.id, 'approve', HUMAN, null, NOW);
      }
      await runMonth(ws, deps, 'test', true);
      const steps = journey(ws);
      expect(steps[2]?.state).toBe('waiting');
      expect(pendingFor(ws, 'suppliers')).toHaveLength(0);
   });

   it('proposes nothing for a new client with no files', async () => {
      const business = {
         legalName: 'New Shop',
         gstin: '29AAACS1234K1ZD',
         stateCode: '29',
      };
      const ws = emptyWorkspace(business, NOW);
      const run = await runMonth(ws, deps, 'test');
      expect(run.summary).toBeNull();
      expect(ws.proposals).toHaveLength(0);
      const steps = firstJourney();
      expect(currentStep(steps)?.id).toBe('files');
      expect(steps.slice(1).every((s) => s.quiet)).toBe(true);
   });

   it('reads only known step ids', () => {
      expect(asStepId('file')).toBe('file');
      expect(asStepId('nope')).toBeNull();
      expect(asStepId(undefined)).toBeNull();
   });
});
