/**
 * Import tests: dates, GSTR-2B JSON layouts, register CSV header
 * variants and bad rows, and an export -> import -> reconcile round
 * trip that must score the same as reconciling the bills directly.
 */
import { describe, expect, it } from 'vitest';
import { reconcile } from '@/domain/recon/reconcile';
import { scoreFindings } from '@/eval/score';
import { parseIndianDate } from '@/ingest/dates';
import { toGstr2bJson, toRegisterCsv } from '@/ingest/export';
import { parseGstr2b } from '@/ingest/gstr2b';
import { parseRegisterCsv } from '@/ingest/register';
import { generateMonth } from '@/synth/generate';

describe('parseIndianDate', () => {
   it.each([
      ['05-10-2026', '2026-10-05'],
      ['5/10/2026', '2026-10-05'],
      ['05.10.26', '2026-10-05'],
      ['05-Oct-2026', '2026-10-05'],
      ['2026-10-05', '2026-10-05'],
   ])('reads %s', (raw, iso) => {
      expect(parseIndianDate(raw)).toBe(iso);
   });

   it.each(['31-02-2026', '13/13/2026', 'yesterday', ''])(
      'rejects %s',
      (raw) => {
         expect(parseIndianDate(raw)).toBeNull();
      },
   );
});

describe('parseGstr2b', () => {
   it('reads the portal layout', () => {
      const doc = {
         data: {
            gstin: '27aapfu0939f1zv',
            rtnprd: '102026',
            docdata: {
               b2b: [
                  {
                     ctin: '29AAGCB7383J1Z4',
                     trdnm: 'Blue Hill Foods',
                     inv: [
                        {
                           inum: 'BH/1001',
                           dt: '05-10-2026',
                           val: 11800,
                           itcavl: 'N',
                           txval: 10000,
                           igst: 1800,
                           cgst: 0,
                           sgst: 0,
                           cess: 0,
                        },
                     ],
                  },
               ],
               cdnr: [{ ctin: 'X' }],
            },
         },
      };
      const out = parseGstr2b(JSON.stringify(doc), 'gstr2b', 'P');
      expect(out.buyerGstin).toBe('27AAPFU0939F1ZV');
      expect(out.period).toBe('102026');
      expect(out.bills).toHaveLength(1);
      expect(out.bills[0]).toMatchObject({
         id: 'P-0001',
         invoiceNo: 'BH/1001',
         date: '2026-10-05',
         itcAvailable: false,
         tax: { taxable: 10000, igst: 1800 },
      });
      expect(out.warnings[0]).toContain('CDNR');
   });

   it('sums the older item layout without the data wrapper', () => {
      const doc = {
         docdata: {
            b2b: [
               {
                  ctin: '27AAPFU0939F1ZV',
                  inv: [
                     {
                        inum: '7',
                        idt: '01/10/2026',
                        val: 2360,
                        itms: [
                           { itm_det: { txval: 1000, camt: 90, samt: 90 } },
                           { itm_det: { txval: 1000, camt: 90, samt: 90 } },
                        ],
                     },
                  ],
               },
            ],
         },
      };
      const [only] = parseGstr2b(doc, 'gstr2b', 'P').bills;
      expect(only?.tax).toEqual({
         taxable: 2000,
         igst: 0,
         cgst: 180,
         sgst: 180,
         cess: 0,
      });
      expect(only?.period).toBe('102026');
   });

   it('refuses a file with no B2B section', () => {
      expect(() => parseGstr2b('{"data":{}}', 'gstr2b', 'P')).toThrow(/B2B/);
   });
});

describe('parseRegisterCsv', () => {
   it('maps Tally-style headers and Indian number formats', () => {
      const csv =
         'GSTIN/UIN,Party Name,Bill No,Bill Date,Taxable Amount,' +
         'Central Tax,State Tax\n' +
         '27AAPFU0939F1ZV,"Shree Traders, Pune",A-12,05/10/2026,' +
         '"1,00,000.00","9,000","9,000"\n';
      const out = parseRegisterCsv(csv);
      expect(out.errors).toEqual([]);
      expect(out.bills[0]).toMatchObject({
         id: 'R-0001',
         supplierName: 'Shree Traders, Pune',
         invoiceNo: 'A-12',
         period: '102026',
         value: 118000,
         tax: { taxable: 100000, cgst: 9000, sgst: 9000, igst: 0 },
      });
   });

   it('skips bad rows with their row number and warns on bad GSTINs', () => {
      const csv =
         'GSTIN,Invoice No,Invoice Date,Taxable Value,IGST\n' +
         '27AAPFU0939F1ZV,1,05-10-2026,100,18\n' +
         '27AAPFU0939F1ZV,2,someday,100,18\n' +
         '27AAPFX0939F1ZV,3,05-10-2026,100,18\n';
      const out = parseRegisterCsv(csv);
      expect(out.bills).toHaveLength(2);
      expect(out.errors).toEqual([
         { row: 3, message: 'Unreadable date "someday".' },
      ]);
      expect(out.warnings[0]).toContain('Row 4');
   });

   it('names missing columns', () => {
      expect(() => parseRegisterCsv('Name,Amount\nA,1\n')).toThrow(/gstin/);
   });
});

describe('round trip', () => {
   it('reconciles exported files exactly like the original bills', () => {
      const month = generateMonth({
         seed: 11,
         period: '102026',
         bills: 200,
         suppliers: 25,
         mode: 'hard',
      });
      const gstin = month.business.gstin;
      const register = parseRegisterCsv(toRegisterCsv(month.register)).bills;
      const portal = parseGstr2b(
         toGstr2bJson(month.portal, gstin, month.period),
         'gstr2b',
         'P',
      ).bills;
      const nextPortal = parseGstr2b(
         toGstr2bJson(month.nextPortal, gstin, '112026'),
         'gstr2b-next',
         'N',
      ).bills;
      // ----- Imported ids are positional: map the truth onto them.
      const rename = new Map<string, string>();
      month.register.forEach((b, i) => rename.set(b.id, register[i]?.id ?? ''));
      const portalOrder = [...groupedBySupplier(month.portal)];
      portalOrder.forEach((b, i) => rename.set(b.id, portal[i]?.id ?? ''));
      const truth = Object.fromEntries(
         Object.entries(month.truth).map(([id, t]) => [rename.get(id), t]),
      );
      const score = scoreFindings(
         reconcile({ register, portal, nextPortal }),
         truth,
      );
      const direct = scoreFindings(reconcile(month), month.truth);
      expect(score.accuracy).toBe(direct.accuracy);
      expect(score.creditAtRiskFound).toBe(direct.creditAtRiskFound);
   });
});

/**
 * Purpose: bills in the order the 2B export writes them (grouped by
 * supplier, first appearance first).
 */
function groupedBySupplier<T extends { gstin: string }>(bills: T[]): T[] {
   const groups = new Map<string, T[]>();
   for (const b of bills)
      groups.set(b.gstin, [...(groups.get(b.gstin) ?? []), b]);
   return [...groups.values()].flat();
}
