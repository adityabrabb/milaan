/**
 * Supplier reply tests: reading replies in English, Hindi and
 * Hinglish, checking a model's reading, and what a reply does to the
 * next reminder.
 */
import { describe, expect, it } from 'vitest';
import {
   checkReading,
   promisedDate,
   readReplyByRules,
} from '@/domain/chase/replies';
import { runMonth, type PipelineDeps } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { holdUntil, keepReply, replyHolds } from '@/firm/replies';
import { demoWorkspace } from '@/firm/seed';
import type { Proposal, SupplierReply, Workspace } from '@/firm/types';
import { pendingFor } from '@/lib/journey';

const TODAY = '2026-12-04';
const NOW = new Date('2026-12-04T06:30:00Z');
const CTX = { today: TODAY, invoices: ['JFF-1385', 'JFF-1388'] };
const HUMAN = { kind: 'human' as const, name: 'owner' };
const deps: PipelineDeps = {
   now: () => NOW,
   intel: null,
   sleep: async () => undefined,
};

/**
 * Purpose: the supplier a follow-up proposal is for.
 */
function supplierOf(p: Proposal): string {
   return p.payload.kind === 'SEND_FOLLOWUP'
      ? p.payload.followUp.supplierGstin
      : '';
}

/**
 * Purpose: a reply as the firm keeps it.
 */
function reply(over: Partial<SupplierReply>, gstin = 'X'): SupplierReply {
   return {
      intent: 'unclear',
      promisedBy: null,
      invoices: [],
      note: '',
      id: 'r1',
      period: '112026',
      supplierGstin: gstin,
      text: '',
      receivedAt: NOW.toISOString(),
      readBy: 'rules',
      ...over,
   };
}

describe('reading replies', () => {
   it('reads a Hinglish promise with its date', () => {
      const r = readReplyByRules(
         'Ji sir, JFF-1385 hum 10 tareekh tak GSTR-1 mein daal denge.',
         CTX,
      );
      expect(r.intent).toBe('will_file');
      expect(r.promisedBy).toBe('2026-12-10');
      expect(r.invoices).toEqual(['JFF-1385']);
   });

   it('reads "already filed" and a dispute', () => {
      expect(
         readReplyByRules('Done sir, kal upload kar diya.', CTX).intent,
      ).toBe('filed');
      expect(
         readReplyByRules('Sir JFF 1388 hamara bill nahi hai.', CTX),
      ).toMatchObject({ intent: 'disputes', invoices: ['JFF-1388'] });
      expect(readReplyByRules('यह बिल हमारा नहीं है', CTX).intent).toBe(
         'disputes',
      );
   });

   it('reads the dates suppliers write', () => {
      expect(promisedDate('will file by 12/12', TODAY)).toBe('2026-12-12');
      expect(promisedDate('by 3rd Jan', TODAY)).toBe('2027-01-03');
      expect(promisedDate('kal kar denge', TODAY)).toBe('2026-12-05');
      expect(promisedDate('2 tarikh tak', TODAY)).toBe('2027-01-02');
      expect(promisedDate('next week', TODAY)).toBe('2026-12-11');
      expect(promisedDate('sorry for delay', TODAY)).toBeNull();
   });

   it('keeps only what checks out from a model', () => {
      const r = checkReading(
         {
            intent: 'will_file',
            promisedBy: '2027-09-01',
            invoices: ['JFF-1385', 'SOMEONE-ELSE'],
            note: 'Promises to file.',
         },
         'we will file',
         CTX,
      );
      expect(r.promisedBy).toBeNull(); // too far out
      expect(r.invoices).toEqual(['JFF-1385']);
      expect(checkReading({ intent: 'pay_now' }, '', CTX).intent).toBe(
         'unclear',
      );
   });
});

describe('what a reply does', () => {
   it('holds reminders until the promise, or for the owner', () => {
      expect(
         holdUntil(reply({ intent: 'will_file', promisedBy: '2026-12-10' })),
      ).toBe('2026-12-11');
      expect(holdUntil(reply({ intent: 'filed' }))).toBe('2026-12-07');
      expect(holdUntil(reply({ intent: 'disputes' }))).toBe('owner');
      expect(
         holdUntil(reply({ intent: 'disputes', overruled: true })),
      ).toBeNull();
      expect(holdUntil(reply({ intent: 'unclear' }))).toBeNull();
   });

   it('withdraws a waiting reminder and skips the supplier', async () => {
      const ws: Workspace = demoWorkspace(NOW);
      await runMonth(ws, deps, 'test');
      const first = pendingFor(ws, 'suppliers')[0];
      if (!first) throw new Error('no follow-up');
      const gstin = supplierOf(first);
      const withdrawn = keepReply(
         ws,
         reply({ intent: 'disputes', period: ws.period }, gstin),
      );
      expect(withdrawn).toBe(1);
      expect(replyHolds(ws, gstin, TODAY)).toBe(true);
      for (const p of pendingFor(ws, 'suppliers')) {
         decide(ws, p.id, 'approve', HUMAN, null, NOW);
      }
      const later = new Date('2026-12-08T06:30:00Z');
      await runMonth(ws, { ...deps, now: () => later }, 'test', true);
      const reminded = pendingFor(ws, 'suppliers').map(supplierOf);
      expect(reminded.length).toBeGreaterThan(0);
      expect(reminded).not.toContain(gstin);
   });
});
