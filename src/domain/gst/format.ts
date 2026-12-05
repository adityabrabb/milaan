/**
 * Display formatting.
 *
 * Purpose: rupee strings in the Indian digit grouping (1,23,456.78),
 * used by findings, messages and the UI alike.
 */

const RUPEE_FORMAT = new Intl.NumberFormat('en-IN', {
   style: 'currency',
   currency: 'INR',
   maximumFractionDigits: 0,
});

/**
 * Purpose: "₹1,23,457" style string, rounded to whole rupees.
 */
export function formatRupees(amount: number): string {
   return RUPEE_FORMAT.format(amount);
}

/**
 * Purpose: an ISO date in words for a locale: "11 Dec 2026" (en-IN),
 * "11 दिस॰ 2026" (hi-IN).
 */
export function formatDateIn(iso: string, locale: 'en-IN' | 'hi-IN'): string {
   return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
   });
}
