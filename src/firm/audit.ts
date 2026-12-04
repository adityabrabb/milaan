/**
 * Audit trail.
 *
 * Purpose: record who did what to which item and when. Newest first,
 * capped so the workspace document stays small.
 */
import type { AuditEntry, Workspace } from '@/firm/types';

const AUDIT_CAP = 500;

/**
 * Purpose: add one entry to the workspace's trail.
 */
export function audit(
   ws: Workspace,
   entry: Omit<AuditEntry, 'at'>,
   now: Date,
): void {
   ws.audit.unshift({ at: now.toISOString(), ...entry });
   if (ws.audit.length > AUDIT_CAP) ws.audit.length = AUDIT_CAP;
}
