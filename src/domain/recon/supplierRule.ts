/**
 * Supplier rule.
 *
 * Purpose: the one rule for "this bill needs the supplier to act",
 * shared by the summary's count and the follow-up plan so the two can
 * never disagree.
 */
import type { Finding } from '@/domain/recon/types';

export type SupplierReason = 'not-filed' | 'amount-differs';

/**
 * Purpose: why (if at all) a finding needs the supplier to act.
 */
export function supplierReason(finding: Finding): SupplierReason | null {
   if (finding.kind === 'MISSING_IN_2B') return 'not-filed';
   if (finding.kind === 'VALUE_MISMATCH' && finding.creditAtRisk > 0) {
      return 'amount-differs';
   }
   return null;
}
