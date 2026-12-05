/**
 * Ledger strip.
 *
 * Purpose: every bill of the month as one cell, grouped by who has to
 * act: clear bills in pale grey, fixes in your books in ink, bills
 * waiting on a supplier in red ink, next month's in a blue outline,
 * blocked credit hatched. One glance says how clean the month is.
 */
import Link from 'next/link';
import { Money } from '@/components/Money';
import type { Finding } from '@/domain/recon/types';
import { GROUPS, KIND_LABEL, plural, type GroupId } from '@/lib/labels';

// ----- The amount each group stands for: what can be claimed, what
// the books must fix, what is at risk, what moves to next month.
const GROUP_AMOUNT: Record<GroupId, (f: Finding) => number> = {
   clear: (f) => f.creditClaimable,
   books: (f) => (f.registerId ? f.creditInBooks : f.creditInPortal),
   supplier: (f) => f.creditAtRisk,
   rcm: (f) => f.creditClaimable,
   later: (f) => f.creditDeferred,
   blocked: (f) => f.creditAtRisk,
};

export function LedgerStrip({ findings }: { findings: Finding[] }) {
   return (
      <section className="panel" aria-labelledby="strip-title">
         <header>
            <h2 id="strip-title">Every bill this month</h2>
            <span className="meta">
               {plural(findings.length, 'bill')} · one cell each
            </span>
         </header>
         <div className="strip-groups">
            {GROUPS.map((group) => {
               const kinds: readonly string[] = group.kinds;
               const rows = findings.filter((f) => kinds.includes(f.kind));
               const amount = GROUP_AMOUNT[group.id];
               const credit = rows.reduce((s, f) => s + amount(f), 0);
               return (
                  <div className="strip-group" key={group.id}>
                     <Link
                        className="strip-label"
                        href={`/bills?group=${group.id}`}
                     >
                        {group.label}
                        <span>{plural(rows.length, 'bill')}</span>
                     </Link>
                     <div
                        className="cells"
                        role="img"
                        aria-label={`${group.label}: ${plural(rows.length, 'bill')}`}
                     >
                        {rows.map((f) => (
                           <span
                              key={f.id}
                              className={`cell ${group.id}`}
                              title={
                                 `${f.invoiceNo} · ${f.supplierName} · ` +
                                 KIND_LABEL[f.kind]
                              }
                           />
                        ))}
                        {rows.length === 0 ? (
                           <span className="muted">None this month</span>
                        ) : null}
                     </div>
                     <div className="strip-sum">
                        <Money value={Math.round(credit)} />
                     </div>
                  </div>
               );
            })}
         </div>
      </section>
   );
}
