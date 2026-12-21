/**
 * Display words.
 *
 * Purpose: the trade's own words for every finding, group, action and
 * status, and the small text helpers every page shares, kept in one
 * place so no page invents its own.
 */
import type { FindingKind } from '@/domain/recon/types';
import type { ProposalKind, ProposalStatus, StepStatus } from '@/firm/types';

export type Tone = 'neutral' | 'pos' | 'neg' | 'warn' | 'ink';

// ----- Findings in the owner's words, and the pill tone of each.
export const KIND_LABEL: Record<FindingKind, string> = {
   MATCHED: 'Matched',
   MATCHED_FUZZY: 'Matched, number typed differently',
   GSTIN_TYPO: 'GSTIN typo in books',
   TAX_HEAD_MISMATCH: 'Wrong tax head',
   VALUE_MISMATCH: 'Amount differs',
   NEXT_PERIOD: 'Filed late, claim next month',
   MISSING_IN_2B: 'Supplier has not filed',
   MISSING_IN_BOOKS: 'In 2B, not in books',
   DUPLICATE_IN_BOOKS: 'Booked twice',
   ITC_BLOCKED: 'Credit not available',
   TIME_BARRED: 'Past the time limit',
   REVERSE_CHARGE: 'Reverse charge: you pay, then claim',
};

// ----- Bills grouped by who has to act; the order is the strip's.
export const GROUPS = [
   {
      id: 'clear',
      label: 'Clear to claim',
      kinds: ['MATCHED', 'MATCHED_FUZZY'],
   },
   {
      id: 'books',
      label: 'Fix in your books',
      kinds: [
         'GSTIN_TYPO',
         'TAX_HEAD_MISMATCH',
         'DUPLICATE_IN_BOOKS',
         'MISSING_IN_BOOKS',
      ],
   },
   {
      id: 'supplier',
      label: 'Waiting on supplier',
      kinds: ['MISSING_IN_2B', 'VALUE_MISMATCH'],
   },
   {
      id: 'rcm',
      label: 'Reverse charge',
      kinds: ['REVERSE_CHARGE'],
   },
   { id: 'later', label: 'Claim next month', kinds: ['NEXT_PERIOD'] },
   {
      id: 'blocked',
      label: 'Not claimable',
      kinds: ['ITC_BLOCKED', 'TIME_BARRED'],
   },
] as const satisfies readonly {
   id: string;
   label: string;
   kinds: readonly FindingKind[];
}[];

export type GroupId = (typeof GROUPS)[number]['id'];

/**
 * Purpose: the group a finding kind belongs to.
 */
export function groupOf(kind: FindingKind): GroupId {
   const hit = GROUPS.find((g) =>
      (g.kinds as readonly string[]).includes(kind),
   );
   return hit?.id ?? 'clear';
}

export const GROUP_TONE: Record<GroupId, Tone> = {
   clear: 'pos',
   books: 'ink',
   supplier: 'neg',
   rcm: 'pos',
   later: 'neutral',
   blocked: 'warn',
};

export const PROPOSAL_LABEL: Record<ProposalKind, string> = {
   SEND_FOLLOWUP: 'Supplier follow-up',
   FIX_BOOKS: 'Book fixes',
   BOOK_FROM_2B: 'Bills to book',
   FILE_GSTR3B: 'Return filing',
};

export const STATUS_LABEL: Record<ProposalStatus, string> = {
   pending: 'Waiting for you',
   executed: 'Done',
   rejected: 'Rejected',
   failed: 'Failed',
   superseded: 'Replaced',
};

export const STATUS_TONE: Record<ProposalStatus, Tone> = {
   pending: 'warn',
   executed: 'pos',
   rejected: 'neutral',
   failed: 'neg',
   superseded: 'neutral',
};

export const STEP_TONE: Record<StepStatus, Tone> = {
   ok: 'pos',
   fallback: 'warn',
   failed: 'neg',
   skipped: 'neutral',
};

export const STAGE_LABEL = {
   ask: 'First ask',
   remind: 'Reminder',
   'hold-payment': 'Holding GST payment',
} as const;

export { dueInWords, plural } from '@/lib/text';

/**
 * Purpose: an ISO date as "4 Dec 2026".
 */
export function formatDate(iso: string): string {
   return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
      'en-IN',
      { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
   );
}

/**
 * Purpose: an ISO instant as "4 Dec, 18:20" in India time.
 */
export function formatInstant(iso: string): string {
   return new Date(iso).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Kolkata',
   });
}
