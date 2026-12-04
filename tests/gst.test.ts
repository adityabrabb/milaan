/**
 * GST primitives tests: GSTIN checksum, invoice normalisation, money
 * and period helpers.
 */
import { describe, expect, it } from 'vitest';
import {
   cleanGstin,
   editDistance,
   gstinCheckChar,
   isValidGstin,
} from '@/domain/gst/gstin';
import {
   invoiceSerial,
   invoiceSimilarity,
   normaliseInvoiceNo,
} from '@/domain/gst/invoiceNo';
import {
   creditOf,
   headsDiffer,
   nearlyEqual,
   roundRupees,
   scaleCredit,
} from '@/domain/gst/money';
import {
   daysBetween,
   gstr3bDueDate,
   nextPeriod,
   parsePeriod,
   periodLabel,
   periodOfDate,
} from '@/domain/gst/period';

const TAX = { taxable: 1000, igst: 0, cgst: 90, sgst: 90, cess: 0 };

describe('GSTIN', () => {
   it('accepts well-known valid GSTINs', () => {
      expect(isValidGstin('27AAPFU0939F1ZV')).toBe(true);
      expect(isValidGstin('29AAGCB7383J1Z4')).toBe(true);
   });

   it('rejects a wrong check character', () => {
      expect(isValidGstin('27AAPFU0939F1ZX')).toBe(false);
   });

   it('rejects bad layouts', () => {
      expect(isValidGstin('27AAPFU0939F1Z')).toBe(false);
      expect(isValidGstin('2AAAPFU0939F1ZV')).toBe(false);
      expect(isValidGstin('27AAPFU0939F1YV')).toBe(false);
      expect(isValidGstin('')).toBe(false);
   });

   it('cleans case and spaces before validating', () => {
      expect(cleanGstin(' 27aapfu 0939f1zv ')).toBe('27AAPFU0939F1ZV');
      expect(isValidGstin('27aapfu0939f1zv')).toBe(true);
   });

   it('returns null for bodies outside the alphabet or wrong length', () => {
      expect(gstinCheckChar('27AAPFU0939F1')).toBeNull();
      expect(gstinCheckChar('27AAPFU0939F1#')).toBeNull();
   });

   it('counts edits', () => {
      expect(editDistance('ABC', 'ABC')).toBe(0);
      expect(editDistance('ABC', 'ABD')).toBe(1);
      expect(editDistance('ABC', 'AC')).toBe(1);
      expect(editDistance('', 'ABC')).toBe(3);
   });
});

describe('invoice numbers', () => {
   it.each([
      ['INV/24-25/0012', '12'],
      ['inv-0012', '12'],
      ['INV0012', '12'],
      ['12', '12'],
      ['Tax Invoice 2024-25/12', '12'],
      ['SGT-0123', 'SGT123'],
   ])('normalises %s to %s', (raw, key) => {
      expect(normaliseInvoiceNo(raw)).toBe(key);
   });

   it('keeps number pairs that are not financial years', () => {
      expect(normaliseInvoiceNo('123/45')).toBe('12345');
      expect(normaliseInvoiceNo('A/0123/26')).toBe('A12326');
   });

   it('does not strip noise words inside other words', () => {
      expect(normaliseInvoiceNo('TAXI7')).toBe('TAXI7');
   });

   it('finds the serial', () => {
      expect(invoiceSerial('INV/26-27/00123')).toBe('123');
      expect(invoiceSerial('AB-12')).toBeNull();
   });

   it('scores identical keys 1 and a one-digit slip high', () => {
      expect(invoiceSimilarity('INV/24-25/0012', '12')).toBe(1);
      expect(invoiceSimilarity('SGT-10234', 'SGT-10235')).toBeGreaterThan(0.8);
   });

   it('sees through a slip in the year prefix via the serial', () => {
      expect(
         invoiceSimilarity('INV/26-27/01234', 'INV/36-27/01234'),
      ).toBe(1);
   });

   it('scores unrelated numbers low', () => {
      expect(invoiceSimilarity('4471', '9038')).toBeLessThan(0.5);
   });
});

describe('money', () => {
   it('rounds to paise', () => {
      expect(roundRupees(1.005 + 0.0001)).toBe(1.01);
      expect(roundRupees(10.123)).toBe(10.12);
   });

   it('compares within a rupee', () => {
      expect(nearlyEqual(100, 100.99)).toBe(true);
      expect(nearlyEqual(100, 101.5)).toBe(false);
   });

   it('totals and scales credit', () => {
      expect(creditOf(TAX)).toBe(180);
      expect(creditOf(scaleCredit(TAX, 0.5))).toBe(90);
   });

   it('detects the wrong tax head', () => {
      const igst = { ...TAX, igst: 180, cgst: 0, sgst: 0 };
      expect(headsDiffer(TAX, igst)).toBe(true);
      expect(headsDiffer(TAX, { ...TAX })).toBe(false);
   });
});

describe('periods', () => {
   it('parses and rejects', () => {
      expect(parsePeriod('102026')).toEqual({ month: 10, year: 2026 });
      expect(parsePeriod('132026')).toBeNull();
      expect(parsePeriod('10-2026')).toBeNull();
   });

   it('rolls over the year', () => {
      expect(nextPeriod('122026')).toBe('012027');
      expect(nextPeriod('012027')).toBe('022027');
   });

   it('labels, finds the period of a date and the 3B due date', () => {
      expect(periodLabel('102026')).toBe('Oct 2026');
      expect(periodOfDate('2026-10-31')).toBe('102026');
      expect(gstr3bDueDate('102026')).toBe('2026-11-20');
      expect(gstr3bDueDate('122026')).toBe('2027-01-20');
   });

   it('counts days', () => {
      expect(daysBetween('2026-11-01', '2026-11-20')).toBe(19);
      expect(daysBetween('2026-11-20', '2026-11-01')).toBe(-19);
   });
});
