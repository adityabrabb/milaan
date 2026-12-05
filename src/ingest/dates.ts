/**
 * Date parsing for imported files.
 *
 * Purpose: read the date layouts Indian accounting exports use
 * (05-10-2026, 05/10/2026, 5.10.26, 05-Oct-2026, 2026-10-05) into an ISO
 * date. Day comes before month: Indian files never put month first.
 */

const MONTHS = [
   'jan',
   'feb',
   'mar',
   'apr',
   'may',
   'jun',
   'jul',
   'aug',
   'sep',
   'oct',
   'nov',
   'dec',
];

// ----- Two-digit years are taken as 20xx.
const CENTURY = 2000;
const TWO_DIGITS = 100;

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
const DAY_FIRST = /^(\d{1,2})[-/.](\d{1,2}|[A-Za-z]{3})[-/.](\d{2}|\d{4})$/;

/**
 * Purpose: an ISO date (YYYY-MM-DD), or null when the text is not a
 * real calendar date in a known layout.
 */
export function parseIndianDate(raw: string): string | null {
   const text = raw.trim();
   const iso = ISO.exec(text);
   if (iso) return build(Number(iso[1]), Number(iso[2]), Number(iso[3]));
   const dm = DAY_FIRST.exec(text);
   if (!dm) return null;
   const [, day = '', monthText = '', yearText = ''] = dm;
   const month = /^\d+$/.test(monthText)
      ? Number(monthText)
      : MONTHS.indexOf(monthText.toLowerCase()) + 1;
   const year =
      yearText.length === 2 ? CENTURY + Number(yearText) : Number(yearText);
   return build(year, month, Number(day));
}

/**
 * Purpose: ISO text for a date, or null if it does not exist (31 Feb).
 */
function build(year: number, month: number, day: number): string | null {
   if (month < 1 || month > 12 || day < 1) return null;
   const date = new Date(Date.UTC(year, month - 1, day));
   if (date.getUTCDate() !== day || year < CENTURY - TWO_DIGITS) return null;
   return date.toISOString().slice(0, 10);
}

/**
 * Purpose: ISO date as the portal writes it (DD-MM-YYYY).
 */
export function toPortalDate(iso: string): string {
   const [year, month, day] = iso.split('-');
   return `${day}-${month}-${year}`;
}
