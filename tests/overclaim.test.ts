/**
 * Over-claim tests: the check before filing goes back to GSTR-2B and
 * blocks the return when a claim is not backed by it, whatever the
 * matcher said.
 */
import { describe, expect, it } from 'vitest';
import type { Bill } from '@/domain/gst/types';
import { reconcile } from '@/domain/recon/reconcile';
import type { Finding } from '@/domain/recon/types';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { runMonth } from '@/firm/pipeline';
import { demoWorkspace } from '@/firm/seed';
import { SUPPLIER_B, bill, interstate, onPortal } from './fixtures';

const PERIOD = '102026';
const TODAY = '2026-11-10';
const SALES = {
   taxable: 50_000,
   tax: { igst: 0, cgst: 4_500, sgst: 4_500, cess: 0 },
};

const local1 = bill({ id: 'R1', invoiceNo: 'A-1' });
const inter = bill({
   id: 'R2',
   invoiceNo: 'B-2',
   gstin: SUPPLIER_B,
   tax: interstate(5_000),
});
const portal = [onPortal(local1, 'P1'), onPortal(inter, 'P2')];
const honest = reconcile({
   register: [local1, inter],
   portal,
   nextPortal: [],
});

/**
 * Purpose: the over-claim check of a draft built on these findings.
 */
function check(findings: Finding[], twoB: Bill[] = portal) {
   const draft = draftGstr3b(PERIOD, findings, twoB, SALES, TODAY);
   const found = draft.checks.find((c) => c.id === 'no-overclaim');
   return { ...found, canFile: draft.canFile };
}

/**
 * Purpose: the honest findings with one bill's finding changed.
 */
function tampered(invoiceNo: string, change: Partial<Finding>): Finding[] {
   return honest.map((f) =>
      f.invoiceNo === invoiceNo ? { ...f, ...change } : f,
   );
}

describe('over-claim check', () => {
   it('passes an honest claim and says what it compared', () => {
      const result = check(honest);
      expect(result).toMatchObject({ status: 'pass', canFile: true });
      expect(result.message).toContain('₹2,700 claimed');
   });

   it('blocks a claim above the bill in 2B', () => {
      const result = check(
         tampered('A-1', {
            claimable: { igst: 0, cgst: 1_400, sgst: 1_400, cess: 0 },
         }),
      );
      expect(result).toMatchObject({ status: 'block', canFile: false });
      expect(result.message).toContain('₹1,000');
      expect(result.message).toContain('A-1');
   });

   it('blocks the right amount under the wrong head', () => {
      const result = check(
         tampered('B-2', {
            claimable: { igst: 0, cgst: 450, sgst: 450, cess: 0 },
         }),
      );
      expect(result).toMatchObject({ status: 'block', canFile: false });
   });

   it('blocks two claims on one 2B bill', () => {
      const first = honest.find((f) => f.invoiceNo === 'A-1');
      if (!first) throw new Error('fixture');
      const result = check([...honest, { ...first, id: 'again' }]);
      expect(result).toMatchObject({ status: 'block', canFile: false });
      expect(result.message).toContain('₹1,800');
   });

   it('blocks a claim on a bill that is not in this month’s 2B', () => {
      // ----- No 2B bill at all, and one only next month's 2B has.
      expect(check(tampered('A-1', { portalId: null })).status).toBe('block');
      expect(check(tampered('A-1', { portalId: 'N1' })).status).toBe('block');
   });

   it('blocks a claim 2B marks as not available', () => {
      const marked = portal.map((b) =>
         b.id === 'P1' ? { ...b, itcAvailable: false } : b,
      );
      expect(check(honest, marked)).toMatchObject({
         status: 'block',
         canFile: false,
      });
   });

   it('leaves reverse charge out: the buyer pays that tax itself', () => {
      const rcm = bill({ id: 'R3', invoiceNo: 'GTA-1', reverseCharge: true });
      const findings = reconcile({
         register: [local1, inter, rcm],
         portal,
         nextPortal: [],
      });
      expect(check(findings).status).toBe('pass');
   });

   it('passes on the demo month, against its own 2B', async () => {
      const now = new Date('2026-12-04T06:30:00Z');
      const run = await runMonth(
         demoWorkspace(now),
         { now: () => now, intel: null },
         'test',
      );
      const found = run.draft?.checks.find((c) => c.id === 'no-overclaim');
      expect(found?.status).toBe('pass');
      expect(found?.message).toContain('₹22,72,000');
   });
});
