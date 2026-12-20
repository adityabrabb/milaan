/**
 * Welcome.
 *
 * Purpose: the firm's front door. A new business registers with its
 * name and GSTIN; a client signs in with its access code; a browser
 * that has opened clients before lists them; anyone just looking opens
 * the demo shop without signing up.
 */
import type { Metadata } from 'next';
import { InkTick, Note, Stamp } from '@/components/Hand';
import { Tick } from '@/components/Mark';
import { deviceClients } from '@/server/clients';
import {
   forgetDevice,
   openDemo,
   openRemembered,
   registerBusiness,
   signIn,
} from '@/server/session-actions';

export const metadata: Metadata = { title: 'Milaan — sign in' };

// ----- What the firm does, in the order it does it, as the cover
// ----- lists it: Devanagari numerals, as in a khata.
const DUTIES = [
   ['१', 'Matches every bill with GSTR-2B'],
   ['२', 'Corrects your books'],
   ['३', 'Chases suppliers, in English and Hindi'],
   ['४', 'Drafts GSTR-3B for your yes'],
] as const;

const GSTIN_LENGTH = 15;
const CODE_FIELD_LENGTH = 14; // 12 characters and 2 dashes

export default async function StartPage({
   searchParams,
}: {
   searchParams: Promise<{ error?: string }>;
}) {
   const { error } = await searchParams;
   const known = await deviceClients();
   return (
      <div className="start">
         <section className="start-cover" aria-labelledby="start-title">
            <div className="start-mark">
               <span className="start-word" lang="hi">
                  मिलान
               </span>
               <Tick />
            </div>
            <p className="start-line">Milaan · the AI GST firm</p>
            <h1 id="start-title">
               A GST firm that does the month&rsquo;s work. You only say yes.
            </h1>
            <ol className="start-duties">
               {DUTIES.map(([n, duty]) => (
                  <li key={n}>
                     <span className="start-n" lang="hi">
                        {n}
                     </span>
                     {duty}
                  </li>
               ))}
            </ol>
            <p className="start-foot">
               Nothing is sent, changed or filed without your yes. In the demo
               shop, sending and filing are simulated.
            </p>
            <div className="stitches" aria-hidden="true" />
         </section>

         <main className="start-desk" id="main">
            {error ? (
               <p className="notice warn" role="alert">
                  {error}
               </p>
            ) : null}

            <form action={openDemo} className="start-demo">
               <Stamp tone="red">No sign-up</Stamp>
               <div>
                  <h2>Just looking?</h2>
                  <p>
                     Open Demo Kirana Mart: a month of generated bills with
                     every common mistake planted.
                  </p>
               </div>
               <button className="btn primary" type="submit">
                  Open the demo shop
               </button>
            </form>

            {known.length > 0 ? (
               <section className="panel" aria-labelledby="known-title">
                  <header>
                     <h2 id="known-title">Your clients on this device</h2>
                     <form action={forgetDevice}>
                        <button className="link-btn" type="submit">
                           Forget this device
                        </button>
                     </form>
                  </header>
                  <ul className="rows">
                     {known.map((c) => (
                        <li className="row" key={c.id}>
                           <div className="row-main">
                              <div className="row-title">{c.legalName}</div>
                              <div className="row-sub mono">{c.gstin}</div>
                           </div>
                           <form action={openRemembered}>
                              <input type="hidden" name="id" value={c.id} />
                              <button className="btn" type="submit">
                                 Open
                              </button>
                           </form>
                        </li>
                     ))}
                  </ul>
               </section>
            ) : null}

            <div className="start-forms">
               <section className="panel" aria-labelledby="register-title">
                  <header>
                     <h2 id="register-title">New client</h2>
                     <Note>register in a minute</Note>
                  </header>
                  <form action={registerBusiness} className="start-form">
                     <label>
                        Business name
                        <input
                           name="legalName"
                           required
                           maxLength={80}
                           autoComplete="organization"
                           placeholder="As on your GST certificate"
                        />
                     </label>
                     <label>
                        GSTIN
                        <input
                           className="mono"
                           name="gstin"
                           required
                           minLength={GSTIN_LENGTH}
                           maxLength={GSTIN_LENGTH}
                           autoCapitalize="characters"
                           spellCheck={false}
                           placeholder="15 characters"
                        />
                     </label>
                     <fieldset>
                        <legend>Start with</legend>
                        <label className="choice">
                           <input
                              type="radio"
                              name="start"
                              value="files"
                              defaultChecked
                           />
                           My own files (purchase register and GSTR-2B)
                        </label>
                        <label className="choice">
                           <input type="radio" name="start" value="sample" />
                           Sample bills under my name, to look around
                        </label>
                     </fieldset>
                     <fieldset>
                        <legend>You file GSTR-3B</legend>
                        <label className="choice">
                           <input
                              type="radio"
                              name="filing"
                              value="monthly"
                              defaultChecked
                           />
                           Every month
                        </label>
                        <label className="choice">
                           <input
                              type="radio"
                              name="filing"
                              value="quarterly"
                           />
                           Every quarter (QRMP: turnover up to ₹5 crore, tax
                           paid monthly by PMT-06)
                        </label>
                     </fieldset>
                     <button className="btn primary" type="submit">
                        Register and open my books
                     </button>
                     <p className="muted small">
                        You get an access code that opens your books on any
                        device. There is no password to forget.
                     </p>
                  </form>
               </section>

               <section className="panel" aria-labelledby="signin-title">
                  <header>
                     <h2 id="signin-title">Already a client</h2>
                     <InkTick className="start-tick" />
                  </header>
                  <form action={signIn} className="start-form">
                     <label>
                        Access code
                        <input
                           className="mono code-input"
                           name="code"
                           required
                           maxLength={CODE_FIELD_LENGTH}
                           autoCapitalize="characters"
                           autoComplete="off"
                           spellCheck={false}
                           placeholder="XXXX-XXXX-XXXX"
                        />
                     </label>
                     <button className="btn primary" type="submit">
                        Open my books
                     </button>
                     <p className="muted small">
                        Your accountant can open every client they serve from
                        the same device.
                     </p>
                  </form>
               </section>
            </div>
         </main>
      </div>
   );
}
