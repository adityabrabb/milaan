/**
 * App shell.
 *
 * Purpose: the signed-in app: the sidebar (mark, the client being
 * served, the screens, switching client) and the canvas every screen
 * renders into. On a phone the sidebar folds behind a menu that works
 * without script. Anyone not signed in is sent to the welcome page.
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icons';
import { Tick } from '@/components/Mark';
import { NavLinks } from '@/components/NavLinks';
import { periodLabel } from '@/domain/gst/period';
import { activeClient, DEMO_CLIENT } from '@/server/clients';
import { signOut } from '@/server/session-actions';
import { getFirm } from '@/server/view';

export default async function AppLayout({ children }: { children: ReactNode }) {
   const { ws } = await getFirm();
   const demo = (await activeClient())?.id === DEMO_CLIENT;
   const pending = ws.proposals.filter((p) => p.status === 'pending').length;
   return (
      <>
         <a className="skip" href="#main">
            Skip to content
         </a>
         <div className="topbar">
            <span className="brand">
               <span className="brand-name" lang="hi">
                  मिलान
               </span>
               <Tick />
               <span className="visually-hidden">Milaan</span>
            </span>
            <a className="btn menu-toggle" href="#nav" aria-label="Open menu">
               <Icon name="menu" />
            </a>
         </div>
         <div className="app">
            <aside className="sidebar" id="nav" aria-label="Milaan">
               <div className="binding">
                  <div className="binding-word" lang="hi">
                     मिलान
                  </div>
                  <Tick />
                  <div className="binding-line">Milaan · the AI GST firm</div>
                  <div className="stitches" aria-hidden="true" />
               </div>
               <div className="client">
                  <div className="client-name">{ws.business.legalName}</div>
                  <div className="client-meta">
                     <span className="mono">{ws.business.gstin}</span>
                     <br />
                     Return for {periodLabel(ws.period)}
                  </div>
                  <div className="client-switch">
                     <Link href="/start">Switch client</Link>
                     <form action={signOut}>
                        <button type="submit">Sign out</button>
                     </form>
                  </div>
               </div>
               <NavLinks pending={pending} />
               <p className="sidebar-foot">
                  {demo
                     ? 'Demo shop with generated bills. '
                     : 'Your books, under your access code. '}
                  Sending and filing are simulated.
               </p>
               <a className="btn menu-toggle" href="#main">
                  <Icon name="close" /> Close menu
               </a>
            </aside>
            <main className="canvas" id="main">
               {children}
            </main>
         </div>
      </>
   );
}
