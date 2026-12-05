/**
 * Finding classification.
 *
 * Purpose: turn a bill pair, an unmatched bill or a duplicate into a
 * Finding: its kind, the action the firm takes, and how much credit is
 * claimable, at risk or deferred. Pure functions.
 */
import { formatRupees } from '@/domain/gst/format';
import {
   creditOf,
   headsDiffer,
   nearlyEqual,
   scaleCredit,
   zeroCredit,
} from '@/domain/gst/money';
import type { Bill, TaxCredit } from '@/domain/gst/types';
import type {
   ActionCode,
   BillPair,
   Finding,
   FindingKind,
} from '@/domain/recon/types';

// ----- Kind and action for a cleanly matched pair, by how it matched.
const CLEAN_MATCH: Record<
   Exclude<BillPair['method'], 'next-period'>,
   [FindingKind, ActionCode, string]
> = {
   exact: ['MATCHED', 'NONE', 'Matches the 2B entry.'],
   fuzzy: [
      'MATCHED_FUZZY',
      'NONE',
      'Invoice number differs slightly; amounts match exactly.',
   ],
   'gstin-typo': [
      'GSTIN_TYPO',
      'FIX_GSTIN',
      'Supplier GSTIN in the books looks mistyped; 2B has the right one.',
   ],
};

/**
 * Purpose: classify a register bill paired with a portal bill.
 */
export function classifyPair(pair: BillPair): Finding {
   const { register, portal } = pair;
   const inBooks = creditOf(register.tax);
   const inPortal = creditOf(portal.tax);

   if (pair.method === 'next-period') {
      return build(register, portal, 'NEXT_PERIOD', 'CLAIM_NEXT_MONTH', {
         deferred: inPortal,
         reasons: [
            `Supplier filed late: the bill is in the ${portal.period} 2B.`,
         ],
      });
   }
   if (!portal.itcAvailable) {
      return build(register, portal, 'ITC_BLOCKED', 'DO_NOT_CLAIM', {
         atRisk: inBooks,
         reasons: ['2B marks this credit as not available.'],
      });
   }
   const valuesAgree =
      nearlyEqual(register.tax.taxable, portal.tax.taxable) &&
      nearlyEqual(inBooks, inPortal);
   if (!valuesAgree) {
      // ----- Claim the lower of the two; the excess in the books is
      // credit the portal does not back.
      const factor = inPortal > 0 ? Math.min(inBooks, inPortal) / inPortal : 0;
      return build(register, portal, 'VALUE_MISMATCH', 'CHECK_AMOUNTS', {
         claimable: scaleCredit(portal.tax, factor),
         atRisk: Math.max(0, inBooks - inPortal),
         reasons: [
            `Books ${formatRupees(inBooks)} vs 2B ${formatRupees(inPortal)}.`,
         ],
      });
   }
   if (headsDiffer(register.tax, portal.tax)) {
      return build(register, portal, 'TAX_HEAD_MISMATCH', 'FIX_TAX_HEAD', {
         claimable: scaleCredit(portal.tax, 1),
         reasons: ['Books use the wrong head (IGST vs CGST + SGST).'],
      });
   }
   const [kind, action, reason] = CLEAN_MATCH[pair.method];
   return build(register, portal, kind, action, {
      claimable: scaleCredit(portal.tax, 1),
      reasons: [reason],
   });
}

/**
 * Purpose: a register bill no 2B (this month or next) contains.
 */
export function classifyMissingIn2B(register: Bill): Finding {
   return build(register, null, 'MISSING_IN_2B', 'CHASE_SUPPLIER', {
      atRisk: creditOf(register.tax),
      reasons: ['Supplier has not reported this bill on the portal yet.'],
   });
}

/**
 * Purpose: a reverse-charge bill in the books. Its credit does not wait
 * on the supplier: the buyer pays the tax in cash and claims it back.
 */
export function classifyReverseCharge(
   register: Bill,
   portal: Bill | null,
): Finding {
   return build(register, portal, 'REVERSE_CHARGE', 'PAY_RCM', {
      claimable: scaleCredit(register.tax, 1),
      reasons: [
         'Reverse charge: you pay this tax in cash (Table 3.1(d)) and ' +
            'claim it back (Table 4A(3)).',
         ...(portal ? ['The supplier also reported it in 2B.'] : []),
      ],
   });
}

/**
 * Purpose: a 2B bill the business never booked.
 */
export function classifyMissingInBooks(portal: Bill): Finding {
   return build(null, portal, 'MISSING_IN_BOOKS', 'VERIFY_AND_BOOK', {
      reasons: [
         'In 2B but not in the books: book it if genuine, or report ' +
            'misuse of your GSTIN.',
      ],
   });
}

/**
 * Purpose: a second booking of a bill already in the register.
 */
export function classifyDuplicate(
   register: Bill,
   originalId: string,
): Finding {
   return build(register, null, 'DUPLICATE_IN_BOOKS', 'REMOVE_DUPLICATE', {
      atRisk: creditOf(register.tax),
      reasons: [`Same bill as ${originalId}; claiming both over-claims.`],
   });
}

// ----- Credit amounts a finding carries; all default to zero.
interface CreditShare {
   claimable?: TaxCredit;
   atRisk?: number;
   deferred?: number;
   reasons: string[];
}

/**
 * Purpose: assemble a Finding from whichever bills exist.
 */
function build(
   register: Bill | null,
   portal: Bill | null,
   kind: FindingKind,
   action: ActionCode,
   share: CreditShare,
): Finding {
   const anchor = (portal ?? register) as Bill;
   const named = register ?? portal;
   const claimable = share.claimable ?? zeroCredit();
   return {
      id: `${kind}:${register?.id ?? '-'}:${portal?.id ?? '-'}`,
      kind,
      action,
      registerId: register?.id ?? null,
      portalId: portal?.id ?? null,
      supplierGstin: anchor.gstin,
      supplierName: named?.supplierName ?? anchor.supplierName,
      invoiceNo: named?.invoiceNo ?? anchor.invoiceNo,
      date: named?.date ?? anchor.date,
      taxableValue: named?.tax.taxable ?? anchor.tax.taxable,
      creditInBooks: register ? creditOf(register.tax) : 0,
      creditInPortal: portal ? creditOf(portal.tax) : 0,
      portalCredit: portal ? scaleCredit(portal.tax, 1) : zeroCredit(),
      claimable,
      creditClaimable: creditOf(claimable),
      creditAtRisk: share.atRisk ?? 0,
      creditDeferred: share.deferred ?? 0,
      reasons: share.reasons,
   };
}
