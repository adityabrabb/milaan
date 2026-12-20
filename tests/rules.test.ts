/**
 * GST rule tests: the section 16(4) time limit and reverse charge,
 * from matching through to the GSTR-3B draft.
 */
import { describe, expect, it } from 'vitest';
import { creditOf } from '@/domain/gst/money';
import type { Bill } from '@/domain/gst/types';
import { reconcile } from '@/domain/recon/reconcile';
import { creditDeadline } from '@/domain/recon/timeBar';
import { draftGstr3b } from '@/domain/returns/gstr3b';

const SALES = {
   taxable: 1000000,
   tax: { igst: 0, cgst: 90000, sgst: 90000, cess: 0 },
};

/**
 * Purpose: a bill with CGST and SGST at 9% each.
 */
function bill(over: Partial<Bill>): Bill {
   return {
      id: 'R-1',
      source: 'register',
      gstin: '27AAACS1234K1ZD',
      supplierName: 'Supplier',
      invoiceNo: 'INV-1',
      date: '2026-11-10',
      value: 11800,
      tax: { taxable: 10000, igst: 0, cgst: 900, sgst: 900, cess: 0 },
      period: '112026',
      itcAvailable: true,
      ...over,
   };
}

describe('section 16(4) time limit', () => {
   it('knows the last day for each financial year', () => {
      expect(creditDeadline('2026-02-14')).toBe('2026-11-30');
      expect(creditDeadline('2026-04-01')).toBe('2027-11-30');
   });

   it('leaves out credit claimed after the limit', () => {
      const old = bill({ date: '2026-02-14', period: '022026' });
      const input = {
         register: [old],
         portal: [{ ...old, id: 'P-1', source: 'gstr2b' as const }],
         nextPortal: [],
      };
      const [onTime] = reconcile(input, '2026-11-20');
      expect(onTime?.kind).toBe('MATCHED');
      const [late] = reconcile(input, '2026-12-06');
      expect(late).toMatchObject({ kind: 'TIME_BARRED', creditClaimable: 0 });
      expect(late?.reasons[0]).toContain('30 Nov 2026');
      const draft = draftGstr3b('112026', [late!], input.portal, SALES, '2026-12-06');
      expect(creditOf(draft.itcAvailable)).toBe(0);
      expect(creditOf(draft.itcIneligible)).toBe(1800);
      expect(draft.checks.find((c) => c.id === 'time-limit')?.status).toBe(
         'warn',
      );
   });
});

describe('reverse charge', () => {
   it('pays the tax in cash and claims it back, without 2B', () => {
      const rcm = bill({ id: 'R-2', invoiceNo: 'GTA-7', reverseCharge: true });
      const findings = reconcile(
         { register: [rcm], portal: [], nextPortal: [] },
         '2026-12-06',
      );
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({
         kind: 'REVERSE_CHARGE',
         creditClaimable: 1800,
         creditAtRisk: 0,
      });
      const draft = draftGstr3b('112026', findings, [], SALES, '2026-12-06');
      expect(draft.inwardRcm).toEqual({
         taxable: 10000,
         tax: { igst: 0, cgst: 900, sgst: 900, cess: 0 },
      });
      expect(creditOf(draft.itcRcm)).toBe(1800);
      // ----- 180,000 out, 1,800 credit used, plus 1,800 RCM in cash.
      expect(draft.cashTotal).toBe(180000);
   });

   it('takes the 2B copy of a reverse-charge bill as reported', () => {
      const rcm = bill({ id: 'R-3', invoiceNo: 'GTA-9', reverseCharge: true });
      const reported = { ...rcm, id: 'P-3', source: 'gstr2b' as const };
      const findings = reconcile(
         { register: [rcm], portal: [reported], nextPortal: [] },
         '2026-12-06',
      );
      expect(findings.map((f) => f.kind)).toEqual(['REVERSE_CHARGE']);
   });
});
