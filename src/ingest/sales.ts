/**
 * Sales register CSV import.
 *
 * Purpose: read the month's sales register (Tally's sales register, a
 * billing app's export or a spreadsheet) into sales for GSTR-1. A
 * blank buyer GSTIN means a buyer without one. Columns are found by
 * name; bad rows are skipped and reported, never guessed.
 */
import Papa from 'papaparse';
import { cleanGstin } from '@/domain/gst/gstin';
import type { Sale } from '@/domain/returns/gstr1';
import { parseIndianDate } from '@/ingest/dates';
import { amount, type RowError } from '@/ingest/register';

export interface SalesImport {
   sales: Sale[];
   errors: RowError[];
}

type Field =
   | 'buyerGstin'
   | 'buyerName'
   | 'invoiceNo'
   | 'date'
   | 'pos'
   | 'taxable'
   | 'igst'
   | 'cgst'
   | 'sgst'
   | 'cess'
   | 'value';

// ----- Header spellings per field, compared lowercase without symbols.
const HEADER_ALIASES: Record<Field, string[]> = {
   buyerGstin: [
      'buyergstin',
      'customergstin',
      'gstin',
      'gstinuin',
      'partygstin',
      'recipientgstin',
      'ctin',
   ],
   buyerName: ['buyername', 'customername', 'partyname', 'name', 'customer'],
   invoiceNo: ['invoiceno', 'invoicenumber', 'billno', 'voucherno', 'inum'],
   date: ['invoicedate', 'date', 'billdate', 'voucherdate', 'idt'],
   pos: ['placeofsupply', 'pos', 'state', 'statecode', 'buyerstate'],
   taxable: ['taxablevalue', 'taxable', 'taxableamount', 'txval'],
   igst: ['igst', 'integratedtax', 'igstamount', 'iamt'],
   cgst: ['cgst', 'centraltax', 'cgstamount', 'camt'],
   sgst: ['sgst', 'statetax', 'sgstamount', 'sgstutgst', 'utgst', 'samt'],
   cess: ['cess', 'cessamount', 'csamt'],
   value: ['invoicevalue', 'totalvalue', 'total', 'billvalue', 'val'],
};

const REQUIRED: Field[] = ['invoiceNo', 'date', 'taxable'];

/**
 * Purpose: header text reduced to lowercase letters and digits.
 */
function squash(header: string): string {
   return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Purpose: a two-digit state code from "27", "27-Maharashtra" or a
 * GSTIN; empty when none can be read.
 */
function stateCode(raw: string): string {
   const digits = /^\s*(\d{1,2})/.exec(raw);
   return digits?.[1] ? digits[1].padStart(2, '0') : '';
}

/**
 * Purpose: parse sales register CSV text into sales.
 */
export function parseSalesCsv(text: string, sellerState: string): SalesImport {
   const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ''), {
      skipEmptyLines: 'greedy',
   });
   const [header = [], ...rows] = parsed.data;
   const squashed = header.map(squash);
   const at: Partial<Record<Field, number>> = {};
   for (const field of Object.keys(HEADER_ALIASES) as Field[]) {
      const i = squashed.findIndex((h) => HEADER_ALIASES[field].includes(h));
      if (i >= 0) at[field] = i;
   }
   const missing = REQUIRED.filter((f) => at[f] === undefined);
   if (missing.length > 0) {
      return {
         sales: [],
         errors: [
            {
               row: 1,
               message:
                  `Missing columns: ${missing.join(', ')}. ` +
                  `Found: ${header.join(', ')}`,
            },
         ],
      };
   }
   const sales: Sale[] = [];
   const errors: RowError[] = [];
   rows.forEach((cells, i) => {
      const row = i + 2;
      const read = (f: Field) => {
         const index = at[f];
         return index === undefined ? '' : String(cells[index] ?? '').trim();
      };
      const date = parseIndianDate(read('date'));
      const heads = (['taxable', 'igst', 'cgst', 'sgst', 'cess'] as const).map(
         (f) => amount(read(f)),
      );
      if (!read('invoiceNo')) {
         errors.push({ row, message: 'No invoice number.' });
         return;
      }
      if (!date) {
         errors.push({ row, message: `Unreadable date "${read('date')}".` });
         return;
      }
      if (heads.some((h) => h === null)) {
         errors.push({ row, message: 'Unreadable amount.' });
         return;
      }
      const [taxable = 0, igst = 0, cgst = 0, sgst = 0, cess = 0] =
         heads as number[];
      const buyerGstin = read('buyerGstin')
         ? cleanGstin(read('buyerGstin'))
         : '';
      const pos =
         stateCode(read('pos')) ||
         (buyerGstin ? buyerGstin.slice(0, 2) : sellerState);
      sales.push({
         id: `S-${String(row - 1).padStart(4, '0')}`,
         buyerGstin,
         buyerName: read('buyerName') || buyerGstin || 'Cash sale',
         invoiceNo: read('invoiceNo'),
         date,
         pos,
         value: amount(read('value')) || taxable + igst + cgst + sgst + cess,
         tax: { taxable, igst, cgst, sgst, cess },
      });
   });
   return { sales, errors };
}
