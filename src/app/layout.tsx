/**
 * App shell.
 *
 * Purpose: fonts, the sidebar (mark, the client being served, the
 * screens) and the canvas every screen renders into. On a phone the
 * sidebar folds behind a menu that works without script.
 */
import type { Metadata, Viewport } from 'next';
import { Anek_Devanagari, Anek_Latin } from 'next/font/google';
import type { ReactNode } from 'react';
import { Icon } from '@/components/Icons';
import { Mark } from '@/components/Mark';
import { NavLinks } from '@/components/NavLinks';
import { periodLabel } from '@/domain/gst/period';
import { getFirm } from '@/server/view';
import './styles/tokens.css';
import './styles/base.css';
import './styles/parts.css';

const anek = Anek_Latin({
   subsets: ['latin'],
   weight: ['400', '500', '600', '700'],
   variable: '--font-anek',
});
const anekDeva = Anek_Devanagari({
   subsets: ['devanagari'],
   weight: ['400', '500'],
   variable: '--font-anek-deva',
});

export const metadata: Metadata = {
   title: 'Milaan — the AI GST firm',
   description:
      'Matches your purchase bills with GSTR-2B, chases suppliers, ' +
      'prepares GSTR-3B. You approve; it does the rest.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };
export const dynamic = 'force-dynamic';

export default async function RootLayout({
   children,
}: {
   children: ReactNode;
}) {
   const { ws } = await getFirm();
   const pending = ws.proposals.filter((p) => p.status === 'pending').length;
   return (
      <html lang="en-IN" className={`${anek.variable} ${anekDeva.variable}`}>
         <body>
            <a className="skip" href="#main">
               Skip to content
            </a>
            <div className="topbar">
               <span className="brand">
                  <Mark size={24} />
                  <span className="brand-name">Milaan</span>
               </span>
               <a
                  className="btn menu-toggle"
                  href="#nav"
                  aria-label="Open menu"
               >
                  <Icon name="menu" />
               </a>
            </div>
            <div className="app">
               <aside className="sidebar" id="nav" aria-label="Milaan">
                  <div className="brand">
                     <Mark />
                     <div>
                        <div className="brand-name">Milaan</div>
                        <div className="brand-deva" lang="hi">
                           मिलान · the AI GST firm
                        </div>
                     </div>
                  </div>
                  <div className="client">
                     <div className="client-name">{ws.business.legalName}</div>
                     <div className="client-meta">
                        <span className="mono">{ws.business.gstin}</span>
                        <br />
                        Return for {periodLabel(ws.period)}
                     </div>
                  </div>
                  <NavLinks pending={pending} />
                  <p className="sidebar-foot">
                     Demo client with generated bills. Sending and filing are
                     simulated.
                  </p>
                  <a className="btn menu-toggle" href="#main">
                     <Icon name="close" /> Close menu
                  </a>
               </aside>
               <main className="canvas" id="main">
                  {children}
               </main>
            </div>
         </body>
      </html>
   );
}
