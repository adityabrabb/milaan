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

   it('says a missed date is late, never "-1 days left"', async () => {
      const ws = demoWorkspace(NOW);
      const run = await runMonth(ws, deps, 'test');
      const late = ownerNote(ws, run, NOW, '2026-12-21');
      expect(late.en).toContain('Due 20 Dec 2026 (1 day late)');
      expect(late.hi).toContain('1 दिन की देरी');
      const last = ownerNote(ws, run, NOW, '2026-12-20');
      expect(last.en).toContain('(due today)');
   });

   it('says a PMT-06 month is paid, not filed', async () => {
      const ws = demoWorkspace(NOW);
      const run = await runMonth(ws, deps, 'test');
      ws.filings.push({
         period: ws.period,
         reference: 'SIM-1',
         filedAt: NOW.toISOString(),
         cashTotal: 0,
         itcClaimed: 0,
         form: 'PMT06',
         mode: 'simulated',
      });
      const note = ownerNote(ws, run, NOW, '2026-12-04').en;
      expect(note).toContain('tax is paid by PMT-06');
      expect(note).not.toContain('return is filed');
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
