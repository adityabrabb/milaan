/**
 * Bill photo to register row.
 *
 * Purpose: turn a model's reading of a bill into a register bill, and
 * list every check it fails, so a misread is caught before it counts.
 */
import { cleanGstin, isValidGstin } from '@/domain/gst/gstin';
import { creditOf, nearlyEqual } from '@/domain/gst/money';
import { periodOfDate } from '@/domain/gst/period';
import type { Bill } from '@/domain/gst/types';
import { parseIndianDate } from '@/ingest/dates';
import type { ReadBill } from '@/integrations/gemini';

export interface PhotoResult {
   bill: Bill | null;
   problems: string[];
}

/**
 * Purpose: a register bill from a reading, or the reasons it is not
 * fit to book.
 */
export function billFromReading(reading: ReadBill, id: string): PhotoResult {
   const problems: string[] = [];
   const gstin = cleanGstin(reading.supplierGstin ?? '');
   const date = parseIndianDate(reading.invoiceDate ?? '');
   const tax = {
      taxable: Number(reading.taxable) || 0,
      igst: Number(reading.igst) || 0,
      cgst: Number(reading.cgst) || 0,
      sgst: Number(reading.sgst) || 0,
      cess: Number(reading.cess) || 0,
   };
   if (!isValidGstin(gstin))
      problems.push(`GSTIN "${gstin}" fails its checksum.`);
   if (!reading.invoiceNo?.trim()) problems.push('No invoice number read.');
   if (!date) problems.push(`Date "${reading.invoiceDate}" is not readable.`);
   if (tax.taxable <= 0) problems.push('No taxable value read.');
   const sum = tax.taxable + creditOf(tax);
   if (reading.total > 0 && !nearlyEqual(sum, reading.total)) {
      problems.push(
         `Taxable value and tax add up to ${sum.toFixed(2)}, ` +
            `but the bill says ${reading.total}.`,
      );
   }
   if (problems.length > 0 || !date) return { bill: null, problems };
   return {
      bill: {
         id,
         source: 'register',
         gstin,
         supplierName: reading.supplierName?.trim() || gstin,
         invoiceNo: reading.invoiceNo.trim(),
         date,
         value: reading.total || sum,
         tax,
         period: periodOfDate(date),
         itcAvailable: true,
      },
      problems,
   };
}
