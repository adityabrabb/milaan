/**
 * Inbox tests: bills that arrive by themselves are booked once, only if
 * they are this business's, and never undo what the owner fixed.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ReadBill } from '@/integrations/gemini';
import { toGstr2bJson, toRegisterCsv } from '@/ingest/export';
import { demoWorkspace } from '@/firm/seed';
import { runMonth } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { takeRegister } from '@/firm/arrivals';
import { SUPPLIER_A, SUPPLIER_B, bill } from './fixtures';

const NOW = new Date('2026-12-04T06:30:00Z');
const SHOPS = ['29AAACS1234K1ZD', '07AAAFR5678L1ZO'];

let clients: typeof import('@/server/clients');
let store: typeof import('@/server/store');
let inbox: typeof import('@/server/inbox');
let route: typeof import('@/app/api/inbox/route');
let shop = '';
let client = { id: '', code: '' };

beforeAll(async () => {
   process.env.MILAAN_DATA_DIR = mkdtempSync(
      path.join(tmpdir(), 'milaan-inbox-'),
   );
   delete process.env.GEMINI_API_KEY;
   clients = await import('@/server/clients');
   store = await import('@/server/store');
   inbox = await import('@/server/inbox');
   route = await import('@/app/api/inbox/route');
   shop = SHOPS[0] ?? '';
   client = await clients.registerClient(
      { legalName: 'Sharma Hardware', gstin: shop, sample: false },
      NOW,
   );
});

beforeEach(async () => {
   const { emptyWorkspace } = await import('@/firm/seed');
   const business = {
      legalName: 'Sharma Hardware',
      gstin: shop,
      stateCode: '29',
   };
   await store.saveWorkspace(client.id, emptyWorkspace(business, NOW));
});

/**
 * Purpose: a reading of a bill made out to the shop.
 */
function reading(over: Partial<ReadBill> = {}): ReadBill {
   return {
      supplierGstin: SUPPLIER_A,
      supplierName: 'Shree Traders',
      buyerGstin: shop,
      invoiceNo: 'ST/101',
      invoiceDate: '14/11/2026',
      taxable: 1000,
      igst: 180,
      cgst: 0,
      sgst: 0,
      cess: 0,
      total: 1180,
      ...over,
   };
}

const photo = (content: string) => ({
   name: 'bill.pdf',
   type: 'application/pdf',
   bytes: Buffer.from(content),
});

describe('inbox', () => {
   it('books a bill once, however often it is sent', async () => {
      let reads = 0;
      const reader = async () => {
         reads += 1;
         return reading();
      };
      const send = (content: string) =>
         inbox.receiveFile(client.id, photo(content), 'Gmail', reader);
      expect((await send('one')).status).toBe('added');
      // ----- The same file is not even read again.
      expect((await send('one')).status).toBe('known');
      expect(reads).toBe(1);
      // ----- Another scan of the same bill is read, not booked.
      expect((await send('two')).status).toBe('known');
      const ws = await store.loadWorkspace(client.id);
      expect(ws.inputs.register).toHaveLength(1);
      expect(ws.runs[0]?.trigger).toBe('inbox:Gmail');
   });

   it('refuses a bill made out to someone else, or to nobody', async () => {
      const send = (content: string, over: Partial<ReadBill>) =>
         inbox.receiveFile(client.id, photo(content), 'Gmail', async () =>
            reading(over),
         );
      const other = await send('a', { buyerGstin: SUPPLIER_B });
      expect(other.status).toBe('refused');
      expect(other.message).toContain(SUPPLIER_B);
      expect((await send('b', { buyerGstin: '' })).status).toBe('refused');
      const issued = await send('c', { supplierGstin: shop, buyerGstin: '' });
      expect(issued.message).toContain('you issued');
      const ws = await store.loadWorkspace(client.id);
      expect(ws.inputs.register).toHaveLength(0);
   });

   it('adds only the new rows of a register export', async () => {
      const first = [bill({ id: 'a', invoiceNo: 'INV-1' })];
      const both = [...first, bill({ id: 'b', invoiceNo: 'INV-2' })];
      const send = (rows: typeof both) =>
         inbox.receiveFile(
            client.id,
            {
               name: 'register.csv',
               type: 'text/csv',
               bytes: Buffer.from(toRegisterCsv(rows)),
            },
            'Tally',
         );
      expect((await send(first)).added).toBe(1);
      expect((await send(both)).added).toBe(1);
      const ws = await store.loadWorkspace(client.id);
      const ids = ws.inputs.register.map((b) => b.id);
      expect(new Set(ids).size).toBe(2);
   });

   it('does not bring back what an approved fix corrected', async () => {
      const ws = demoWorkspace(NOW);
      const csv = toRegisterCsv(ws.inputs.register);
      await runMonth(ws, { now: () => NOW, intel: null }, 'test');
      const fix = ws.proposals.find((p) => p.kind === 'FIX_BOOKS');
      if (!fix) throw new Error('no fix');
      decide(
         ws,
         fix.id,
         'approve',
         { kind: 'human', name: 'owner' },
         null,
         NOW,
      );
      const arrival = { name: 'register.csv', from: 'Tally' };
      expect(takeRegister(ws, csv, arrival, NOW).added).toBe(0);
   });

   it('never looks up or writes to suppliers from the sample files', async () => {
      const { emptyWorkspace } = await import('@/firm/seed');
      const ws = emptyWorkspace(
         { legalName: 'Shop', gstin: shop, stateCode: '29' },
         NOW,
      );
      expect(ws.mode).toBe('live');
      const sample = demoWorkspace(NOW).inputs.register;
      const arrival = { name: 'register.csv', from: 'Tally' };
      takeRegister(ws, toRegisterCsv(sample), arrival, NOW);
      const looked: string[] = [];
      const intel = {
         name: 'fake',
         lookup: async (gstin: string) => {
            looked.push(gstin);
            return { email: 'real@company.in' };
         },
      };
      const deps = { now: () => NOW, intel, canEmail: true };
      await runMonth(ws, deps, 'test');
      expect(looked).toEqual([]);
      const asks = ws.proposals.filter((p) => p.kind === 'SEND_FOLLOWUP');
      expect(asks.length).toBeGreaterThan(0);
      for (const ask of asks) {
         decide(
            ws,
            ask.id,
            'approve',
            { kind: 'human', name: 'owner' },
            null,
            NOW,
         );
      }
      expect(ws.outbox.every((m) => m.delivery === 'simulated')).toBe(true);
   });

   it('takes this or next month’s GSTR-2B, for this GSTIN only', async () => {
      const send = (gstin: string, period: string) =>
         inbox.receiveFile(
            client.id,
            {
               name: '2b.json',
               type: 'application/octet-stream',
               bytes: Buffer.from(
                  toGstr2bJson([bill({ id: 'p' })], gstin, period),
               ),
            },
            'script',
         );
      expect((await send(shop, '112026')).status).toBe('added');
      expect((await send(shop, '122026')).status).toBe('added');
      expect((await send(shop, '092026')).status).toBe('refused');
      expect((await send(SHOPS[1] ?? '', '112026')).status).toBe('refused');
      const ws = await store.loadWorkspace(client.id);
      expect(ws.period).toBe('112026');
      expect(ws.inputs.portal).toHaveLength(1);
      expect(ws.inputs.nextPortal).toHaveLength(1);
   });
});

describe('inbox endpoint', () => {
   /**
    * Purpose: one POST as a connector makes it.
    */
   function post(code: string, file: File | null): Promise<Response> {
      const form = new FormData();
      if (file) form.set('file', file);
      form.set('from', 'Gmail');
      return route.POST(
         new Request('http://localhost/api/inbox', {
            method: 'POST',
            headers: { 'x-milaan-code': code },
            body: form,
         }),
      );
   }

   it('opens only with a client’s code, never a demo’s', async () => {
      const file = new File(['x'], 'x.csv', { type: 'text/csv' });
      expect((await post('', file)).status).toBe(401);
      expect((await post('AAAA-AAAA-AAAA', file)).status).toBe(401);
      expect((await post(clients.newDemoSession(), file)).status).toBe(401);
   });

   it('takes a register and says what it did', async () => {
      const csv = toRegisterCsv([bill({ id: 'a' })]);
      const file = new File([csv], 'r.csv', { type: 'text/csv' });
      const answer = await post(client.code, file);
      expect(answer.status).toBe(200);
      expect(await answer.json()).toMatchObject({ status: 'added', added: 1 });
   });

   it('refuses a file it cannot make sense of, with the reason', async () => {
      const file = new File(['a,b\n1,2'], 'r.csv', { type: 'text/csv' });
      const answer = await post(client.code, file);
      expect(answer.status).toBe(422);
      expect((await answer.json()).message).toContain('Missing column');
   });

   it('keeps a bill for a later try when it cannot be read now', async () => {
      const file = new File(['%PDF'], 'b.pdf', { type: 'application/pdf' });
      const answer = await post(client.code, file);
      expect(answer.status).toBe(502);
      const ws = await store.loadWorkspace(client.id);
      expect(ws.arrived ?? []).toHaveLength(0);
   });
});
