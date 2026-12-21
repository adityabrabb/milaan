/**
 * The month as a journey.
 *
 * Purpose: turn the workspace into the four steps an owner walks
 * through every month (files in, fix the books, chase suppliers, file
 * the return), each with its state and the one thing to do next. The
 * screens read this instead of piecing the month together themselves.
 */
import { toSendByOwner } from '@/firm/delivery';
import { filingFor, isFiled, referenceName } from '@/firm/filing';
import type { Proposal, ProposalKind, Workspace } from '@/firm/types';
import type { Gstr3bDraft } from '@/domain/returns/gstr3b';
import type { ReconSummary } from '@/domain/recon/summary';

export const STEP_IDS = ['files', 'books', 'suppliers', 'file'] as const;
export type StepId = (typeof STEP_IDS)[number];

// ----- done: nothing left; yours: waiting on the owner; waiting: on
// ----- someone else; locked: an earlier step must finish first.
export type StepState = 'done' | 'yours' | 'waiting' | 'locked';

export interface JourneyStep {
   id: StepId;
   title: string;
   state: StepState;
   pending: number; // decisions waiting on the owner in this step
   line: string; // one plain sentence on where the step stands
   quiet?: boolean; // nothing to look at yet, so no link
}

// ----- Which proposals belong to which step.
export const STEP_KINDS: Record<StepId, ProposalKind[]> = {
   files: [],
   books: ['FIX_BOOKS', 'BOOK_FROM_2B'],
   suppliers: ['SEND_FOLLOWUP'],
   file: ['FILE_GSTR3B'],
};

/**
 * Purpose: the pending proposals of one step, largest credit first.
 */
export function pendingFor(ws: Workspace, step: StepId): Proposal[] {
   const kinds = STEP_KINDS[step];
   return ws.proposals
      .filter((p) => p.status === 'pending' && kinds.includes(p.kind))
      .sort((a, b) => b.creditImpact - a.creditImpact);
}

/**
 * Purpose: "1 thing" or "3 things", for the step lines.
 */
function count(n: number, word: string): string {
   return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * Purpose: the four steps for the month in the workspace.
 */
export function buildJourney(
   ws: Workspace,
   summary: ReconSummary,
   draft: Gstr3bDraft,
): JourneyStep[] {
   const bills = ws.inputs.register.length;
   const books = pendingFor(ws, 'books').length;
   const chase = pendingFor(ws, 'suppliers').length;
   const filing = pendingFor(ws, 'file').length;
   const filed = filingFor(ws, ws.period);
   const unsent = toSendByOwner(ws).length;

   const files: JourneyStep = {
      id: 'files',
      title: 'Bring your files',
      state: bills > 0 ? 'done' : 'yours',
      pending: 0,
      line:
         bills > 0
            ? `${count(bills, 'bill')} from your books, checked against GSTR-2B.`
            : 'Upload the purchase register and GSTR-2B.',
   };
   const booksStep: JourneyStep = {
      id: 'books',
      title: 'Fix your books',
      state: books > 0 ? 'yours' : 'done',
      pending: books,
      line:
         books > 0
            ? `${count(books, 'set')} of corrections ready for your yes.`
            : 'Your books agree with GSTR-2B.',
   };
   let suppliersState: StepState = 'done';
   let suppliersLine = 'No supplier holds up your credit.';
   if (chase > 0) {
      suppliersState = 'yours';
      suppliersLine = `${count(chase, 'message')} drafted to suppliers.`;
   } else if (unsent > 0) {
      suppliersState = 'yours';
      suppliersLine = `${count(unsent, 'approved message')} for you to send.`;
   } else if (summary.suppliersToChase > 0) {
      suppliersState = 'waiting';
      suppliersLine =
         `Waiting on ${count(summary.suppliersToChase, 'supplier')}. ` +
         'Milaan checks again every day.';
   }
   const suppliersStep: JourneyStep = {
      id: 'suppliers',
      title: 'Chase suppliers',
      state: suppliersState,
      pending: chase,
      line: suppliersLine,
   };
   let fileState: StepState = 'locked';
   let fileLine = 'Opens once your books are fixed.';
   if (filed && !isFiled(filed)) {
      fileState = 'yours';
      fileLine =
         'You approved it. File it on the GST portal and enter the ' +
         `${referenceName(filed)} here.`;
   } else if (filed) {
      fileState = 'done';
      fileLine =
         filed.form === 'PMT06'
            ? 'Paid for the month.'
            : 'Filed for the month.';
   } else if (filing > 0) {
      fileState = 'yours';
      fileLine = 'The return is drafted and ready for your yes.';
   } else if (draft.canFile) {
      fileState = 'waiting';
      fileLine = 'Milaan is preparing the return.';
   }
   const fileStep: JourneyStep = {
      id: 'file',
      title: draft?.form === 'PMT06' ? 'Pay by PMT-06' : 'File GSTR-3B',
      state: fileState,
      pending: filing,
      line: fileLine,
   };
   return [files, booksStep, suppliersStep, fileStep];
}

/**
 * Purpose: the four steps for a new client before any files arrive:
 * bringing the files is the only thing to do.
 */
export function firstJourney(): JourneyStep[] {
   const locked = (id: StepId, title: string, line: string): JourneyStep => ({
      id,
      title,
      state: 'locked',
      pending: 0,
      line,
      quiet: true,
   });
   return [
      {
         id: 'files',
         title: 'Bring your files',
         state: 'yours',
         pending: 0,
         line: 'Upload the purchase register and GSTR-2B.',
      },
      locked('books', 'Fix your books', 'Opens once your files are in.'),
      locked('suppliers', 'Chase suppliers', 'Opens once your files are in.'),
      locked('file', 'File GSTR-3B', 'Opens once your books are fixed.'),
   ];
}

/**
 * Purpose: the step the owner should do now: the first one waiting on
 * them, or null when nothing is.
 */
export function currentStep(steps: JourneyStep[]): JourneyStep | null {
   return steps.find((s) => s.state === 'yours') ?? null;
}

/**
 * Purpose: the step after this one with a decision waiting on the
 * owner.
 */
export function nextStepAfter(
   steps: JourneyStep[],
   id: StepId,
): JourneyStep | null {
   const at = steps.findIndex((s) => s.id === id);
   return (
      steps.slice(at + 1).find((s) => s.state === 'yours' && s.pending > 0) ??
      null
   );
}

/**
 * Purpose: read a step id from a query string, or null.
 */
export function asStepId(value: string | undefined): StepId | null {
   return STEP_IDS.find((id) => id === value) ?? null;
}
