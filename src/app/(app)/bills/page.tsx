/**
 * Bills.
 *
 * Purpose: every bill of the month with its finding, filtered by who
 * has to act, largest credit at risk first.
 */
import Link from 'next/link';
import { FindingTable } from '@/components/bills/FindingTable';
import { TitleRow } from '@/components/TitleRow';
import { GROUPS, groupOf, plural } from '@/lib/labels';
import { getFirm } from '@/server/view';

const PAGE_SIZE = 50;

export default async function BillsPage({
   searchParams,
}: {
   searchParams: Promise<{ group?: string; rows?: string }>;
}) {
   const params = await searchParams;
   const { run } = await getFirm();
   const group = GROUPS.find((g) => g.id === params.group) ?? null;
   const rows = run.findings
      .filter((f) => !group || groupOf(f.kind) === group.id)
      .sort(
         (a, b) =>
            b.creditAtRisk - a.creditAtRisk ||
            b.creditInBooks - a.creditInBooks,
      );
   const limit = Math.max(PAGE_SIZE, Number(params.rows) || PAGE_SIZE);
   const shown = rows.slice(0, limit);
   const query = group ? `group=${group.id}&` : '';
   return (
      <>
         <TitleRow
            title="Bills"
            sub={`${plural(run.findings.length, 'bill')} from your purchase register and GSTR-2B, matched one to one.`}
         />
         <nav className="tabs" aria-label="Filter bills">
            <Link href="/bills" aria-current={group ? undefined : 'page'}>
               All {run.findings.length}
            </Link>
            {GROUPS.map((g) => (
               <Link
                  key={g.id}
                  href={`/bills?group=${g.id}`}
                  aria-current={g.id === group?.id ? 'page' : undefined}
               >
                  {g.label}{' '}
                  {run.findings.filter((f) => groupOf(f.kind) === g.id).length}
               </Link>
            ))}
         </nav>
         <section className="panel">
            {shown.length === 0 ? (
               <p className="empty">No bills in this group this month.</p>
            ) : (
               <FindingTable findings={shown} />
            )}
            <p className="table-foot">
               Showing {shown.length} of {rows.length}
               {shown.length < rows.length ? (
                  <>
                     {' · '}
                     <Link
                        className="card-link"
                        href={`/bills?${query}rows=${limit + PAGE_SIZE}`}
                     >
                        Show {Math.min(PAGE_SIZE, rows.length - shown.length)}{' '}
                        more
                     </Link>
                  </>
               ) : null}
            </p>
         </section>
      </>
   );
}
