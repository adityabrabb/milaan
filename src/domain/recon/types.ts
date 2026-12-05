/**
 * Reconciliation types.
 *
 * Purpose: the vocabulary of a month's matching result: what kind of
 * finding each bill is, what to do about it and how much credit rides
 * on it.
 */
import type { Bill, TaxCredit } from '@/domain/gst/types';

// ----- Every outcome a bill can have, most benign first.
export const FINDING_KINDS = [
   'MATCHED',
   'MATCHED_FUZZY',
   'GSTIN_TYPO',
   'TAX_HEAD_MISMATCH',
   'VALUE_MISMATCH',
   'NEXT_PERIOD',
   'MISSING_IN_2B',
   'MISSING_IN_BOOKS',
   'DUPLICATE_IN_BOOKS',
   'ITC_BLOCKED',
   'TIME_BARRED',
   'REVERSE_CHARGE',
] as const;

export type FindingKind = (typeof FINDING_KINDS)[number];

// ----- What the firm does next about a finding.
export type ActionCode =
   | 'NONE'
   | 'FIX_GSTIN'
   | 'FIX_TAX_HEAD'
   | 'CHECK_AMOUNTS'
   | 'CLAIM_NEXT_MONTH'
   | 'CHASE_SUPPLIER'
   | 'VERIFY_AND_BOOK'
   | 'REMOVE_DUPLICATE'
   | 'DO_NOT_CLAIM'
   | 'PAY_RCM';

// ----- One reconciled bill (or bill pair).
export interface Finding {
   id: string;
   kind: FindingKind;
   action: ActionCode;
   registerId: string | null;
   portalId: string | null;
   supplierGstin: string;
   supplierName: string;
   invoiceNo: string;
   date: string;
   taxableValue: number; // of the books' bill, else the 2B bill
   creditInBooks: number;
   creditInPortal: number;
   portalCredit: TaxCredit; // the 2B bill's credit by head (zero if none)
   claimable: TaxCredit; // credit safe to claim this month, by head
   creditClaimable: number;
   creditAtRisk: number; // credit in books the portal does not back
   creditDeferred: number; // credit that moves to next month
   reasons: string[];
}

// ----- How a register row was tied to a portal row.
export type PairMethod = 'exact' | 'fuzzy' | 'gstin-typo' | 'next-period';

// ----- A register row and the portal row it was matched to.
export interface BillPair {
   register: Bill;
   portal: Bill;
   method: PairMethod;
}

// ----- Inputs to one month's reconciliation.
export interface ReconInput {
   register: Bill[];
   portal: Bill[]; // GSTR-2B of the period
   nextPortal: Bill[]; // GSTR-2B of the next period, may be empty
}
