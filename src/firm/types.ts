/**
 * Firm state.
 *
 * Purpose: everything the AI firm keeps for one client business: its
 * inputs for the month, every run of the pipeline with its step log,
 * the approval queue, what was sent and filed, and an audit trail.
 * Stored as one JSON document.
 */
import type { FollowUp } from '@/domain/chase/followups';
import type { FollowUpMessage } from '@/domain/chase/messages';
import type { ReplyReading } from '@/domain/chase/replies';
import type { OwnerNote } from '@/firm/ownerNote';
import type { FilingForm } from '@/domain/gst/qrmp';
import type { MonthFigures } from '@/domain/returns/quarter';
import type { Sale } from '@/domain/returns/gstr1';
import type { Reversal } from '@/domain/returns/rule37';
import type { Bill, Business } from '@/domain/gst/types';
import type { ReconSummary } from '@/domain/recon/summary';
import type { Finding } from '@/domain/recon/types';
import type { Gstr3bDraft, OutwardSupplies } from '@/domain/returns/gstr3b';

// ----- One uploaded or generated input file.
export interface InputSource {
   kind:
      | 'register'
      | 'gstr2b'
      | 'gstr2b-next'
      | 'sales'
      | 'payables'
      | 'photo'
      | 'demo';
   name: string;
   rows: number;
   at: string; // ISO time
   notes: string[]; // import warnings and skipped rows
}

export interface MonthInputs {
   register: Bill[];
   portal: Bill[];
   nextPortal: Bill[];
   outward: OutwardSupplies;
   payables?: Bill[] | null; // bills still owed to suppliers (rule 37)
   sales?: Sale[] | null; // the sales register, for GSTR-1 and 3.1(a)
   sources: InputSource[];
}

// ----- What the firm knows about a supplier beyond its bills.
export interface SupplierProfile {
   gstin: string;
   name: string;
   gstinValid: boolean;
   entityType: string; // from the PAN's fourth letter
   stateCode: string;
   verifiedBy: string; // 'checksum' or the outside source's name
   website: string | null;
   email: string | null;
   phone: string | null;
   contactSource: string | null; // URL the contact was found on
   checkedAt: string;
}

export type StepStatus = 'ok' | 'fallback' | 'failed' | 'skipped';

export interface StepLog {
   name: string;
   status: StepStatus;
   attempts: number;
   ms: number;
   note: string;
}

export interface PlannedFollowUp extends FollowUp {
   message: FollowUpMessage;
}

export interface RunRecord {
   id: string; // hash of period + inputs: same inputs, same id
   period: string;
   startedAt: string;
   finishedAt: string;
   status: 'ok' | 'failed';
   trigger: string; // who or what started it
   steps: StepLog[];
   summary: ReconSummary | null;
   findings: Finding[];
   followUps: PlannedFollowUp[];
   draft: Gstr3bDraft | null;
   proposalIds: string[];
}

export const PROPOSAL_KINDS = [
   'SEND_FOLLOWUP',
   'FIX_BOOKS',
   'BOOK_FROM_2B',
   'FILE_GSTR3B',
] as const;
export type ProposalKind = (typeof PROPOSAL_KINDS)[number];

export type ProposalStatus =
   'pending' | 'rejected' | 'executed' | 'failed' | 'superseded';

// ----- One change to the purchase register, checked against the
// value it expects to replace so a stale proposal cannot clobber a
// newer edit.
export interface BookCorrection {
   findingId: string;
   registerId: string | null;
   change: 'set-gstin' | 'set-heads' | 'remove' | 'add';
   reason: string;
   before: Bill | null;
   after: Bill | null;
}

export interface FollowUpPayload {
   supplierGstin: string;
   supplierName: string;
   stage: FollowUp['stage'];
   channel: 'whatsapp' | 'email' | 'manual';
   to: string | null;
   message: FollowUpMessage;
   invoiceNos: string[];
   creditAtRisk: number;
}

export interface FilingPayload {
   period: string;
   cashTotal: number;
   itcClaimed: number;
   draft: Gstr3bDraft;
}

export type ProposalPayload =
   | { kind: 'SEND_FOLLOWUP'; followUp: FollowUpPayload }
   | { kind: 'FIX_BOOKS' | 'BOOK_FROM_2B'; corrections: BookCorrection[] }
   | { kind: 'FILE_GSTR3B'; filing: FilingPayload };

export interface Proposal {
   id: string;
   key: string; // idempotency key: one execution per key, ever
   target: string; // what it acts on; a newer proposal supersedes
   kind: ProposalKind;
   title: string;
   detail: string;
   creditImpact: number; // rupees of credit this protects or unlocks
   payload: ProposalPayload;
   status: ProposalStatus;
   runId: string;
   proposedBy: string; // 'pipeline' or 'mcp:<client>'
   createdAt: string;
   decidedAt: string | null;
   decidedBy: string | null;
   note: string | null;
   result: string | null;
   undoneAt?: string | null; // a book change the owner took back
}

export interface OutboxMessage {
   id: string;
   proposalId: string;
   supplierGstin: string;
   channel: FollowUpPayload['channel'];
   to: string | null;
   body: string;
   sentAt: string; // approved at, until it has gone
   // ----- queued: to be emailed; owner: the owner sends it themselves.
   delivery: 'simulated' | 'queued' | 'emailed' | 'owner' | 'owner-sent';
   period?: string; // the month it asks about
   providerId?: string; // the mail service's id
   problem?: string; // why it could not be emailed
}

// ----- A supplier's answer to a follow-up, as Milaan read it.
export interface SupplierReply extends ReplyReading {
   id: string;
   period: string;
   supplierGstin: string;
   text: string; // exactly what the supplier wrote
   receivedAt: string;
   readBy: 'gemini' | 'rules';
   overruled?: boolean; // the owner chose to keep chasing a dispute
}

export interface Filing {
   period: string;
   reference: string; // ARN or CIN; empty while only approved
   filedAt: string;
   cashTotal: number;
   itcClaimed: number;
   form?: FilingForm; // absent on filings made before QRMP
   figures?: MonthFigures; // a PMT-06 month, for the quarter's return
   mode: 'simulated' | 'portal';
   proposalId?: string; // the approved action holding the return
}

// ----- demo: a visitor's made-up shop; sample: a client looking round
// ----- with made-up bills; live: a client on their own files. Only a
// ----- live client's messages and returns are real; none set means not.
export type ClientMode = 'demo' | 'sample' | 'live';

// ----- What the due-date watcher last found for the period.
export interface DueNotice {
   period: string;
   checkedAt: string;
   extended: boolean;
   dueDate: string | null;
   source: string | null;
}

export interface AuditEntry {
   at: string;
   actor: string;
   action: string;
   target: string;
   detail: string;
}

export interface Workspace {
   version: 1;
   mode?: ClientMode;
   business: Business;
   period: string;
   inputs: MonthInputs;
   suppliers: Record<string, SupplierProfile>; // by clean GSTIN
   timesAsked: Record<string, number>; // by clean GSTIN, this period
   runs: RunRecord[]; // newest first
   proposals: Proposal[]; // newest first
   outbox: OutboxMessage[];
   filings: Filing[];
   audit: AuditEntry[]; // newest first
   dueNotice?: DueNotice | null;
   // ----- Suppliers the demo generator made up. Outside lookups skip
   // them, so a made-up "Royal Enterprises" never picks up a real
   // company's contact details.
   syntheticGstins?: string[];
   replies?: SupplierReply[]; // newest first
   ownerNotes?: OwnerNote[]; // the morning notes sent, newest first
   arrived?: string[]; // hashes of files connectors sent, newest first
   reversals?: Reversal[]; // credit reversed under rule 37, by filing
}
