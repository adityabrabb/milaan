/**
 * Finding table.
 *
 * Purpose: one row per bill: the invoice and supplier, the credit in
 * the books and in 2B, what can be claimed or is at risk, the finding
 * in words and why.
 */
import { Money, Pill } from '@/components/Money';
import type { Finding } from '@/domain/recon/types';
import { GROUP_TONE, KIND_LABEL, formatDate, groupOf } from '@/lib/labels';

export function FindingTable({ findings }: { findings: Finding[] }) {
   return (
      <div className="table-wrap">
         <table>
            <thead>
               <tr>
                  <th>Invoice</th>
                  <th>Date</th>
                  <th className="n">In books</th>
                  <th className="n">In 2B</th>
                  <th className="n">Claim now</th>
                  <th className="n">At risk</th>
                  <th>Finding</th>
               </tr>
            </thead>
            <tbody>
               {findings.map((f) => (
                  <tr key={f.id}>
                     <td>
                        {f.invoiceNo}
                        <span className="sub">{f.supplierName}</span>
                     </td>
                     <td className="nowrap">{formatDate(f.date)}</td>
                     <td className="n">
                        <Money value={f.registerId ? f.creditInBooks : null} />
                     </td>
                     <td className="n">
                        <Money value={f.portalId ? f.creditInPortal : null} />
                     </td>
                     <td className="n">
                        <Money value={f.creditClaimable} ink="blue" />
                     </td>
                     <td className="n">
                        <Money value={f.creditAtRisk} ink="red" />
                     </td>
                     <td>
                        <Pill tone={GROUP_TONE[groupOf(f.kind)]}>
                           {KIND_LABEL[f.kind]}
                        </Pill>
                        <span className="sub">{f.reasons[0]}</span>
                     </td>
                  </tr>
               ))}
            </tbody>
         </table>
      </div>
   );
}
