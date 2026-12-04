'use client';
/**
 * Sidebar links.
 *
 * Purpose: the firm's screens, with the current one marked and the
 * count of actions waiting for the owner on the Actions item.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/Icons';

interface NavEntry {
   href: string;
   label: string;
   icon: IconName;
}

const WORK: NavEntry[] = [
   { href: '/', label: 'Overview', icon: 'overview' },
   { href: '/actions', label: 'Actions', icon: 'actions' },
   { href: '/bills', label: 'Bills', icon: 'bills' },
   { href: '/suppliers', label: 'Suppliers', icon: 'suppliers' },
   { href: '/return', label: 'GSTR-3B', icon: 'return' },
];

const PROOF: NavEntry[] = [
   { href: '/runs', label: 'Run log', icon: 'runs' },
   { href: '/evidence', label: 'Evidence', icon: 'evidence' },
   { href: '/upload', label: 'Your files', icon: 'upload' },
];

/**
 * Purpose: both nav groups.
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
         <p className="group-label">This month</p>
         {WORK.map(item)}
         <p className="group-label">How it works</p>
         {PROOF.map(item)}
      </nav>
   );
}
