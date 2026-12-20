/**
 * Integration tests: the outside-service clients against recorded reply
 * shapes (no network), the photo checks, and the due-date watcher in
 * the month loop.
 */
import { describe, expect, it } from 'vitest';
import { gstinCheckChar } from '@/domain/gst/gstin';
import { runMonth } from '@/firm/pipeline';
import { demoWorkspace } from '@/firm/seed';
import { billFromReading } from '@/ingest/photo';
import { crustdataLookup } from '@/integrations/crustdata';
import type { FetchFn } from '@/integrations/http';
import { checkDueDate, findContact } from '@/integrations/olostep';

const NOW = new Date('2026-12-04T06:30:00Z');
const noSleep = async () => undefined;

/**
 * Purpose: a fetch that records the request and answers with a body.
 */
function fakeFetch(body: unknown, status = 200) {
   const calls: { url: string; init: RequestInit }[] = [];
   const fn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify(body), { status });
   }) as unknown as FetchFn;
   return { fn, calls };
}

/**
 * Purpose: a GSTIN with a correct check character.
 */
function validGstin(body: string): string {
   return body + gstinCheckChar(body);
}

describe('Crustdata', () => {
   it('reads a confident Indian match and sends the documented request', async () => {
      const { fn, calls } = fakeFetch([
         {
            matched_on: 'Jyoti Foods',
            match_type: 'name',
            matches: [
               {
                  confidence_score: 0.93,
                  company_data: {
                     basic_info: { website: 'https://jyotifoods.in' },
                     locations: { country: 'IND' },
                     funding: { contact_email: 'sales@jyotifoods.in' },
                  },
               },
            ],
         },
      ]);
      const hit = await crustdataLookup('k', 'Jyoti Foods', fn);
      expect(hit).toEqual({
         website: 'https://jyotifoods.in',
         email: 'sales@jyotifoods.in',
         phone: null,
         source: 'Crustdata',
      });
      const sent = JSON.parse(String(calls[0]?.init.body));
      expect(sent.names).toEqual(['Jyoti Foods']);
      const headers = calls[0]?.init.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer k');
      expect(headers['x-api-version']).toBe('2025-11-01');
   });

   it('drops weak or foreign matches and empty results', async () => {
      const weak = fakeFetch([
         {
            matches: [
               { confidence_score: 0.4, company_data: { basic_info: {} } },
            ],
         },
      ]);
      expect(await crustdataLookup('k', 'X', weak.fn)).toBeNull();
      const foreign = fakeFetch([
         {
            matches: [
               {
                  confidence_score: 1,
                  company_data: { locations: { country: 'USA' } },
               },
            ],
         },
      ]);
      expect(await crustdataLookup('k', 'X', foreign.fn)).toBeNull();
      expect(
         await crustdataLookup('k', 'X', fakeFetch([{ matches: [] }]).fn),
      ).toBeNull();
   });

   it('throws on an error status so the step can retry', async () => {
      const failing = fakeFetch({ error: { type: 'x' } }, 500);
      await expect(crustdataLookup('k', 'X', failing.fn)).rejects.toThrow(
         /500/,
      );
   });
});

describe('Olostep', () => {
   it('parses a stringified JSON answer and its source', async () => {
      const { fn } = fakeFetch({
         result: {
            json_content: JSON.stringify({
               email: 'NOT_FOUND',
               phone: '+91 98200 00000',
               website: '',
            }),
            sources: ['https://directory.example/jyoti'],
         },
      });
      const found = await findContact('k', 'Jyoti Foods', '27ABC', fn);
      expect(found).toEqual({
         email: null,
         phone: '+91 98200 00000',
         website: null,
         source: 'https://directory.example/jyoti',
      });
   });

   it('only reports an extension with a real date', async () => {
      const vague = fakeFetch({
         result: { json_content: '{"extended":"true","new_due_date":""}' },
      });
      expect(
         (await checkDueDate('k', 'Nov 2026', '2026-12-20', vague.fn)).extended,
      ).toBe(false);
      const real = fakeFetch({
         result: {
            json_content: '{"extended":true,"new_due_date":"2026-12-27"}',
            sources: ['https://cbic.gov.in/n'],
         },
      });
      const notice = await checkDueDate('k', 'Nov 2026', '2026-12-20', real.fn);
      expect(notice).toEqual({
         extended: true,
         dueDate: '2026-12-27',
         source: 'https://cbic.gov.in/n',
      });
   });
});

describe('bill photo', () => {
   const gstin = validGstin('27AAPFU0939F1Z');
   const reading = {
      supplierGstin: gstin.toLowerCase(),
      supplierName: 'Jyoti Foods',
      buyerGstin: '',
      invoiceNo: 'JFF-1401',
      invoiceDate: '14/11/2026',
      taxable: 1000,
      igst: 0,
      cgst: 25,
      sgst: 25,
      cess: 0,
      total: 1050,
   };

   it('books a reading that passes every check', () => {
      const { bill, problems } = billFromReading(reading, 'R-1');
      expect(problems).toEqual([]);
      expect(bill?.gstin).toBe(gstin);
      expect(bill?.date).toBe('2026-11-14');
      expect(bill?.period).toBe('112026');
   });

   it('refuses a misread GSTIN or a total that does not add up', () => {
      const bad = billFromReading(
         { ...reading, supplierGstin: '27AAPFU0939F1ZX', total: 1100 },
         'R-2',
      );
      expect(bad.bill).toBeNull();
      expect(bad.problems).toHaveLength(2);
   });
});

describe('due-date watcher in the loop', () => {
   it('moves the due date when an extension is found, once a day', async () => {
      const ws = demoWorkspace(NOW);
      let asked = 0;
      const watchDueDate = async () => {
         asked += 1;
         return { extended: true, dueDate: '2026-12-27', source: 'https://x' };
      };
      const deps = {
         now: () => NOW,
         intel: null,
         sleep: noSleep,
         watchDueDate,
      };
      const run = await runMonth(ws, deps, 'test');
      expect(run.draft?.dueDate).toBe('2026-12-27');
      await runMonth(ws, deps, 'test', true);
      expect(asked).toBe(1);
   });
});
