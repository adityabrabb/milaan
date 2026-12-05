/**
 * GSTR-1 tests: sales sorted into B2B, B2CL and B2CS, the portal JSON,
 * the sales register import, and the totals feeding GSTR-3B 3.1(a).
 */
import { describe, expect, it } from 'vitest';
import { creditOf } from '@/domain/gst/money';
import {
   rateOf,
   summariseGstr1,
   toGstr1Json,
   type Sale,
} from '@/domain/returns/gstr1';
import { demoWorkspace } from '@/firm/seed';
import { parseSalesCsv } from '@/ingest/sales';

const SELLER = '27LIRPD2218R3ZE';

/**
 * Purpose: a sale at 18% to a buyer and state.
 */
function sale(
   n: number,
   buyerGstin: string,
   pos: string,
   taxable: number,
): Sale {
   const tax = taxable * 0.18;
   const inter = pos !== '27';
   return {
      id: `S-${n}`,
      buyerGstin,
      buyerName: 'Buyer',
      invoiceNo: `INV-${n}`,
      date: '2026-11-10',
      pos,
      value: taxable + tax,
      tax: {
         taxable,
         igst: inter ? tax : 0,
         cgst: inter ? 0 : tax / 2,
         sgst: inter ? 0 : tax / 2,
         cess: 0,
      },
   };
}

const SALES = [
   sale(1, '27AAACS1234K1ZH', '27', 50000),
   sale(2, '', '29', 150000), // to another state, over 1 lakh: B2CL
   sale(3, '', '29', 40000), // to another state, small: B2CS
   sale(4, '', '27', 10000),
   sale(5, '', '27', 20000),
];

describe('GSTR-1', () => {
   it('snaps to the real rate', () => {
      expect(
         rateOf({ taxable: 100, igst: 0, cgst: 2.5, sgst: 2.5, cess: 0 }),
      ).toBe(5);
   });

   it('puts each sale in its section and totals 3.1(a)', () => {
      const s = summariseGstr1(SALES, SELLER, '112026');
      const count = Object.fromEntries(
         s.sections.map((x) => [x.id, x.invoices]),
      );
      expect(count).toEqual({ b2b: 1, b2cl: 1, b2cs: 3 });
      expect(s.outward.taxable).toBe(270000);
      expect(creditOf(s.outward.tax)).toBe(48600);
      expect(s.warnings).toEqual([]);
   });

   it('writes the portal JSON, B2CS summed by state and rate', () => {
      const doc = JSON.parse(toGstr1Json(SALES, SELLER, '112026'));
      expect(doc.fp).toBe('112026');
      expect(doc.b2b[0].inv[0]).toMatchObject({
         inum: 'INV-1',
         idt: '10-11-2026',
         pos: '27',
         inv_typ: 'R',
      });
      expect(doc.b2cl[0].pos).toBe('29');
      const intra = doc.b2cs.find((r: { pos: string }) => r.pos === '27');
      expect(intra).toMatchObject({ sply_ty: 'INTRA', rt: 18, txval: 30000 });
   });

   it('reads a sales register, blank GSTIN as a buyer without one', () => {
      const csv =
         'Invoice No,Date,Customer GSTIN,Place of Supply,Taxable Value,' +
         'IGST,CGST,SGST\n' +
         'A-1,05/11/2026,27AAACS1234K1ZH,27-Maharashtra,1000,0,90,90\n' +
         'A-2,06/11/2026,,,500,0,45,45\n' +
         'A-3,bad,,,1,0,0,0\n';
      const read = parseSalesCsv(csv, '27');
      expect(read.sales.map((s) => [s.buyerGstin, s.pos])).toEqual([
         ['27AAACS1234K1ZH', '27'],
         ['', '27'],
      ]);
      expect(read.errors[0]?.row).toBe(4);
   });

   it('gives the demo invoices that add up to its tax on sales', () => {
      const ws = demoWorkspace(new Date('2026-12-04T06:30:00Z'));
      const s = summariseGstr1(
         ws.inputs.sales ?? [],
         ws.business.gstin,
         ws.period,
      );
      expect(s.outward).toEqual(ws.inputs.outward);
      expect(s.sections.map((x) => x.invoices > 0)).toEqual([
         true,
         true,
         true,
      ]);
      expect(s.sections.find((x) => x.id === 'b2cl')?.invoices).toBe(2);
      expect(s.warnings).toEqual([]);
   });
});
