/**
 * How well bills are read.
 *
 * Purpose: the Gemini evaluation's result on the Evidence page, with
 * the bills booked wrong first. Until it has been run the page says so;
 * it never shows a number nobody measured.
 */
import billReport from '../../eval/bills-report.json';
import type { BillReport } from '@/eval/bills';
import { formatInstant, plural } from '@/lib/labels';

const FIELD_LABEL: Record<string, string> = {
   supplierGstin: 'Seller’s GSTIN',
   supplierName: 'Seller’s name',
   buyerGstin: 'Buyer’s GSTIN',
   invoiceNo: 'Invoice number',
   invoiceDate: 'Date',
   taxable: 'Taxable value',
   igst: 'IGST',
   cgst: 'CGST',
   sgst: 'SGST',
   cess: 'Cess',
   total: 'Total',
};

export function BillReading() {
   const report = (billReport as { measured: BillReport | null }).measured;
   return (
      <section className="panel span-12" aria-labelledby="reading-title">
         <header>
            <h2 id="reading-title">Reading bills with Gemini</h2>
            <span className="meta">
               {report
                  ? `${report.model}, ${formatInstant(report.readAt)}`
                  : 'Not measured yet'}
            </span>
         </header>
         {report ? (
            <Result report={report} />
         ) : (
            <p className="empty">
               24 made-up bills with known answers are ready: four layouts,
               clean, photographed, poor and scanned, four of them planted to be
               refused. Run npm run eval:bills with a Gemini key to measure it.
            </p>
         )}
      </section>
   );
}

/**
 * Purpose: the outcomes, then how often each field was read right.
 */
function Result({ report }: { report: BillReport }) {
   const { outcomes: o } = report;
   const traps = report.scores.filter((s) => s.trap).length;
   return (
      <>
         <dl className="facts">
            <div>
               <dt>Booked wrong</dt>
               <dd className="num">{o.wrong}</dd>
            </div>
            <div>
               <dt>Booked right</dt>
               <dd className="num">
                  {o.right} of {report.bills - traps}
               </dd>
            </div>
            <div>
               <dt>Left for you to look at</dt>
               <dd className="num">{o.refused + o.failed}</dd>
            </div>
            <div>
               <dt>Bad bills caught</dt>
               <dd className="num">
                  {o.caught} of {traps}
               </dd>
            </div>
         </dl>
         <div className="table-wrap">
            <table>
               <thead>
                  <tr>
                     <th>Field</th>
                     <th className="n">Read right</th>
                  </tr>
               </thead>
               <tbody>
                  {report.fields.map((f) => (
                     <tr key={f.field}>
                        <td>{FIELD_LABEL[f.field] ?? f.field}</td>
                        <td className="n num">
                           {f.right} of {f.of}
                        </td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
         <p className="table-foot">
            {plural(report.bills, 'generated bill image')}, no real ones; the
            handwriting is a font, tidier than a real hand.
         </p>
      </>
   );
}
