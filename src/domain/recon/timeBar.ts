/**
 * The time limit on credit (CGST Act section 16(4)).
 *
 * Purpose: credit on a bill may be claimed only up to 30 November after
 * the end of the financial year the bill belongs to. A supplier who
 * files very late can make a bill appear in 2B after that date; its
 * credit is then lost, and claiming it would be an over-claim.
 */
import { formatDateIn } from '@/domain/gst/format';
import { zeroCredit } from '@/domain/gst/money';
import type { Finding } from '@/domain/recon/types';

// ----- The financial year ends in March; the limit is 30 November.
const FY_FIRST_MONTH = 4;
const LIMIT_MONTH_DAY = '11-30';

/**
 * Purpose: the last day credit on a bill of this date can be claimed.
 */
export function creditDeadline(invoiceDate: string): string {
   const [year = 0, month = 0] = invoiceDate.split('-').map(Number);
   const fyEnd = month >= FY_FIRST_MONTH ? year + 1 : year;
   return `${fyEnd}-${LIMIT_MONTH_DAY}`;
}

/**
 * Purpose: the financial year of a deadline, as "2025-26".
 */
function fyOf(deadline: string): string {
   const end = Number(deadline.slice(0, 4));
   return `${end - 1}-${String(end).slice(2)}`;
}

/**
 * Purpose: turn findings whose credit would be claimed after the time
 * limit into TIME_BARRED: nothing claimed, nothing moved to next month.
 */
export function applyTimeBar(findings: Finding[], claimOn: string): Finding[] {
   return findings.map((f) => {
      const credit = f.creditClaimable + f.creditDeferred;
      if (f.kind === 'REVERSE_CHARGE' || credit <= 0) return f;
      const deadline = creditDeadline(f.date);
      if (claimOn <= deadline) return f;
      return {
         ...f,
         id: f.id.replace(/^[A-Z_0-9]+:/, 'TIME_BARRED:'),
         kind: 'TIME_BARRED',
         action: 'DO_NOT_CLAIM',
         claimable: zeroCredit(),
         creditClaimable: 0,
         creditDeferred: 0,
         creditAtRisk: f.creditAtRisk + credit,
         reasons: [
            `Bill of FY ${fyOf(deadline)}: its credit could be claimed ` +
               `only until ${formatDateIn(deadline, 'en-IN')} (section 16(4)).`,
         ],
      };
   });
}
