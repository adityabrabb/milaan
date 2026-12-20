/**
 * GSTR-3B and supplier follow-up tests: set-off order, the draft's
 * tables and checks, the chase ladder and both message languages.
 */
import { describe, expect, it } from 'vitest';
import { planFollowUps, stageFor } from '@/domain/chase/followups';
import { followUpMessage } from '@/domain/chase/messages';
import { reconcile } from '@/domain/recon/reconcile';
import { draftGstr3b } from '@/domain/returns/gstr3b';
import { setOff } from '@/domain/returns/setoff';
import { SUPPLIER_B, bill, interstate, local, onPortal } from './fixtures';

const NO_TAX = { igst: 0, cgst: 0, sgst: 0, cess: 0 };

describe('setOff', () => {
   it('uses IGST credit on IGST, then CGST, then SGST', () => {
      const r = setOff(
         { igst: 100, cgst: 50, sgst: 50, cess: 0 },
         { ...NO_TAX, igst: 180 },
      );
      expect(r.creditUsed.igst).toBe(180);
      expect(r.cashPayable).toEqual({ igst: 0, cgst: 0, sgst: 20, cess: 0 });
      expect(r.carryForward.igst).toBe(0);
   });

   it('never crosses CGST and SGST', () => {
      const r = setOff(
         { ...NO_TAX, sgst: 100 },
         { ...NO_TAX, cgst: 100 },
      );
      expect(r.cashPayable.sgst).toBe(100);
      expect(r.carryForward.cgst).toBe(100);
   });

   it('lets CGST and SGST credit pay IGST', () => {
      const r = setOff(
         { ...NO_TAX, igst: 100 },
         { ...NO_TAX, cgst: 60, sgst: 60 },
      );
      expect(r.cashPayable.igst).toBe(0);
      expect(r.carryForward).toEqual({ igst: 0, cgst: 0, sgst: 20, cess: 0 });
   });

   it('keeps cess apart', () => {
      const r = setOff({ ...NO_TAX, cess: 30 }, { ...NO_TAX, igst: 100 });
      expect(r.cashPayable.cess).toBe(30);
      expect(r.carryForward.igst).toBe(100);
   });
});

describe('draftGstr3b', () => {
   const matched = bill({ id: 'R1' });
   const missing = bill({ id: 'R2', invoiceNo: '9001', tax: local(5_000) });
   const blocked = bill({
      id: 'R3',
      invoiceNo: '9002',
      gstin: SUPPLIER_B,
      tax: interstate(2_000),
   });
   const portal = [
      onPortal(matched, 'P1'),
      { ...onPortal(blocked, 'P3'), itcAvailable: false },
   ];
   const findings = reconcile({
      register: [matched, missing, blocked],
      portal,
      nextPortal: [],
   });
   const outward = {
      taxable: 50_000,
      tax: { igst: 0, cgst: 4_500, sgst: 4_500, cess: 0 },
   };

   it('claims only 2B-backed credit and pays the rest in cash', () => {
      const d = draftGstr3b('102026', findings, portal, outward, '2026-11-10');
      expect(d.itcAvailable).toEqual({ ...NO_TAX, cgst: 900, sgst: 900 });
      expect(d.itcIneligible.igst).toBe(360);
      expect(d.cashTotal).toBe(7_200);
      expect(d.dueDate).toBe('2026-11-20');
      expect(d.daysLeft).toBe(10);
      expect(d.canFile).toBe(true);
   });

   it('warns on missing bills and when late', () => {
      const d = draftGstr3b('102026', findings, portal, outward, '2026-11-25');
      const byId = Object.fromEntries(d.checks.map((c) => [c.id, c.status]));
      expect(byId.missing).toBe('warn');
      expect(byId.deadline).toBe('warn');
   });

   it('blocks filing while a duplicate is booked', () => {
      const dup = bill({ id: 'R9', invoiceNo: 'inv-1001' });
      const withDup = reconcile({
         register: [matched, dup],
         portal: [onPortal(matched, 'P1')],
         nextPortal: [],
      });
      expect(draftGstr3b('102026', withDup, portal, outward, '2026-11-10').canFile)
         .toBe(false);
   });
});

describe('follow-ups', () => {
   const a1 = bill({ id: 'R1', invoiceNo: '101' });
   const a2 = bill({ id: 'R2', invoiceNo: '102', tax: local(20_000) });
   const b1 = bill({ id: 'R3', invoiceNo: '201', gstin: SUPPLIER_B });
   const findings = reconcile({
      register: [a1, a2, b1],
      portal: [],
      nextPortal: [],
   });

   it('groups by supplier, largest exposure first', () => {
      const plan = planFollowUps(findings, {});
      expect(plan).toHaveLength(2);
      expect(plan[0]?.bills).toHaveLength(2);
      expect(plan[0]?.creditAtRisk).toBe(5_400);
      expect(plan[0]?.stage).toBe('ask');
   });

   it('escalates with each earlier message and stops at the top rung', () => {
      expect(stageFor(0)).toBe('ask');
      expect(stageFor(1)).toBe('remind');
      expect(stageFor(2)).toBe('hold-payment');
      expect(stageFor(9)).toBe('hold-payment');
   });

   it('skips suppliers with nothing at risk', () => {
      const clean = reconcile({
         register: [a1],
         portal: [onPortal(a1, 'P1')],
         nextPortal: [],
      });
      expect(planFollowUps(clean, {})).toHaveLength(0);
   });

   it('writes both languages with the amount and invoices', () => {
      const [first] = planFollowUps(findings, { [a1.gstin]: 2 });
      if (!first) throw new Error('no follow-up');
      const msg = followUpMessage(first, {
         businessName: 'Demo Kirana Mart',
         period: '102026',
         fileBy: '2026-11-11',
      });
      expect(msg.en).toContain('101');
      expect(msg.en).toContain('₹5,400');
      expect(msg.en).toContain('hold the GST portion');
      expect(msg.hi).toContain('नमस्ते');
      expect(msg.en).toContain('11 Nov 2026');
      expect(msg.hi).toContain('2026');
   });
});
