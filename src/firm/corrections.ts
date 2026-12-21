/**
 * Book corrections.
 *
 * Purpose: turn findings into exact edits to the purchase register
 * (fix a mistyped GSTIN, move tax to the right head, drop a duplicate,
 * book a bill the supplier reported) and apply them safely: an edit
 * applies only if the register row still holds what it expects.
 */
import type { Bill } from '@/domain/gst/types';
import type { Finding } from '@/domain/recon/types';
import type { BookCorrection } from '@/firm/types';

export interface CorrectionPlan {
   fixes: BookCorrection[]; // mechanical: GSTIN, tax head, duplicate
   additions: BookCorrection[]; // judgment: is the 2B bill genuine?
}

export interface ApplyResult {
   register: Bill[];
   applied: number;
   skipped: string[]; // why each stale correction was skipped
}

/**
 * Purpose: corrections for every finding that has one.
 */
export function planCorrections(
   findings: Finding[],
   register: Bill[],
   portal: Bill[],
): CorrectionPlan {
   const booked = new Map(register.map((b) => [b.id, b]));
   const filed = new Map(portal.map((b) => [b.id, b]));
   const fixes: BookCorrection[] = [];
   const additions: BookCorrection[] = [];
   for (const finding of findings) {
      const before = finding.registerId ? booked.get(finding.registerId) : null;
      const source = finding.portalId ? filed.get(finding.portalId) : null;
      const base = {
         findingId: finding.id,
         registerId: finding.registerId,
         reason: finding.reasons[0] ?? '',
      };
      if (finding.kind === 'GSTIN_TYPO' && before && source) {
         fixes.push({
            ...base,
            change: 'set-gstin',
            before,
            after: { ...before, gstin: source.gstin },
         });
      } else if (finding.kind === 'TAX_HEAD_MISMATCH' && before && source) {
         fixes.push({
            ...base,
            change: 'set-heads',
            before,
            after: { ...before, tax: { ...source.tax } },
         });
      } else if (finding.kind === 'DUPLICATE_IN_BOOKS' && before) {
         fixes.push({ ...base, change: 'remove', before, after: null });
      } else if (finding.kind === 'MISSING_IN_BOOKS' && source) {
         additions.push({
            ...base,
            change: 'add',
            before: null,
            after: { ...source, source: 'register', itcAvailable: true },
         });
      }
   }
   return { fixes, additions };
}

/**
 * Purpose: apply corrections to a copy of the register. Added bills
 * get fresh register ids.
 */
export function applyCorrections(
   register: Bill[],
   corrections: BookCorrection[],
): ApplyResult {
   let rows = register.map((b) => ({ ...b }));
   let applied = 0;
   const skipped: string[] = [];
   for (const c of corrections) {
      if (c.change === 'add') {
         if (!c.after) continue;
         rows.push({ ...c.after, id: nextRegisterId(rows) });
         applied += 1;
         continue;
      }
      const at = rows.findIndex((b) => b.id === c.registerId);
      const current = rows[at];
      if (!current || !c.before || !sameBill(current, c.before)) {
         skipped.push(`${c.registerId ?? '?'}: changed since proposed`);
         continue;
      }
      if (c.change === 'remove') rows = rows.filter((_, i) => i !== at);
      else if (c.after) rows[at] = { ...c.after };
      applied += 1;
   }
   return { register: rows, applied, skipped };
}

/**
 * Purpose: a register id above every one in use.
 */
export function nextRegisterId(rows: Bill[]): string {
   return `R-${String(highestId(rows) + 1).padStart(4, '0')}`;
}

/**
 * Purpose: largest numeric part of the register's R-nnnn ids.
 */
function highestId(rows: Bill[]): number {
   return rows.reduce((max, b) => {
      const n = Number(b.id.replace(/^\D+/, ''));
      return Number.isFinite(n) ? Math.max(max, n) : max;
   }, 0);
}

/**
 * Purpose: field-for-field equality of two bills.
 */
function sameBill(a: Bill, b: Bill): boolean {
   return JSON.stringify(a) === JSON.stringify(b);
}
