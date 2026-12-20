/**
 * Bill evaluation tests: the answer sheet is sound, and a reading is
 * scored by what it would do to the books.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
   renderBillReport,
   scoreBill,
   scoreBills,
   type BillSet,
} from '@/eval/bills';

const DIR = path.resolve('eval/bills');
const set = JSON.parse(
   readFileSync(path.join(DIR, 'answers.json'), 'utf8'),
) as BillSet;

const good = set.cases.find((c) => !c.trap);
if (!good) throw new Error('no bookable bill');

/**
 * Purpose: readings that copy every printed answer.
 */
const perfect = () =>
   Object.fromEntries(set.cases.map((c) => [c.file, { ...c.truth }]));

describe('bill reading evaluation', () => {
   it('has every image the answers name', () => {
      for (const c of set.cases) {
         expect(existsSync(path.join(DIR, c.file))).toBe(true);
      }
   });

   it('books every good bill and refuses every trap when read perfectly', () => {
      const report = scoreBills(set, {
         model: 'perfect',
         readAt: '2026-12-21T00:00:00Z',
         readings: perfect(),
      });
      expect(report.outcomes).toEqual({
         right: 20,
         caught: 4,
         refused: 0,
         wrong: 0,
         failed: 0,
      });
   });

   it('counts a misread that still adds up as booked wrong', () => {
      const score = scoreBill(
         good,
         { ...good.truth, invoiceNo: `${good.truth.invoiceNo}1` },
         set.buyerGstin,
      );
      expect(score.outcome).toBe('wrong');
      expect(score.wrongFields).toEqual(['invoiceNo']);
   });

   it('counts a misread the checks stop as refused, not wrong', () => {
      const score = scoreBill(
         good,
         { ...good.truth, taxable: good.truth.taxable + 100 },
         set.buyerGstin,
      );
      expect(score.outcome).toBe('refused');
   });

   it('does not blame the books for a slip in the seller’s name', () => {
      const score = scoreBill(
         good,
         { ...good.truth, supplierName: 'Jyoti Pakaging' },
         set.buyerGstin,
      );
      expect(score.outcome).toBe('right');
      expect(score.wrongFields).toEqual(['supplierName']);
   });

   it('reports unread bills apart from wrong ones', () => {
      const readings = { ...perfect(), [good.file]: { error: 'quota' } };
      const report = scoreBills(set, { model: 'm', readAt: '', readings });
      expect(report.outcomes.failed).toBe(1);
      expect(report.fields[0]?.of).toBe(set.cases.length - 1);
      expect(renderBillReport(report)).toContain('quota');
   });
});
