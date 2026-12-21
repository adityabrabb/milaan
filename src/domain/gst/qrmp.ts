/**
 * Quarterly filing, monthly payment (QRMP).
 *
 * Purpose: a business with turnover up to ₹5 crore may file GSTR-3B
 * once a quarter but must still pay tax every month. In the first two
 * months of a quarter it pays by challan PMT-06 by the 25th of the next
 * month; after the third month it files the quarter's GSTR-3B by the
 * 22nd or the 24th, depending on its state. This module says which of
 * the two a month is and when it is due.
 */
import { dueInNextMonth, MONTH_NAMES, parsePeriod } from '@/domain/gst/period';

export type FilingScheme = 'monthly' | 'quarterly';
export type FilingForm = 'GSTR3B' | 'PMT06' | 'GSTR3B-Q';

// ----- States whose quarterly GSTR-3B is due on the 22nd; every other
// ----- state and union territory files by the 24th.
const DUE_22_STATES = new Set([
   '22',
   '23',
   '24',
   '25',
   '26',
   '27',
   '29',
   '30',
   '31',
   '32',
   '33',
   '34',
   '35',
   '36',
   '37',
]);
const DUE_DAY_EARLY = 22;
const DUE_DAY_LATE = 24;
const PMT06_DUE_DAY = 25;
const SALES_DUE_DAY = 13;
const MONTHS_IN_QUARTER = 3;
const MONTHS_IN_YEAR = 12;

/**
 * Purpose: what a month needs under the business's scheme.
 */
export function formFor(scheme: FilingScheme, period: string): FilingForm {
   if (scheme === 'monthly') return 'GSTR3B';
   const parsed = parsePeriod(period);
   if (!parsed) return 'GSTR3B';
   return parsed.month % MONTHS_IN_QUARTER === 0 ? 'GSTR3B-Q' : 'PMT06';
}

/**
 * Purpose: the day of the next month the quarterly return is due.
 */
export function quarterlyDueDay(stateCode: string): number {
   return DUE_22_STATES.has(stateCode) ? DUE_DAY_EARLY : DUE_DAY_LATE;
}

/**
 * Purpose: the due date (ISO) of a quarterly filer's month.
 */
export function qrmpDueDate(period: string, stateCode: string): string {
   const parsed = parsePeriod(period);
   if (!parsed) throw new Error(`Invalid period: ${period}`);
   const day =
      parsed.month % MONTHS_IN_QUARTER === 0
         ? quarterlyDueDay(stateCode)
         : PMT06_DUE_DAY;
   const rolls = parsed.month === MONTHS_IN_YEAR;
   const month = rolls ? 1 : parsed.month + 1;
   const year = rolls ? parsed.year + 1 : parsed.year;
   return `${year}-${String(month).padStart(2, '0')}-${day}`;
}

/**
 * Purpose: the periods of the quarter a period is in, first to last.
 */
export function quarterOf(period: string): string[] {
   const parsed = parsePeriod(period);
   if (!parsed) return [period];
   const first =
      Math.floor((parsed.month - 1) / MONTHS_IN_QUARTER) * MONTHS_IN_QUARTER;
   return [1, 2, 3].map(
      (k) => `${String(first + k).padStart(2, '0')}${parsed.year}`,
   );
}

/**
 * Purpose: when a quarterly filer's sales returns are due: the optional
 * Invoice Furnishing Facility for this month's B2B bills (null in the
 * quarter's last month) and the quarter's GSTR-1, both on the 13th.
 */
export function quarterlySalesDue(period: string): {
   iff: string | null;
   gstr1: string;
} {
   const months = quarterOf(period);
   const last = months[months.length - 1] ?? period;
   return {
      iff: period === last ? null : dueInNextMonth(period, SALES_DUE_DAY),
      gstr1: dueInNextMonth(last, SALES_DUE_DAY),
   };
}

/**
 * Purpose: a quarter's name, e.g. "Oct–Dec 2026".
 */
export function quarterLabel(period: string): string {
   const months = quarterOf(period);
   const name = (p: string) => MONTH_NAMES[Number(p.slice(0, 2)) - 1] ?? p;
   const first = months[0] ?? period;
   const last = months[months.length - 1] ?? period;
   return `${name(first)}–${name(last)} ${period.slice(2)}`;
}
