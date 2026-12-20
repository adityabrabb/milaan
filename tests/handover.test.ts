/**
 * Sending and filing tests: nothing leaves a demo, a live client's email
 * goes once, the owner's own sends count only when they say so, and a
 * return is filed only with the portal's reference.
 */
import { describe, expect, it } from 'vitest';
import { toGstr3bJson } from '@/domain/returns/gstr3bJson';
import {
   deliverQueued,
   markSent,
   ownerLink,
   toSendByOwner,
   type Mail,
} from '@/firm/delivery';
import {
   approvedReturn,
   filingFor,
   isFiled,
   recordFiling,
   withdrawFiling,
} from '@/firm/filing';
import { replaceInputs } from '@/firm/inputs';
import { runMonth } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace, sampleWorkspace } from '@/firm/seed';
import type { InputSource, Workspace } from '@/firm/types';
import type { FetchFn } from '@/integrations/http';
import { resendMailer } from '@/integrations/resend';
import { buildJourney } from '@/lib/journey';

const NOW = new Date('2026-12-04T06:30:00Z');
const HUMAN = { kind: 'human' as const, name: 'owner' };
const AGENT = { kind: 'agent' as const, name: 'mcp:test' };
const ARN = 'AA271126123456X';
const deps = { now: () => NOW, intel: null, canEmail: true };

/**
 * Purpose: the demo month as if it were a live client's own files, with
 * one contact for every supplier.
 */
function liveWorkspace(contact: { email?: string; phone?: string }): Workspace {
   const ws = demoWorkspace(NOW);
   ws.mode = 'live';
   ws.syntheticGstins = [];
   for (const profile of Object.values(ws.suppliers)) {
      profile.email = contact.email ?? null;
      profile.phone = contact.phone ?? null;
   }
   return ws;
}

/**
 * Purpose: approve the first pending follow-up whose supplier has a
 * contact (or any, when none is asked for).
 */
function approveMessage(ws: Workspace, channel: string) {
   const p = ws.proposals.find(
      (x) =>
         x.status === 'pending' &&
         x.payload.kind === 'SEND_FOLLOWUP' &&
         x.payload.followUp.channel === channel,
   );
   if (p?.payload.kind !== 'SEND_FOLLOWUP') throw new Error(`no ${channel}`);
   decide(ws, p.id, 'approve', HUMAN, null, NOW);
   return { proposal: p, gstin: p.payload.followUp.supplierGstin };
}

/**
 * Purpose: fix the books, then approve the return.
 */
async function approveReturn(ws: Workspace) {
   for (const kind of ['FIX_BOOKS', 'FILE_GSTR3B']) {
      await runMonth(ws, deps, 'test', true);
      const p = ws.proposals.find(
         (x) => x.kind === kind && x.status === 'pending',
      );
      if (!p) throw new Error(`no ${kind}`);
      decide(ws, p.id, 'approve', HUMAN, null, NOW);
   }
}

describe('sending', () => {
   it('never emails from a demo or sample shop', async () => {
      const mails: Mail[] = [];
      const mailer = async (mail: Mail) => {
         mails.push(mail);
         return 'id';
      };
      const business = {
         legalName: 'Sample',
         gstin: '27AAQFK8812D1Z4',
         stateCode: '27',
      };
      for (const ws of [demoWorkspace(NOW), sampleWorkspace(business, NOW)]) {
         for (const p of Object.values(ws.suppliers)) p.email = 'real@shop.in';
         await runMonth(ws, deps, 'test');
         approveMessage(ws, 'email');
         await deliverQueued(ws, mailer, NOW);
         expect(ws.outbox[0]?.delivery).toBe('simulated');
      }
      expect(mails).toHaveLength(0);
   });

   it('emails a live client’s supplier once, then counts the ask', async () => {
      const ws = liveWorkspace({ email: 'ac@shop.in', phone: '9876543210' });
      await runMonth(ws, deps, 'test');
      // ----- The server can email, so email wins over the phone.
      const { gstin, proposal } = approveMessage(ws, 'email');
      expect(ws.timesAsked[gstin]).toBeUndefined();
      const mails: Mail[] = [];
      const mailer = async (mail: Mail) => {
         mails.push(mail);
         return 'mail-1';
      };
      await deliverQueued(ws, mailer, NOW);
      await deliverQueued(ws, mailer, NOW);
      expect(mails).toHaveLength(1);
      expect(mails[0]?.to).toBe('ac@shop.in');
      expect(ws.outbox[0]?.delivery).toBe('emailed');
      expect(ws.timesAsked[gstin]).toBe(1);
      expect(proposal.result).toContain('Emailed to ac@shop.in');
   });

   it('hands a failed email to the owner, uncounted until they send it', async () => {
      const ws = liveWorkspace({ email: 'ac@shop.in' });
      await runMonth(ws, deps, 'test');
      const { gstin } = approveMessage(ws, 'email');
      await deliverQueued(
         ws,
         async () => {
            throw new Error('mail service down');
         },
         NOW,
      );
      const waiting = toSendByOwner(ws)[0];
      expect(waiting?.problem).toContain('mail service down');
      expect(ws.timesAsked[gstin]).toBeUndefined();
      expect(() => markSent(ws, waiting?.id ?? '', AGENT, NOW)).toThrow(
         'Only a person',
      );
      markSent(ws, waiting?.id ?? '', HUMAN, NOW);
      expect(ws.timesAsked[gstin]).toBe(1);
      expect(toSendByOwner(ws)).toHaveLength(0);
   });

   it('opens the owner’s WhatsApp with the message filled in', async () => {
      const ws = liveWorkspace({ phone: '+91 98765-43210' });
      await runMonth(ws, deps, 'test');
      approveMessage(ws, 'whatsapp');
      const message = toSendByOwner(ws)[0];
      if (!message) throw new Error('nothing to send');
      const link = new URL(ownerLink(message));
      expect(link.origin + link.pathname).toBe('https://wa.me/919876543210');
      expect(link.searchParams.get('text')).toBe(message.body);
   });

   it('retries Resend with the same key, so a lost answer is safe', async () => {
      const keys: string[] = [];
      const fetchFn = (async (_url: string, init: RequestInit) => {
         keys.push(new Headers(init.headers).get('Idempotency-Key') ?? '');
         return keys.length === 1
            ? new Response('busy', { status: 503 })
            : new Response(JSON.stringify({ id: 'm-9' }));
      }) as unknown as FetchFn;
      const send = resendMailer('key', 'gst@shop.in', fetchFn);
      const mail = { to: 'a@b.in', subject: 's', text: 't', key: 'M-1' };
      expect(await send(mail)).toBe('m-9');
      expect(keys).toEqual(['M-1', 'M-1']);
   });
});

describe('filing', () => {
   it('is filed only once the portal’s reference is in', async () => {
      const ws = liveWorkspace({});
      await approveReturn(ws);
      const filing = filingFor(ws, ws.period);
      expect(filing && isFiled(filing)).toBe(false);
      const before = ws.reversals?.length ?? 0;
      const run = ws.runs[0];
      if (!run?.summary || !run.draft) throw new Error('no run');
      const step = buildJourney(ws, run.summary, run.draft)[3];
      expect(step?.state).toBe('yours');
      expect(() => recordFiling(ws, ws.period, 'done', HUMAN, NOW)).toThrow(
         'ARN',
      );
      expect(() => recordFiling(ws, ws.period, ARN, AGENT, NOW)).toThrow(
         'Only a person',
      );
      recordFiling(ws, ws.period, ` ${ARN.toLowerCase()} `, HUMAN, NOW);
      expect(filingFor(ws, ws.period)?.reference).toBe(ARN);
      expect(buildJourney(ws, run.summary, run.draft)[3]?.state).toBe('done');
      // ----- Rule 37 is kept now that the return really went in.
      expect(ws.reversals?.length ?? 0).toBeGreaterThanOrEqual(before);
      expect(() => withdrawFiling(ws, ws.period, HUMAN, NOW)).toThrow(
         'No approved return',
      );
   });

   it('can be taken back before filing, and asks for a new yes', async () => {
      const ws = liveWorkspace({});
      await approveReturn(ws);
      withdrawFiling(ws, ws.period, HUMAN, NOW);
      expect(filingFor(ws, ws.period)).toBeNull();
      await runMonth(ws, deps, 'test', true);
      const again = ws.proposals.filter(
         (p) => p.kind === 'FILE_GSTR3B' && p.status === 'pending',
      );
      expect(again).toHaveLength(1);
   });

   it('writes the approved figures in the offline tool’s layout', async () => {
      const ws = liveWorkspace({});
      await approveReturn(ws);
      const approved = approvedReturn(ws, ws.period);
      if (!approved) throw new Error('nothing approved');
      const draft = approved.payload.draft;
      const json = JSON.parse(toGstr3bJson(draft, ws.business.gstin));
      expect(json.ret_period).toBe('112026');
      expect(json.sup_details.osup_det.txval).toBe(draft.outward.taxable);
      const { itc_avl, itc_rev, itc_net } = json.itc_elg;
      const sum = (rows: { iamt: number }[]) =>
         rows.reduce((s, r) => s + r.iamt, 0);
      expect(itc_net.iamt).toBeCloseTo(sum(itc_avl) - sum(itc_rev), 2);
      expect(itc_net.iamt).toBeCloseTo(draft.itcNet.igst, 2);
   });
});

describe('a sample client’s own files', () => {
   const source = (kind: InputSource['kind']): InputSource => ({
      kind,
      name: kind,
      rows: 1,
      at: NOW.toISOString(),
      notes: [],
   });

   it('goes live only when all three are in, and drops the sample', () => {
      const ws = sampleWorkspace(
         {
            legalName: 'Shop',
            gstin: '27AAQFK8812D1Z4',
            stateCode: '27',
            filing: 'quarterly',
         },
         NOW,
      );
      expect(ws.filings).not.toHaveLength(0);
      replaceInputs(ws, { register: [], sources: [source('register')] }, NOW);
      replaceInputs(ws, { portal: [], sources: [source('gstr2b')] }, NOW);
      expect(ws.mode).toBe('sample');
      replaceInputs(ws, { sources: [source('sales')] }, NOW);
      expect(ws.mode).toBe('live');
      expect(ws.filings).toHaveLength(0);
      expect(ws.inputs.nextPortal).toHaveLength(0);
      expect(ws.suppliers).toEqual({});
   });

   it('never turns a demo shop live', () => {
      const ws = demoWorkspace(NOW);
      const sources = (['register', 'gstr2b', 'sales'] as const).map(source);
      replaceInputs(ws, { sources }, NOW);
      expect(ws.mode).toBe('demo');
   });
});
