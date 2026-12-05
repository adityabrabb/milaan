/**
 * Morning note tests: what the owner is told after the daily run.
 */
import { describe, expect, it } from 'vitest';
import { ownerNote } from '@/firm/ownerNote';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { demoWorkspace } from '@/firm/seed';

const NOW = new Date('2026-12-04T06:30:00Z');
const deps: PipelineDeps = {
   now: () => NOW,
   intel: null,
   sleep: async () => undefined,
};

describe('morning note', () => {
   it('says what waits, what is at risk and the days left', async () => {
      const ws = demoWorkspace(NOW);
      const run = await runMonth(ws, deps, 'test');
      const note = ownerNote(ws, run, NOW, '2026-12-04');
      expect(note.en).toContain('2 book fixes to approve');
      expect(note.en).toContain('16 supplier messages to approve');
      expect(note.en).toMatch(/Due 20 Dec 2026 \(16 days left\)/);
      expect(note.hi).toContain('सुप्रभात');
   });

   it('says nothing is needed once the month is filed', async () => {
      const ws = demoWorkspace(NOW);
      const run = await runMonth(ws, deps, 'test');
      ws.filings.push({
         period: ws.period,
         reference: 'SIM-1',
         filedAt: NOW.toISOString(),
         cashTotal: 0,
         itcClaimed: 0,
         mode: 'simulated',
      });
      expect(ownerNote(ws, run, NOW, '2026-12-04').en).toContain(
         'Nothing needs you today',
      );
   });
});
