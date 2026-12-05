'use client';
/**
 * Sidebar links.
 *
 * Purpose: the three screens an owner uses every month, then the
 * screens for a closer look and for how Milaan works, with the
 * current one marked and the decisions waiting on "To approve".
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icons';

interface NavEntry {
   href: string;
   label: string;
   icon: IconName;
}

const MAIN: NavEntry[] = [
   { href: '/', label: 'Your month', icon: 'overview' },
   { href: '/actions', label: 'To approve', icon: 'actions' },
   { href: '/return', label: 'GSTR-3B return', icon: 'return' },
   { href: '/sales', label: 'GSTR-1 sales', icon: 'sales' },
];

const CLOSER: NavEntry[] = [
   { href: '/bills', label: 'Bills', icon: 'bills' },
   { href: '/suppliers', label: 'Suppliers', icon: 'suppliers' },
   { href: '/upload', label: 'Your files', icon: 'upload' },
];

const PROOF: NavEntry[] = [
   { href: '/runs', label: 'Run log', icon: 'runs' },
   { href: '/evidence', label: 'Evidence', icon: 'evidence' },
];

/**
 * Purpose: the three nav groups.
 */
export function NavLinks({ pending }: { pending: number }) {
   const path = usePathname();
   const item = (entry: NavEntry) => {
      const current =
         entry.href === '/' ? path === '/' : path.startsWith(entry.href);
      return (
         <Link
            key={entry.href}
            href={entry.href}
            className="nav-item"
            aria-current={current ? 'page' : undefined}
         >
            <Icon name={entry.icon} />
            {entry.label}
            {entry.href === '/actions' && pending > 0 ? (
               <span className="nav-count" aria-label={`${pending} waiting`}>
                  {pending}
               </span>
            ) : null}
         </Link>
      );
   };
   return (
      <nav aria-label="Main">
         {MAIN.map(item)}
         <p className="group-label">Look closer</p>
         {CLOSER.map(item)}
         <p className="group-label">How Milaan works</p>
         {PROOF.map(item)}
      </nav>
   );
}
