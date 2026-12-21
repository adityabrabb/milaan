/**
 * Return periods and due dates.
 *
 * Purpose: convert between GST return periods (MMYYYY) and dates, and
 * compute the GSTR-3B due date for a monthly filer. Pure functions.
 */
import {
   GSTR1_DUE_DAY,
   GSTR3B_DUE_DAY,
   IST_OFFSET_MINUTES,
} from '@/domain/gst/constants';

const MONTHS_IN_YEAR = 12;
const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;
export const MONTH_NAMES = [
   'Jan',
   'Feb',
   'Mar',
   'Apr',
   'May',
   'Jun',
   'Jul',
   'Aug',
   'Sep',
   'Oct',
   'Nov',
   'Dec',
];

/**
 * Purpose: split "MMYYYY" into month (1-12) and year. Returns null for
 * anything that is not a valid period.
 */
export function parsePeriod(
   period: string,
): { month: number; year: number } | null {
   if (!/^\d{6}$/.test(period)) return null;
   const month = Number(period.slice(0, 2));
   const year = Number(period.slice(2));
   if (month < 1 || month > MONTHS_IN_YEAR) return null;
   return { month, year };
}

/**
 * Purpose: build "MMYYYY" from a month (1-12) and year.
 */
export function formatPeriod(month: number, year: number): string {
   return `${String(month).padStart(2, '0')}${year}`;
}

/**
 * Purpose: the period after the given one ("122026" -> "012027").
 */
export function nextPeriod(period: string): string {
   const parsed = parsePeriod(period);
   if (!parsed) throw new Error(`Invalid period: ${period}`);
   const rolls = parsed.month === MONTHS_IN_YEAR;
   return formatPeriod(
      rolls ? 1 : parsed.month + 1,
      rolls ? parsed.year + 1 : parsed.year,
   );
}

/**
 * Purpose: the period a calendar date (yyyy-mm-dd) falls in.
 */
export function periodOfDate(isoDate: string): string {
   const month = Number(isoDate.slice(5, 7));
   return formatPeriod(month, Number(isoDate.slice(0, 4)));
}

/**
 * Purpose: human label, "102026" -> "Oct 2026".
 */
export function periodLabel(period: string): string {
   const parsed = parsePeriod(period);
   if (!parsed) return period;
   return `${MONTH_NAMES[parsed.month - 1]} ${parsed.year}`;
}

/**
 * Purpose: GSTR-3B due date (ISO) for a monthly filer: the due day of
 * the month after the period.
 */
export function gstr3bDueDate(period: string): string {
   return dueInNextMonth(period, GSTR3B_DUE_DAY);
}

/**
 * Purpose: a supplier's GSTR-1 due date (ISO) for a period.
 */
export function gstr1DueDate(period: string): string {
   return dueInNextMonth(period, GSTR1_DUE_DAY);
}

/**
 * Purpose: ISO date of a given day in the month after the period.
 */
export function dueInNextMonth(period: string, dueDay: number): string {
   const next = parsePeriod(nextPeriod(period));
   if (!next) throw new Error(`Invalid period: ${period}`);
   const month = String(next.month).padStart(2, '0');
   const day = String(dueDay).padStart(2, '0');
   return `${next.year}-${month}-${day}`;
}

/**
 * Purpose: the period before a period ('012027' -> '122026').
 */
export function previousPeriod(period: string): string {
   const parsed = parsePeriod(period);
   if (!parsed) throw new Error(`Invalid period: ${period}`);
   return parsed.month === 1
      ? formatPeriod(12, parsed.year - 1)
      : formatPeriod(parsed.month - 1, parsed.year);
}

/**
 * Purpose: today's date in India (ISO) at a given instant.
 */
export function todayInIndia(now: Date): string {
   const shifted = new Date(now.getTime() + IST_OFFSET_MINUTES * MS_PER_MINUTE);
   return shifted.toISOString().slice(0, 10);
}

/**
 * Purpose: an ISO date moved by whole days.
 */
export function addDays(iso: string, days: number): string {
   const at = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
   return new Date(at + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Purpose: whole days from one ISO date to another (negative when the
 * target is in the past).
 */
export function daysBetween(fromIso: string, toIso: string): number {
   const from = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
   const to = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
   return Math.round((to - from) / MS_PER_DAY);
}
