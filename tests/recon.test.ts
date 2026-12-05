/**
 * Reconciliation tests: one case per finding kind, pass ordering, and
 * the summary numbers.
 */
import { describe, expect, it } from 'vitest';
import { creditOf } from '@/domain/gst/money';
import type { Bill } from '@/domain/gst/types';
import { splitDuplicates } from '@/domain/recon/duplicates';
import { reconcile } from '@/domain/recon/reconcile';
import { summarise } from '@/domain/recon/summary';
import type { Finding, FindingKind } from '@/domain/recon/types';
import {
   SUPPLIER_A,
   SUPPLIER_B,
   bill,
   interstate,
   local,
   onPortal,
} from './fixtures';

/**
 * Purpose: the single finding naming a register (or portal) id.
 */
function findingFor(findings: Finding[], id: string): Finding {
   const hit = findings.find((f) => f.registerId === id || f.portalId === id);
   if (!hit) throw new Error(`no finding for ${id}`);
   return hit;
}

function kindOf(findings: Finding[], id: string): FindingKind {
   return findingFor(findings, id).kind;
}

/**
 * Purpose: reconcile with no next-month 2B.
 */
function run(register: Bill[], portal: Bill[]): Finding[] {
   return reconcile({ register, portal, nextPortal: [] });
}

describe('reconcile — one case per kind', () => {
   it('matches an identical bill', () => {
      const r = bill({ id: 'R1' });
      const findings = reconcile({
         register: [r],
         portal: [onPortal(r, 'P1')],
         nextPortal: [],
      });
      const f = findingFor(findings, 'R1');
      expect(f.kind).toBe('MATCHED');
      expect(f.creditClaimable).toBe(1800);
      expect(f.creditAtRisk).toBe(0);
   });

   it('matches through invoice formatting differences', () => {
      const r = bill({ id: 'R1', invoiceNo: 'inv/26-27/01001' });
      const p = onPortal(bill({ id: 'X', invoiceNo: 'INV-1001' }), 'P1');
      expect(kindOf(run([r], [p]), 'R1'))
         .toBe('MATCHED');
   });

   it('matches a slipped digit when amounts and date agree', () => {
      const r = bill({ id: 'R1', invoiceNo: '4471' });
      const p = onPortal(bill({ id: 'X', invoiceNo: '4417' }), 'P1');
      // two edits on four digits is too far even with the date bonus
      expect(kindOf(run([r], [p]), 'R1'))
         .toBe('MISSING_IN_2B');
      const near = onPortal(bill({ id: 'X', invoiceNo: '4472' }), 'P2');
      expect(
         kindOf(run([r], [near]), 'R1'),
      ).toBe('MATCHED_FUZZY');
   });

   it('ties a mistyped GSTIN to the supplier it meant', () => {
      const r = bill({ id: 'R1', gstin: '27AAPFX0939F1ZV' });
      const p = onPortal(bill({ id: 'X' }), 'P1');
      const f = findingFor(
         run([r], [p]),
         'R1',
      );
      expect(f.kind).toBe('GSTIN_TYPO');
      expect(f.action).toBe('FIX_GSTIN');
      expect(f.creditClaimable).toBe(1800);
   });

   it('flags the wrong tax head', () => {
      const r = bill({ id: 'R1', tax: interstate(10_000) });
      const p = onPortal(bill({ id: 'X', tax: local(10_000) }), 'P1');
      expect(kindOf(run([r], [p]), 'R1'))
         .toBe('TAX_HEAD_MISMATCH');
   });

   it('claims the lower amount on a value mismatch', () => {
      const r = bill({ id: 'R1', tax: local(12_000) });
      const p = onPortal(bill({ id: 'X', tax: local(10_000) }), 'P1');
      const f = findingFor(
         run([r], [p]),
         'R1',
      );
      expect(f.kind).toBe('VALUE_MISMATCH');
      expect(f.creditClaimable).toBe(1800);
      expect(f.creditAtRisk).toBe(360);
   });

   it('defers a bill the supplier filed next month', () => {
      const r = bill({ id: 'R1' });
      const n: Bill = {
         ...onPortal(r, 'N1'),
         source: 'gstr2b-next',
         period: '112026',
      };
      const f = findingFor(
         reconcile({ register: [r], portal: [], nextPortal: [n] }),
         'R1',
      );
      expect(f.kind).toBe('NEXT_PERIOD');
      expect(f.creditClaimable).toBe(0);
      expect(f.creditDeferred).toBe(1800);
   });

   it('chases a supplier who has not filed', () => {
      const f = findingFor(
         run([bill({ id: 'R1' })], []),
         'R1',
      );
      expect(f.kind).toBe('MISSING_IN_2B');
      expect(f.action).toBe('CHASE_SUPPLIER');
      expect(f.creditAtRisk).toBe(1800);
   });

   it('asks to verify a 2B bill that was never booked', () => {
      const p = onPortal(bill({ id: 'X' }), 'P1');
      const f = findingFor(run([], [p]), 'P1');
      expect(f.kind).toBe('MISSING_IN_BOOKS');
      expect(f.registerId).toBeNull();
   });

   it('catches a bill booked twice', () => {
      const r = bill({ id: 'R1' });
      const copy = bill({ id: 'R2', invoiceNo: 'inv 1001' });
      const findings = reconcile({
         register: [r, copy],
         portal: [onPortal(r, 'P1')],
         nextPortal: [],
      });
      expect(kindOf(findings, 'R1')).toBe('MATCHED');
      const dup = findingFor(findings, 'R2');
      expect(dup.kind).toBe('DUPLICATE_IN_BOOKS');
      expect(dup.creditAtRisk).toBe(1800);
   });

   it('does not claim credit 2B marks unavailable', () => {
      const r = bill({ id: 'R1' });
      const p = { ...onPortal(r, 'P1'), itcAvailable: false };
      const f = findingFor(run([r], [p]), 'R1');
      expect(f.kind).toBe('ITC_BLOCKED');
      expect(f.creditClaimable).toBe(0);
      expect(f.creditAtRisk).toBe(1800);
   });
});

describe('reconcile — ordering and safety', () => {
   it('prefers an exact pair over a fuzzy one for the same portal bill', () => {
      const exact = bill({ id: 'R1', invoiceNo: '5001' });
      const near = bill({ id: 'R2', invoiceNo: '5002' });
      const p = onPortal(exact, 'P1');
      const findings = run([near, exact], [p]);
      expect(kindOf(findings, 'R1')).toBe('MATCHED');
      expect(kindOf(findings, 'R2')).toBe('MISSING_IN_2B');
   });

   it('never pairs across suppliers on invoice number alone', () => {
      const r = bill({ id: 'R1', gstin: SUPPLIER_B });
      const p = onPortal(bill({ id: 'X' }), 'P1');
      const findings = run([r], [p]);
      expect(kindOf(findings, 'R1')).toBe('MISSING_IN_2B');
      expect(kindOf(findings, 'P1')).toBe('MISSING_IN_BOOKS');
   });

   it('treats same number, different amounts as two bills', () => {
      const a = bill({ id: 'R1' });
      const b = bill({ id: 'R2', tax: local(20_000) });
      expect(splitDuplicates([a, b]).duplicates).toHaveLength(0);
   });

   it('is deterministic', () => {
      const register = [
         bill({ id: 'R1' }),
         bill({ id: 'R2', invoiceNo: '77' }),
      ];
      const portal = [onPortal(register[0] as never, 'P1')];
      const input = { register, portal, nextPortal: [] };
      expect(reconcile(input)).toEqual(reconcile(input));
   });
});

describe('summarise', () => {
   it('rolls up credit and the naive over-claim', () => {
      const matched = bill({ id: 'R1' });
      const missing = bill({
         id: 'R2',
         invoiceNo: '2002',
         gstin: SUPPLIER_B,
         tax: interstate(5_000),
      });
      const register = [matched, missing];
      const portal = [onPortal(matched, 'P1')];
      const findings = reconcile({ register, portal, nextPortal: [] });
      const s = summarise(findings, register, portal);
      const booked = creditOf(matched.tax) + creditOf(missing.tax);
      expect(s.creditInBooks).toBe(booked);
      expect(s.creditIn2B).toBe(1800);
      expect(s.creditClaimable).toBe(1800);
      expect(s.creditAtRisk).toBe(900);
      expect(s.overClaimIfFromBooks).toBe(900);
      expect(s.suppliersToChase).toBe(1);
      expect(s.counts.MATCHED).toBe(1);
      expect(s.counts.MISSING_IN_2B).toBe(1);
      expect(SUPPLIER_A).not.toBe(SUPPLIER_B);
   });
});
