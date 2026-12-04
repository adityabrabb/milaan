/**
 * Correction table.
 *
 * Purpose: every register edit in a bundle, as the bill, the change
 * and the value before and after, so the owner sees exactly what will
 * be written to the books.
 */
import { Money } from '@/components/Money';
import { creditOf } from '@/domain/gst/money';
import type { TaxAmounts } from '@/domain/gst/types';
import type { BookCorrection } from '@/firm/types';

const CHANGE_LABEL: Record<BookCorrection['change'], string> = {
   'set-gstin': 'Fix GSTIN',
   'set-heads': 'Fix tax head',
   remove: 'Delete duplicate',
   add: 'Book from 2B',
};

/**
 * Purpose: the before and after of one edit, in words.
 */
function describe(c: BookCorrection): [string, string] {
   if (c.change === 'set-gstin') {
      return [c.before?.gstin ?? '', c.after?.gstin ?? ''];
   }
   if (c.change === 'set-heads') {
      return [headsOf(c.before?.tax), headsOf(c.after?.tax)];
   }
   if (c.change === 'remove') return ['Booked twice', 'Removed'];
   return ['Not in books', 'Booked'];
}

/**
 * Purpose: "IGST" or "CGST + SGST" for a tax split.
 */
function headsOf(tax: TaxAmounts | undefined): string {
   if (!tax) return '';
   return tax.igst > 0 ? 'IGST' : 'CGST + SGST';
}

export function CorrectionTable({
   corrections,
}: {
   corrections: BookCorrection[];
}) {
   return (
      <div className="table-wrap">
         <table>
            <thead>
               <tr>
                  <th>Bill</th>
                  <th>Change</th>
                  <th>Before</th>
                  <th>After</th>
                  <th className="n">Credit</th>
               </tr>
            </thead>
            <tbody>
               {corrections.map((c) => {
                  const bill = c.after ?? c.before;
                  const [before, after] = describe(c);
                  const mono = c.change === 'set-gstin' ? 'mono' : '';
                  return (
                     <tr key={c.findingId}>
                        <td>
                           {bill?.invoiceNo}
                           <span className="sub">{bill?.supplierName}</span>
                        </td>
                        <td>{CHANGE_LABEL[c.change]}</td>
                        <td className={mono}>{before}</td>
                        <td className={mono}>{after}</td>
                        <td className="n">
                           <Money value={bill ? creditOf(bill.tax) : null} />
                        </td>
                     </tr>
                  );
               })}
            </tbody>
         </table>
      </div>
   );
}
