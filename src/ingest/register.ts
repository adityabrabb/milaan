/**
 * Purchase register CSV import.
 *
 * Purpose: read a purchase register exported from Tally, Busy, Zoho
 * Books or a spreadsheet into bills. Column names vary by software, so
 * each field accepts several header spellings. Bad rows are skipped
 * and reported with their row number, never guessed.
 */
import Papa from 'papaparse';
import { cleanGstin, isValidGstin } from '@/domain/gst/gstin';
import { periodOfDate } from '@/domain/gst/period';
import type { Bill } from '@/domain/gst/types';
import { parseIndianDate } from '@/ingest/dates';

export interface RowError {
   row: number; // 1-based, counting the header as row 1
   message: string;
}

export interface RegisterImport {
   bills: Bill[];
   errors: RowError[];
   warnings: string[];
}

type Field =
   | 'gstin'
   | 'supplierName'
   | 'invoiceNo'
   | 'date'
   | 'taxable'
   | 'igst'
   | 'cgst'
   | 'sgst'
   | 'cess'
   | 'value'
   | 'reverseCharge'
   | 'unpaid';

// ----- Header spellings per field, compared after squash().
const HEADER_ALIASES: Record<Field, string[]> = {
   gstin: [
      'gstin', 'suppliergstin', 'gstinuin', 'partygstin', 'gstno', 'ctin',
   ],
   supplierName: [
      'suppliername', 'partyname', 'name', 'vendor', 'tradename',
   ],
   invoiceNo: [
      'invoiceno', 'invoicenumber', 'billno', 'supplierinvoiceno', 'inum',
      'voucherno',
   ],
   date: ['invoicedate', 'billdate', 'date', 'supplierinvoicedate', 'dt'],
   taxable: [
      'taxablevalue', 'taxable', 'taxableamount', 'txval', 'assessablevalue',
   ],
   igst: ['igst', 'integratedtax', 'igstamount', 'iamt'],
   cgst: ['cgst', 'centraltax', 'cgstamount', 'camt'],
   sgst: ['sgst', 'statetax', 'sgstamount', 'sgstutgst', 'utgst', 'samt'],
   cess: ['cess', 'cessamount', 'csamt'],
   value: ['invoicevalue', 'totalvalue', 'total', 'billvalue', 'val'],
   reverseCharge: ['reversecharge', 'rcm', 'rchrg', 'rev', 'reversechargeyn'],
   unpaid: ['unpaid', 'pending', 'outstanding', 'balancedue', 'pendingamount'],
};

const REQUIRED: Field[] = ['gstin', 'invoiceNo', 'date', 'taxable'];

/**
 * Purpose: parse CSV text into register bills.
 */
export function parseRegisterCsv(text: string): RegisterImport {
   const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ''), {
      skipEmptyLines: 'greedy',
   });
   const [header = [], ...rows] = parsed.data;
   const columns = mapColumns(header);
   const missing = REQUIRED.filter((f) => columns[f] === undefined);
   if (missing.length > 0) {
      throw new Error(
         `Missing column(s): ${missing.join(', ')}. ` +
            `Found: ${header.join(', ')}`,
      );
   }
   const bills: Bill[] = [];
   const errors: RowError[] = [];
   const warnings: string[] = [];
   rows.forEach((cells, index) => {
      const row = index + 2;
      const read = (f: Field) => {
         const at = columns[f];
         return at === undefined ? '' : (cells[at] ?? '').trim();
      };
      const id = `R-${String(bills.length + 1).padStart(4, '0')}`;
      const result = toBill(read, id);
      if (typeof result === 'string') {
         errors.push({ row, message: result });
         return;
      }
      if (!isValidGstin(result.gstin)) {
         warnings.push(
            `Row ${row}: GSTIN ${result.gstin} fails its checksum ` +
               '(kept: the matcher may find the intended supplier).',
         );
      }
      bills.push(result);
   });
   return { bills, errors, warnings };
}

/**
 * Purpose: one row to a Bill, or the reason it cannot be read.
 */
function toBill(read: (f: Field) => string, id: string): Bill | string {
   const invoiceNo = read('invoiceNo');
   const date = parseIndianDate(read('date'));
   const taxable = amount(read('taxable'));
   if (!read('gstin')) return 'No supplier GSTIN.';
   if (!invoiceNo) return 'No invoice number.';
   if (!date) return `Unreadable date "${read('date')}".`;
   if (taxable === null) {
      return `Unreadable taxable value "${read('taxable')}".`;
   }
   const heads = (['igst', 'cgst', 'sgst', 'cess'] as const).map((f) =>
      amount(read(f)),
   );
   if (heads.some((h) => h === null)) return 'Unreadable tax amount.';
   const [igst = 0, cgst = 0, sgst = 0, cess = 0] = heads as number[];
   const tax = { taxable, igst, cgst, sgst, cess };
   const stated = amount(read('value'));
   return {
      id,
      source: 'register',
      gstin: cleanGstin(read('gstin')),
      supplierName: read('supplierName') || cleanGstin(read('gstin')),
      invoiceNo,
      date,
      value: stated || taxable + igst + cgst + sgst + cess,
      tax,
      period: periodOfDate(date),
      itcAvailable: true,
      ...(/^(y|yes|true|1)$/i.test(read('reverseCharge'))
         ? { reverseCharge: true }
         : {}),
      ...(read('unpaid') ? { unpaid: amount(read('unpaid')) ?? 0 } : {}),
   };
}

/**
 * Purpose: column index per field from the header row.
 */
function mapColumns(header: string[]): Partial<Record<Field, number>> {
   const squashed = header.map(squash);
   const columns: Partial<Record<Field, number>> = {};
   for (const field of Object.keys(HEADER_ALIASES) as Field[]) {
      const at = squashed.findIndex((h) => HEADER_ALIASES[field].includes(h));
      if (at >= 0) columns[field] = at;
   }
   return columns;
}

/**
 * Purpose: header text reduced to lowercase letters and digits.
 */
function squash(header: string): string {
   return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Purpose: a rupee amount from text ("1,18,000.50", "₹ 900", "" -> 0),
 * or null when it is not a number.
 */
export function amount(text: string): number | null {
   const cleaned = text.replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
   if (cleaned === '' || cleaned === '-') return 0;
   const n = Number(cleaned);
   return Number.isFinite(n) ? n : null;
}
