/**
 * QRMP tests: a quarterly filer pays by PMT-06 in the first two months
 * of a quarter and files GSTR-3B after the third, by the 22nd or the
 * 24th depending on its state.
 */
import { describe, expect, it } from 'vitest';
import {
   formFor,
   qrmpDueDate,
   quarterLabel,
   quarterOf,
} from '@/domain/gst/qrmp';
import { summariseGstr1 } from '@/domain/returns/gstr1';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace, sampleWorkspace } from '@/firm/seed';

const NOW = new Date('2026-12-04T06:30:00Z');
const HUMAN = { kind: 'human' as const, name: 'owner' };
const deps: PipelineDeps = {
   now: () => NOW,
   intel: null,
   sleep: async () => undefined,
};

describe('QRMP dates', () => {
   it('pays by PMT-06 in months one and two, files after three', () => {
      expect(formFor('quarterly', '102026')).toBe('PMT06');
      expect(formFor('quarterly', '112026')).toBe('PMT06');
      expect(formFor('quarterly', '122026')).toBe('GSTR3B-Q');
      expect(formFor('monthly', '112026')).toBe('GSTR3B');
   });

   it('knows the due dates by state', () => {
      expect(qrmpDueDate('112026', '27')).toBe('2026-12-25');
      expect(qrmpDueDate('122026', '27')).toBe('2027-01-22');
      expect(qrmpDueDate('122026', '09')).toBe('2027-01-24');
   });

   it('names the quarter', () => {
      expect(quarterOf('112026')).toEqual(['102026', '112026', '122026']);
      expect(quarterLabel('112026')).toBe('Oct–Dec 2026');
   });
});

describe('a quarterly client', () => {
   it('is asked to pay PMT-06, not to file, in the middle month', async () => {
      const ws = demoWorkspace(NOW);
      ws.business.filing = 'quarterly';
      await runMonth(ws, deps, 'test');
      // ----- Clean the books so the payment can be proposed.
      for (const p of ws.proposals.filter(
         (x) => x.status === 'pending' && x.kind !== 'SEND_FOLLOWUP',
      )) {
         decide(ws, p.id, 'approve', HUMAN, null, NOW);
      }
      const run = await runMonth(ws, deps, 'test', true);
      expect(run.draft).toMatchObject({
         form: 'PMT06',
         dueDate: '2026-12-25',
         quarter: 'Oct–Dec 2026',
      });
      const filing = ws.proposals.find(
         (p) => p.kind === 'FILE_GSTR3B' && p.status === 'pending',
      );
      expect(filing?.title).toBe('Pay PMT-06 for Nov 2026');
   });

   it('counts the quarter’s PMT-06 deposits in the quarterly return', async () => {
      const ws = demoWorkspace(NOW);
      ws.business.filing = 'quarterly';
      ws.period = '122026';
      for (const [period, cash] of [
         ['102026', 1000],
         ['112026', 2500],
         ['092026', 9999], // last quarter: not counted
      ] as const) {
         ws.filings.push({
            period,
            reference: `SIM-${period}`,
            filedAt: NOW.toISOString(),
            cashTotal: cash,
            itcClaimed: 0,
            form: 'PMT06',
            mode: 'simulated',
         });
      }
      const run = await runMonth(ws, deps, 'test');
      expect(run.draft?.form).toBe('GSTR3B-Q');
      expect(run.draft?.paidEarlier).toBe(3500);
      expect(run.draft?.dueDate).toBe('2027-01-22');
   });
});

describe('sample bills under a client’s name', () => {
   it('sells from the client’s own state', () => {
      const business = {
         legalName: 'Gujarat Shop',
         gstin: '24AAQFK8812D1ZA',
         stateCode: '24',
      };
      const ws = sampleWorkspace(business, NOW);
      const s = summariseGstr1(
         ws.inputs.sales ?? [],
         business.gstin,
         ws.period,
      );
      expect(s.warnings).toEqual([]);
      expect(s.outward).toEqual(ws.inputs.outward);
   });
});
