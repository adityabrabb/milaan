/**
 * The month under the business's filing scheme.
 *
 * Purpose: turn the month's GSTR-3B draft into what is actually due.
 * A monthly filer files it as it is. A quarterly filer (QRMP) pays the
 * month's tax by challan PMT-06 in the first two months of a quarter,
 * and files the quarter's GSTR-3B after the third: all three months
 * added up, less what PMT-06 deposited (see quarter.ts).
 * Simplification (stated in the UI): each month's PMT-06 pays exactly
 * that month's tax after credit (the self-assessment method).
 */
import { daysBetween } from '@/domain/gst/period';
import {
   formFor,
   qrmpDueDate,
   quarterLabel,
   type FilingForm,
   type FilingScheme,
} from '@/domain/gst/qrmp';
import type { FilingCheck, Gstr3bDraft } from '@/domain/returns/gstr3b';
import { quarterDraft, type PaidMonth } from '@/domain/returns/quarter';
import { plural } from '@/lib/text';

const NAME: Record<FilingForm, string> = {
   GSTR3B: 'GSTR-3B',
   PMT06: 'PMT-06 payment',
   'GSTR3B-Q': 'quarterly GSTR-3B',
};

/**
 * Purpose: what the owner is asked to approve, in words.
 */
export function formName(draft: Gstr3bDraft): string {
   return NAME[draft.form ?? 'GSTR3B'];
}

/**
 * Purpose: the deadline check, against the scheme's due date.
 */
function deadlineCheck(daysLeft: number): FilingCheck {
   return {
      id: 'deadline',
      status: daysLeft < 0 ? 'warn' : 'pass',
      message:
         daysLeft < 0
            ? `${plural(-daysLeft, 'day')} past the due date: interest ` +
              'applies.'
            : `${plural(daysLeft, 'day')} to the due date.`,
   };
}

/**
 * Purpose: the draft as due under the scheme. `paid` is the quarter's
 * earlier months: what PMT-06 deposited and the figures behind it.
 */
export function applyScheme(
   draft: Gstr3bDraft,
   scheme: FilingScheme,
   stateCode: string,
   paid: PaidMonth[],
   todayIso: string,
): Gstr3bDraft {
   const form = formFor(scheme, draft.period);
   if (form === 'GSTR3B') return { ...draft, form };
   const dueDate = qrmpDueDate(draft.period, stateCode);
   const daysLeft = daysBetween(todayIso, dueDate);
   const quarter = quarterLabel(draft.period);
   const checks = draft.checks.map((c) =>
      c.id === 'deadline' ? deadlineCheck(daysLeft) : c,
   );
   const due = { ...draft, form, quarter, dueDate, daysLeft, checks };
   if (form === 'GSTR3B-Q') return quarterDraft(due, paid);
   const note: FilingCheck = {
      id: 'qrmp',
      status: 'pass',
      message:
         'Quarterly filer: this month is paid by challan PMT-06; ' +
         `the return is filed for ${quarter}.`,
   };
   return {
      ...due,
      paidEarlier: paid.reduce((sum, m) => sum + m.cash, 0),
      checks: [...checks, note],
   };
}
