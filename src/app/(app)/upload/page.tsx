/**
 * Your files.
 *
 * Purpose: what the firm is working from, and where the owner gives it
 * new files: the purchase register, this and next month's GSTR-2B,
 * and the month's sales tax. Sample files show the layouts.
 */
import { Pill } from '@/components/Money';
import { TitleRow } from '@/components/TitleRow';
import { resetDemo } from '@/server/actions';
import { saveSales, uploadFiles, uploadPhoto } from '@/server/uploads';
import { formatInstant, plural } from '@/lib/labels';
import { activeClient } from '@/server/clients';
import { getFirm } from '@/server/view';

const SAMPLES = [
   ['purchase-register.csv', 'Purchase register (Tally layout)'],
   ['gstr2b.json', 'GSTR-2B, this month (portal JSON)'],
   ['gstr2b-next-month.json', 'GSTR-2B, next month'],
   ['sales-register.csv', 'Sales register (for GSTR-1)'],
   ['unpaid-bills.csv', 'Unpaid bills (outstanding payables)'],
] as const;

const SALES_FIELDS = [
   ['taxable', 'Taxable sales'],
   ['igst', 'IGST on sales'],
   ['cgst', 'CGST on sales'],
   ['sgst', 'SGST on sales'],
   ['cess', 'Cess on sales'],
] as const;

export default async function UploadPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string; done?: string }>;
}) {
   const { error, done } = await searchParams;
   const { ws } = await getFirm();
   const client = await activeClient();
   const outward = ws.inputs.outward;
   const salesValue: Record<string, number> = {
      taxable: outward.taxable,
      ...outward.tax,
   };
   return (
      <>
         <TitleRow
            title="Your files"
            sub="Download the GSTR-2B JSON from the GST portal (Returns › GSTR-2B) and export the purchase register from your accounts software."
         />
         {error ? (
            <p className="notice neg-notice" role="alert">
               {error}
            </p>
         ) : null}
         {done ? (
            <p className="notice" role="status">
               {done}
            </p>
         ) : null}
         <div className="grid top">
            <div className="span-7 stack">
               <section className="panel" aria-labelledby="files-title">
                  <header>
                     <h2 id="files-title">Upload this month</h2>
                  </header>
                  <form action={uploadFiles} className="stack">
                     <div className="field">
                        <label htmlFor="register">
                           Purchase register (CSV)
                        </label>
                        <input
                           className="input"
                           id="register"
                           name="register"
                           type="file"
                           accept=".csv,text/csv"
                        />
                        <span className="hint">
                           Columns are recognised by name: GSTIN, invoice
                           number, date, taxable value, IGST, CGST, SGST, cess.
                        </span>
                     </div>
                     <div className="field">
                        <label htmlFor="gstr2b">
                           GSTR-2B for the month (JSON)
                        </label>
                        <input
                           className="input"
                           id="gstr2b"
                           name="gstr2b"
                           type="file"
                           accept=".json,application/json"
                        />
                     </div>
                     <div className="field">
                        <label htmlFor="gstr2bNext">
                           GSTR-2B for the next month (JSON, optional)
                        </label>
                        <input
                           className="input"
                           id="gstr2bNext"
                           name="gstr2bNext"
                           type="file"
                           accept=".json,application/json"
                        />
                        <span className="hint">
                           Finds bills your suppliers filed late.
                        </span>
                     </div>
                     <div className="field">
                        <label htmlFor="sales">
                           Sales register (CSV, optional)
                        </label>
                        <input
                           className="input"
                           id="sales"
                           name="sales"
                           type="file"
                           accept=".csv,text/csv"
                        />
                        <span className="hint">
                           Builds GSTR-1 and the tax on sales in GSTR-3B. Leave
                           the buyer GSTIN blank for cash sales.
                        </span>
                     </div>
                     <div className="field">
                        <label htmlFor="payables">
                           Unpaid bills (CSV, optional)
                        </label>
                        <input
                           className="input"
                           id="payables"
                           name="payables"
                           type="file"
                           accept=".csv,text/csv"
                        />
                        <span className="hint">
                           Tally&apos;s outstanding payables, with an unpaid
                           column. Credit on bills unpaid after 180 days is paid
                           back (rule 37) and claimed again once paid.
                        </span>
                     </div>
                     <div className="field">
                        <label htmlFor="legalName">
                           Business name (optional)
                        </label>
                        <input
                           className="input"
                           id="legalName"
                           name="legalName"
                           maxLength={80}
                        />
                     </div>
                     <div>
                        <button className="btn primary" type="submit">
                           Import and check
                        </button>
                     </div>
                  </form>
               </section>
               <section className="panel" aria-labelledby="photo-title">
                  <header>
                     <h2 id="photo-title">A bill on paper</h2>
                     <span className="meta">
                        Read by Gemini, checked before booking
                     </span>
                  </header>
                  <form action={uploadPhoto} className="photo-form">
                     <div className="field">
                        <label htmlFor="photo">Photo or PDF of the bill</label>
                        <input
                           className="input"
                           id="photo"
                           name="photo"
                           type="file"
                           accept="image/jpeg,image/png,image/webp,application/pdf"
                           capture="environment"
                        />
                        <span className="hint">
                           Booked only if the GSTIN passes its checksum and the
                           tax adds up to the total.
                        </span>
                     </div>
                     <div>
                        <button className="btn" type="submit">
                           Read and book
                        </button>
                     </div>
                  </form>
               </section>
               {client?.code ? <Arrivals /> : null}
               {client?.code ? (
                  <section className="panel" aria-labelledby="code-title">
                     <header>
                        <h2 id="code-title">Your access code</h2>
                     </header>
                     <span className="code-value">{client.code}</span>
                     <p className="muted">
                        It opens these books on any device. Keep it like a key:
                        anyone with it can see your bills.
                     </p>
                  </section>
               ) : (
                  <section className="panel" aria-labelledby="reset-title">
                     <header>
                        <h2 id="reset-title">Start over</h2>
                     </header>
                     <p className="muted">
                        Replace everything with a fresh demo client: new bills,
                        no decisions, nothing sent.
                     </p>
                     <form action={resetDemo} className="reset-form">
                        <button className="btn danger" type="submit">
                           Reset the demo
                        </button>
                     </form>
                  </section>
               )}
            </div>
            <div className="span-5 stack">
               <section className="panel" aria-labelledby="using-title">
                  <header>
                     <h2 id="using-title">Working from</h2>
                     <span className="meta">
                        {plural(ws.inputs.register.length, 'booked bill')}
                     </span>
                  </header>
                  <ul className="rows">
                     {ws.inputs.sources.slice(0, 6).map((s, i) => (
                        <li className="row" key={`${s.at}-${i}`}>
                           <div className="row-main">
                              <div className="row-title">{s.name}</div>
                              <div className="row-sub">
                                 {plural(s.rows, 'row')} · {formatInstant(s.at)}
                                 {s.notes[0] ? ` · ${s.notes[0]}` : ''}
                              </div>
                           </div>
                           <Pill tone="neutral">{s.kind}</Pill>
                        </li>
                     ))}
                  </ul>
               </section>
               <section className="panel" aria-labelledby="samples-title">
                  <header>
                     <h2 id="samples-title">Sample files</h2>
                  </header>
                  <ul className="rows">
                     {SAMPLES.map(([file, label]) => (
                        <li className="row" key={file}>
                           <div className="row-main">{label}</div>
                           <a
                              className="card-link"
                              href={`/samples/${file}`}
                              download
                           >
                              Download
                           </a>
                        </li>
                     ))}
                  </ul>
               </section>
               <section className="panel" aria-labelledby="sales-title">
                  <header>
                     <h2 id="sales-title">Tax on sales this month</h2>
                     <span className="meta">
                        From your sales register or GSTR-1
                     </span>
                  </header>
                  <form action={saveSales} className="sales-form">
                     {SALES_FIELDS.map(([name, label]) => (
                        <div className="field" key={name}>
                           <label htmlFor={name}>{label} (₹)</label>
                           <input
                              className="input num"
                              id={name}
                              name={name}
                              inputMode="decimal"
                              defaultValue={salesValue[name]}
                           />
                        </div>
                     ))}
                     <div className="sales-save">
                        <button className="btn" type="submit">
                           Save
                        </button>
                     </div>
                  </form>
               </section>
            </div>
         </div>
      </>
   );
}

/**
 * Purpose: how to let bills come in without uploading them.
 */
function Arrivals() {
   return (
      <section className="panel" aria-labelledby="arrive-title">
         <header>
            <h2 id="arrive-title">Let bills arrive by themselves</h2>
         </header>
         <p className="muted">
            Suppliers email you most bills. A small Gmail script looks for new
            ones every hour and sends them here; each is read, checked, and
            booked only if it is made out to your GSTIN.
         </p>
         <ol className="plain-steps">
            <li>
               <a href="/samples/gmail-bills.gs" download>
                  Download the script
               </a>{' '}
               and paste it into a new project at script.google.com.
            </li>
            <li>Put in this site&rsquo;s address and your access code.</li>
            <li>
               Run <span className="mono">start</span> once and allow it to read
               your mail.
            </li>
         </ol>
         <p className="muted">
            Accounts software that can post a file on a schedule can send its
            purchase register or GSTR-2B to the same place. The GST portal has
            no open door for this: you still download GSTR-2B yourself.
         </p>
      </section>
   );
}
