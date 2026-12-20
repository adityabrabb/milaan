/**
 * Proposals.
 *
 * Purpose: what the firm wants to do after a run, each as a proposal a
 * person approves or rejects: one follow-up per supplier, one bundle of
 * mechanical book fixes, one bundle of 2B bills to book, and the
 * return filing once nothing blocks it. Every proposal has an
 * idempotency key built from what it would do, so the same action is
 * never proposed (or executed) twice.
 */
import { formatRupees } from '@/domain/gst/format';
import { creditOf, zeroCredit } from '@/domain/gst/money';
import { periodLabel } from '@/domain/gst/period';
import type { Gstr3bDraft } from '@/domain/returns/gstr3b';
import type { CorrectionPlan } from '@/firm/corrections';
import { shortHash } from '@/firm/hash';
import { plural } from '@/lib/text';
import type {
   BookCorrection,
   PlannedFollowUp,
   ProposalKind,
   ProposalPayload,
   SupplierProfile,
} from '@/firm/types';

// ----- A proposal before it enters the queue.
export interface ProposalDraft {
   key: string;
   target: string; // what it acts on; a newer draft supersedes an older
   kind: ProposalKind;
   title: string;
   detail: string;
   creditImpact: number;
   payload: ProposalPayload;
}

export interface ProposalInputs {
   period: string;
   followUps: PlannedFollowUp[];
   corrections: CorrectionPlan;
   draft: Gstr3bDraft;
   suppliers: Record<string, SupplierProfile>;
   emailFirst?: boolean; // email goes out by itself, so prefer it
}

/**
 * Purpose: every proposal a run produces, most credit first within
 * each kind; filing last.
 */
export function buildProposals(inputs: ProposalInputs): ProposalDraft[] {
   const drafts = inputs.followUps.map((f) =>
      followUpDraft(
         inputs.period,
         f,
         inputs.suppliers[f.supplierGstin],
         inputs.emailFirst ?? false,
      ),
   );
   const fix = booksDraft(inputs.period, 'FIX_BOOKS', inputs.corrections.fixes);
   const add = booksDraft(
      inputs.period,
      'BOOK_FROM_2B',
      inputs.corrections.additions,
   );
   if (fix) drafts.push(fix);
   if (add) drafts.push(add);
   if (inputs.draft.canFile) drafts.push(filingDraft(inputs.draft));
   return drafts;
}

/**
 * Purpose: a supplier follow-up, sent where a contact is known.
 */
function followUpDraft(
   period: string,
   f: PlannedFollowUp,
   profile: SupplierProfile | undefined,
   emailFirst: boolean,
): ProposalDraft {
   const invoiceNos = f.bills.map((b) => b.invoiceNo);
   const phone = profile?.phone ?? null;
   const email = profile?.email ?? null;
   const byEmail = email !== null && (emailFirst || phone === null);
   const channel = byEmail ? 'email' : phone ? 'whatsapp' : 'manual';
   const to = byEmail ? email : phone;
   return {
      key:
         `followup:${period}:${f.supplierGstin}:${f.stage}:` +
         shortHash([invoiceNos, to]),
      target: `followup:${f.supplierGstin}`,
      kind: 'SEND_FOLLOWUP',
      title: `${stageVerb(f.stage)} ${f.supplierName}`,
      detail:
         `${plural(f.bills.length, 'bill')} missing or short in 2B, ` +
         `${formatRupees(f.creditAtRisk)} credit held up.`,
      creditImpact: f.creditAtRisk,
      payload: {
         kind: 'SEND_FOLLOWUP',
         followUp: {
            supplierGstin: f.supplierGstin,
            supplierName: f.supplierName,
            stage: f.stage,
            channel,
            to,
            message: f.message,
            invoiceNos,
            creditAtRisk: f.creditAtRisk,
         },
      },
   };
}

/**
 * Purpose: a bundle of register edits, or null when there are none.
 */
function booksDraft(
   period: string,
   kind: 'FIX_BOOKS' | 'BOOK_FROM_2B',
   corrections: BookCorrection[],
): ProposalDraft | null {
   if (corrections.length === 0) return null;
   const credit = corrections.reduce(
      (s, c) => s + creditOf((c.after ?? c.before)?.tax ?? zeroCredit()),
      0,
   );
   const fixing = kind === 'FIX_BOOKS';
   return {
      key:
         `${kind.toLowerCase()}:${period}:` +
         shortHash(corrections.map((c) => [c.findingId, c.after, c.before])),
      target: `${kind.toLowerCase()}:${period}`,
      kind,
      title: fixing
         ? `Fix ${plural(corrections.length, 'entry', 'entries')} ` +
           'in the purchase register'
         : `Book ${plural(corrections.length, 'bill')} found only in 2B`,
      detail: fixing
         ? 'Mistyped GSTINs, wrong tax heads and duplicate bookings.'
         : 'Suppliers reported these to you; confirm they are genuine ' +
           'purchases before booking (else report GSTIN misuse).',
      creditImpact: Math.round(credit),
      payload: { kind, corrections },
   };
}

/**
 * Purpose: the GSTR-3B filing.
 */
function filingDraft(draft: Gstr3bDraft): ProposalDraft {
   const itcClaimed = creditOf(draft.setOff.creditUsed);
   return {
      key:
         `file:${draft.period}:` +
         shortHash([draft.itcAvailable, draft.outward, draft.cashTotal]),
      target: `file:${draft.period}`,
      kind: 'FILE_GSTR3B',
      title:
         draft.form === 'PMT06'
            ? `Pay PMT-06 for ${periodLabel(draft.period)}`
            : draft.form === 'GSTR3B-Q'
              ? `File GSTR-3B for ${draft.quarter ?? periodLabel(draft.period)}`
              : `File GSTR-3B for ${periodLabel(draft.period)}`,
      detail:
         `Pay ${formatRupees(draft.cashTotal)} in cash after using ` +
         `${formatRupees(itcClaimed)} of credit. Due ${draft.dueDate}.`,
      creditImpact: itcClaimed,
      payload: {
         kind: 'FILE_GSTR3B',
         filing: {
            period: draft.period,
            cashTotal: draft.cashTotal,
            itcClaimed,
            draft,
         },
      },
   };
}

/**
 * Purpose: verb for a proposal title by ladder stage.
 */
function stageVerb(stage: PlannedFollowUp['stage']): string {
   if (stage === 'ask') return 'Ask';
   if (stage === 'remind') return 'Remind';
   return 'Hold GST payment to';
}
