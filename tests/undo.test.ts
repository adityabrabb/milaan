/**
 * Undo tests: an approved book change can be taken back exactly, and
 * is then offered again.
 */
import { describe, expect, it } from 'vitest';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace } from '@/firm/seed';
import { undoBookChange } from '@/firm/undo';
import { pendingFor } from '@/lib/journey';

const NOW = new Date('2026-12-04T06:30:00Z');
const HUMAN = { kind: 'human' as const, name: 'owner' };
const deps: PipelineDeps = {
   now: () => NOW,
   intel: null,
   sleep: async () => undefined,
};

describe('undo', () => {
   it('puts the books back and offers the fix again', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const before = JSON.stringify(ws.inputs.register);
      const fixes = pendingFor(ws, 'books');
      expect(fixes.length).toBe(2);
      for (const p of fixes) decide(ws, p.id, 'approve', HUMAN, null, NOW);
      expect(JSON.stringify(ws.inputs.register)).not.toBe(before);
      for (const p of [...fixes].reverse()) {
         undoBookChange(ws, p.id, HUMAN, NOW);
      }
      expect(JSON.stringify(ws.inputs.register)).toBe(before);
      await runMonth(ws, deps, 'test', true);
      expect(pendingFor(ws, 'books').length).toBe(2);
   });

   it('refuses an agent, and a second undo', async () => {
      const ws = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const [fix] = pendingFor(ws, 'books');
      if (!fix) throw new Error('no fix');
      decide(ws, fix.id, 'approve', HUMAN, null, NOW);
      expect(() =>
         undoBookChange(ws, fix.id, { kind: 'agent', name: 'mcp' }, NOW),
      ).toThrow('Only a person');
      undoBookChange(ws, fix.id, HUMAN, NOW);
      expect(() => undoBookChange(ws, fix.id, HUMAN, NOW)).toThrow(
         'Only an applied',
      );
   });
});
