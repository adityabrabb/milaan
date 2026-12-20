/**
 * Rule 37 tests: credit on bills unpaid after 180 days is reversed in
 * proportion to what is still owed, and claimed back once paid.
 */
import { describe, expect, it } from 'vitest';
import { creditOf } from '@/domain/gst/money';
import type { Bill } from '@/domain/gst/types';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { periodEnd, rule37, type Reversal } from '@/domain/returns/rule37';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { demoWorkspace } from '@/firm/seed';

const PERIOD = '112026';
const NOW = new Date('2026-12-04T06:30:00Z');
const SALES = {
   taxable: 100000,
   tax: { igst: 0, cgst: 9000, sgst: 9000, cess: 0 },
};

/**
 * Purpose: an unpaid bill of ₹11,800 (₹1,800 credit) on a date.
 */
function owed(date: string, unpaid: number, invoiceNo = 'B-1'): Bill {
   return {
      id: invoiceNo,
      source: 'register',
      gstin: '27AAACS1234K1ZD',
      supplierName: 'Supplier',
      invoiceNo,
      date,
      value: 11800,
      tax: { taxable: 10000, igst: 0, cgst: 900, sgst: 900, cess: 0 },
      period: PERIOD,
      itcAvailable: true,
      unpaid,
   };
}

describe('rule 37', () => {
   it('knows the last day of a period', () => {
      expect(periodEnd('112026')).toBe('2026-11-30');
      expect(periodEnd('022028')).toBe('2028-02-29');
   });

   it('reverses only bills unpaid past 180 days, by the share owed', () => {
      const { reverse } = rule37(
         [
            owed('2026-05-01', 11800, 'OLD'),
            owed('2026-04-20', 5900, 'HALF'),
            owed('2026-08-01', 11800, 'NEW'),
            owed('2026-03-01', 0, 'PAID'),
         ],
         [],
         PERIOD,
      );
      expect(reverse.map((r) => r.invoiceNo)).toEqual(['OLD', 'HALF']);
      expect(creditOf(reverse[0]!.credit)).toBe(1800);
      expect(creditOf(reverse[1]!.credit)).toBe(900);
   });

   it('does not reverse twice, and claims back once paid', () => {
      const first = rule37([owed('2026-05-01', 11800)], [], PERIOD);
      const past: Reversal[] = first.reverse;
      const again = rule37([owed('2026-05-01', 11800)], past, '122026');
      expect(again).toEqual({ reverse: [], reclaim: [] });
      const paid = rule37([], past, '122026');
      expect(paid.reclaim.map((r) => r.invoiceNo)).toEqual(['B-1']);
      expect(rule37(null, past, '122026').reclaim).toEqual([]);
   });

   it('takes reversed credit off the return and pays back any excess', () => {
      const unpaid = rule37([owed('2026-05-01', 11800)], [], PERIOD);
      const draft = draftGstr3b(PERIOD, [], [], SALES, '2026-12-04', null, unpaid);
      expect(creditOf(draft.itcReversed)).toBe(1800);
      expect(creditOf(draft.itcNet)).toBe(0);
      // ----- No credit this month: 18,000 tax plus 1,800 paid back.
      expect(draft.cashTotal).toBe(19800);
      expect(draft.checks.find((c) => c.id === 'rule-37')?.status).toBe('warn');
   });

   it('runs on the demo month', async () => {
      const ws = demoWorkspace(NOW);
      const deps: PipelineDeps = {
         now: () => NOW,
         intel: null,
         sleep: async () => undefined,
      };
      const run = await runMonth(ws, deps, 'test');
      expect(run.draft?.rule37.reverse).toHaveLength(3);
      expect(run.draft?.rule37.reclaim).toHaveLength(1);
   });
});
