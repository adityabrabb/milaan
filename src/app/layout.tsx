/**
 * Root layout.
 *
 * Purpose: the fonts, the house styles and the page every screen
 * (the welcome page and the signed-in app) renders into.
 */
import type { Metadata, Viewport } from 'next';
import { Anek_Devanagari, Anek_Latin, Kalam } from 'next/font/google';
import type { ReactNode } from 'react';
import './styles/tokens.css';
import './styles/base.css';
import './styles/parts.css';
import './styles/hand.css';
import './styles/start.css';

const anek = Anek_Latin({
   subsets: ['latin'],
   axes: ['wdth'],
   variable: '--font-anek',
});
// ----- The munim's hand: margin notes, in Latin and Devanagari.
const kalam = Kalam({
   subsets: ['latin', 'devanagari'],
   weight: ['400', '700'],
   variable: '--font-hand',
});
const anekDeva = Anek_Devanagari({
   subsets: ['devanagari'],
   axes: ['wdth'],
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

export default function RootLayout({ children }: { children: ReactNode }) {
   return (
      <html
         lang="en-IN"
         className={`${anek.variable} ${anekDeva.variable} ${kalam.variable}`}
      >
         <body>{children}</body>
      </html>
   );
}
