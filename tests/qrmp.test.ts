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
   quarterlySalesDue,
   quarterOf,
} from '@/domain/gst/qrmp';
import { creditOf } from '@/domain/gst/money';
import type { TaxCredit } from '@/domain/gst/types';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { summariseGstr1 } from '@/domain/returns/gstr1';
import { monthFigures, type PaidMonth } from '@/domain/returns/quarter';
import { applyScheme } from '@/domain/returns/scheme';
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

   it('puts the quarter’s GSTR-1 on the 13th, with IFF before it', () => {
      expect(quarterlySalesDue('112026')).toEqual({
         iff: '2026-12-13',
         gstr1: '2027-01-13',
      });
      expect(quarterlySalesDue('122026').iff).toBeNull();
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

   it('counts only this quarter’s PMT-06 deposits', async () => {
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

describe('the quarterly return', () => {
   const local = (half: number): TaxCredit => ({
      igst: 0,
      cgst: half,
      sgst: half,
      cess: 0,
   });

   /**
    * Purpose: one month's draft with this tax on sales and this credit.
    */
   function month(period: string, taxable: number, out: number, itc: number) {
      const draft = draftGstr3b(
         period,
         [],
         [],
         { taxable, tax: local(out) },
         '2027-01-10',
      );
      // ----- Credit put in by hand: matching has its own tests.
      return { ...draft, itcAvailable: local(itc) };
   }

   /**
    * Purpose: an earlier month as paid by PMT-06.
    */
   function paid(
      period: string,
      taxable: number,
      out: number,
      itc: number,
      cash: number,
   ): PaidMonth {
      const figures = monthFigures(month(period, taxable, out, itc));
      return { period, cash, figures };
   }

   const december = month('122026', 30_000, 2_700, 700);
   // ----- October paid 2 × (900 − 400); November had 300 a head to spare.
   const october = paid('102026', 10_000, 900, 400, 1_000);
   const november = paid('112026', 20_000, 1_800, 2_100, 0);

   it('adds up three months, not the last one under a new name', () => {
      const q = applyScheme(
         december,
         'quarterly',
         '27',
         [november, october],
         '2027-01-10',
      );
      expect(q.form).toBe('GSTR3B-Q');
      expect(q.months?.map((m) => m.period)).toEqual([
         '102026',
         '112026',
         '122026',
      ]);
      expect(q.outward).toEqual({ taxable: 60_000, tax: local(5_400) });
      expect(q.itcAvailable).toEqual(local(3_200));
      // ----- Quarter: 2 × (5,400 − 3,200) = 4,400, less 1,000 paid. The
      // ----- 600 November could not use pays part of December's tax.
      expect(q.quarterCash).toBe(4_400);
      expect(q.paidEarlier).toBe(1_000);
      expect(q.cashTotal).toBe(3_400);
      expect(creditOf(q.setOff.creditUsed)).toBe(6_400);
      expect(q.canFile).toBe(true);
   });

   it('names a missing month and will not file without it', () => {
      const q = applyScheme(
         december,
         'quarterly',
         '27',
         [october],
         '2027-01-10',
      );
      const check = q.checks.find((c) => c.id === 'qrmp');
      expect(check?.status).toBe('block');
      expect(check?.message).toContain('Nov 2026');
      expect(check?.message).not.toContain('Oct 2026');
      expect(q.canFile).toBe(false);
   });

   it('never asks for a negative amount when PMT-06 paid too much', () => {
      const q = applyScheme(
         december,
         'quarterly',
         '27',
         [{ ...october, cash: 9_000 }, november],
         '2027-01-10',
      );
      expect(q.cashTotal).toBe(0);
      expect(q.checks.find((c) => c.id === 'qrmp')?.message).toContain(
         '₹4,600',
      );
   });

   it('keeps a month’s figures when its PMT-06 is approved', async () => {
      const ws = demoWorkspace(NOW);
      ws.business.filing = 'quarterly';
      await runMonth(ws, deps, 'test');
      for (const kind of ['FIX_BOOKS', 'FILE_GSTR3B']) {
         const p = ws.proposals.find(
            (x) => x.kind === kind && x.status === 'pending',
         );
         if (!p) throw new Error(`no ${kind}`);
         decide(ws, p.id, 'approve', HUMAN, null, NOW);
         await runMonth(ws, deps, 'test', true);
      }
      const filing = ws.filings[0];
      expect(filing?.form).toBe('PMT06');
      expect(filing?.figures?.period).toBe('112026');
      expect(filing?.figures?.outward).toEqual(ws.inputs.outward);
   });

   it('gives a sample quarterly client all three months', async () => {
      const january = new Date('2027-01-05T06:30:00Z');
      const ws = sampleWorkspace(
         {
            legalName: 'Quarter Shop',
            gstin: '27AAQFK8812D1Z4',
            stateCode: '27',
            filing: 'quarterly',
         },
         january,
      );
      expect(ws.period).toBe('122026');
      const run = await runMonth(ws, { ...deps, now: () => january }, 'test');
      expect(run.draft?.months).toHaveLength(3);
      expect(run.draft?.outward.taxable).toBeGreaterThan(
         ws.inputs.outward.taxable * 2,
      );
      expect(run.draft?.checks.find((c) => c.id === 'qrmp')?.status).toBe(
         'pass',
      );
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
