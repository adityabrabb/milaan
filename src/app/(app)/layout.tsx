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
import { isLive } from '@/firm/delivery';
import { activeClient } from '@/server/clients';
import { signOut } from '@/server/session-actions';
import { getFirm } from '@/server/view';

export default async function AppLayout({ children }: { children: ReactNode }) {
   const { ws } = await getFirm();
   const demo = (await activeClient())?.demo ?? false;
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
                     ? 'Your own demo shop with generated bills. Sending and filing are simulated.'
                     : isLive(ws)
                       ? 'Your books, under your access code. You file on the GST portal.'
                       : 'Sample bills under your name. Sending and filing are simulated.'}
               </p>
               {isLive(ws) ? null : (
                  <p className="sidebar-more">
                     For the real hand-off,{' '}
                     <Link href="/start">register a business</Link> and upload
                     your files, or our sample ones.
                  </p>
               )}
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
