/**
 * Over-claim check.
 *
 * Purpose: prove, before filing, that the credit a return claims is
 * backed by GSTR-2B. It does not trust the matcher: it goes back to the
 * month's own 2B statement and checks the claim bill by bill (each claim
 * must point at a 2B bill that allows credit, and all claims on one 2B
 * bill together may not exceed its tax, head by head), then checks the
 * return's total for each head against the statement's. Reverse-charge
 * credit is left out: the buyer pays that tax itself, so it needs no
 * supplier's filing.
 */
import { AMOUNT_TOLERANCE_RUPEES } from '@/domain/gst/constants';
import { addCredit, roundRupees, zeroCredit } from '@/domain/gst/money';
import type { Bill, TaxCredit } from '@/domain/gst/types';
import type { Finding } from '@/domain/recon/types';

const HEADS = ['igst', 'cgst', 'sgst', 'cess'] as const;

export interface OverClaimResult {
   claimed: number; // credit claimed, reverse charge left out
   backed: number; // credit this month's 2B allows
   excess: number; // rupees claimed above 2B; 0 when the claim is safe
   invoices: string[]; // the bills behind the excess, where known
}

/**
 * Purpose: total rupees of a credit split.
 */
function total(credit: TaxCredit): number {
   return roundRupees(HEADS.reduce((sum, h) => sum + credit[h], 0));
}

/**
 * Purpose: what is claimed above a limit, summed over the heads. A head
 * with room to spare never covers for another.
 */
function above(claimed: TaxCredit, limit: TaxCredit): number {
   return roundRupees(
      HEADS.reduce((sum, h) => {
         const gap = claimed[h] - limit[h];
         return sum + (gap > AMOUNT_TOLERANCE_RUPEES ? gap : 0);
      }, 0),
   );
}

/**
 * Purpose: check a claim against the month's GSTR-2B. `claimed` is the
 * credit the return takes (Table 4A) less reverse charge; `portal` is
 * this month's 2B only, never next month's.
 */
export function checkOverClaim(
   findings: Finding[],
   claimed: TaxCredit,
   portal: Bill[],
): OverClaimResult {
   const rows = new Map(portal.map((bill) => [bill.id, bill]));
   const claims = new Map<string, { credit: TaxCredit; invoices: string[] }>();
   for (const f of findings) {
      if (f.kind === 'REVERSE_CHARGE' || total(f.claimable) <= 0) continue;
      // ----- A claim with no 2B bill behind it stands alone.
      const key = f.portalId ?? `none:${f.id}`;
      const seen = claims.get(key) ?? { credit: zeroCredit(), invoices: [] };
      claims.set(key, {
         credit: addCredit(seen.credit, f.claimable),
         invoices: [...seen.invoices, f.invoiceNo],
      });
   }
   let byBill = 0;
   const invoices: string[] = [];
   for (const [id, claim] of claims) {
      const row = rows.get(id);
      const excess = above(
         claim.credit,
         row?.itcAvailable ? row.tax : zeroCredit(),
      );
      if (excess <= 0) continue;
      byBill = roundRupees(byBill + excess);
      invoices.push(...claim.invoices);
   }
   // ----- Reverse-charge bills a supplier also reported back nothing.
   const reverse = new Set(
      findings
         .filter((f) => f.kind === 'REVERSE_CHARGE')
         .map((f) => f.portalId),
   );
   const limit = portal
      .filter((b) => b.itcAvailable && !reverse.has(b.id))
      .reduce((sum, b) => addCredit(sum, b.tax), zeroCredit());
   return {
      claimed: total(claimed),
      backed: total(limit),
      excess: Math.max(byBill, above(claimed, limit)),
      invoices,
   };
}
