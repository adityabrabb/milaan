/**
 * Evaluation scoring.
 *
 * Purpose: compare the matcher's findings with a synthetic month's
 * ground truth: per-kind precision, recall and F1, overall accuracy,
 * and how far the rupee amount at risk is from the true one.
 */
import { roundRupees } from '@/domain/gst/money';
import {
   FINDING_KINDS,
   type Finding,
   type FindingKind,
} from '@/domain/recon/types';
import type { TruthLabel } from '@/synth/generate';

export interface KindScore {
   kind: FindingKind;
   support: number; // bills truly of this kind
   predicted: number;
   correct: number;
   precision: number;
   recall: number;
   f1: number;
}

export interface EvalScore {
   bills: number;
   correct: number;
   accuracy: number;
   perKind: KindScore[];
   creditAtRiskTrue: number;
   creditAtRiskFound: number;
   creditAtRiskError: number; // |found - true| / true
   confusion: Record<FindingKind, Record<FindingKind, number>>;
}

/**
 * Purpose: score findings against truth. A truth bill takes the kind
 * of the finding that names it by register id, else by portal id (so
 * an unbooked 2B bill wrongly paired takes its pair's kind). Every bill
 * the reconciler sees gets a finding, so none is left unnamed.
 */
export function scoreFindings(
   findings: Finding[],
   truth: Record<string, TruthLabel>,
): EvalScore {
   const predictedById = new Map<string, Finding>();
   for (const finding of findings) {
      if (finding.registerId) predictedById.set(finding.registerId, finding);
   }
   for (const finding of findings) {
      const id = finding.portalId;
      if (id && !predictedById.has(id)) predictedById.set(id, finding);
   }

   const confusion = emptyConfusion();
   let atRiskTrue = 0;
   let atRiskFound = 0;
   for (const [id, label] of Object.entries(truth)) {
      const finding = predictedById.get(id);
      if (!finding) throw new Error(`No finding names bill ${id}`);
      confusion[label.kind][finding.kind] += 1;
      atRiskTrue += label.creditAtRisk;
      atRiskFound += finding.creditAtRisk;
   }
   return fromConfusion(confusion, atRiskTrue, atRiskFound);
}

/**
 * Purpose: every score derived from a confusion matrix and the rupee
 * totals. Shared by single runs and multi-seed aggregates.
 */
export function fromConfusion(
   confusion: EvalScore['confusion'],
   atRiskTrue: number,
   atRiskFound: number,
): EvalScore {
   const bills = sum(
      FINDING_KINDS.map((t) => sum(Object.values(confusion[t]))),
   );
   const correct = sum(FINDING_KINDS.map((k) => confusion[k][k]));
   const truth = roundRupees(atRiskTrue);
   const found = roundRupees(atRiskFound);
   return {
      bills,
      correct,
      accuracy: ratio(correct, bills),
      perKind: FINDING_KINDS.map((kind) => kindScore(kind, confusion)),
      creditAtRiskTrue: truth,
      creditAtRiskFound: found,
      creditAtRiskError: ratio(roundRupees(Math.abs(found - truth)), truth),
      confusion,
   };
}

/**
 * Purpose: cell-by-cell sum of confusion matrices.
 */
export function mergeConfusion(
   matrices: EvalScore['confusion'][],
): EvalScore['confusion'] {
   const merged = emptyConfusion();
   for (const matrix of matrices) {
      for (const t of FINDING_KINDS) {
         for (const p of FINDING_KINDS) merged[t][p] += matrix[t][p];
      }
   }
   return merged;
}

/**
 * Purpose: precision, recall and F1 of one kind from the confusion
 * matrix (rows = truth, columns = predicted).
 */
function kindScore(
   kind: FindingKind,
   confusion: EvalScore['confusion'],
): KindScore {
   const support = sum(Object.values(confusion[kind]));
   const predicted = sum(FINDING_KINDS.map((t) => confusion[t][kind]));
   const correct = confusion[kind][kind];
   const precision = ratio(correct, predicted);
   const recall = ratio(correct, support);
   const f1 = ratio(2 * precision * recall, precision + recall);
   return { kind, support, predicted, correct, precision, recall, f1 };
}

/**
 * Purpose: an all-zero truth x predicted matrix.
 */
function emptyConfusion(): EvalScore['confusion'] {
   return Object.fromEntries(
      FINDING_KINDS.map((t) => [
         t,
         Object.fromEntries(FINDING_KINDS.map((p) => [p, 0])),
      ]),
   ) as EvalScore['confusion'];
}

/**
 * Purpose: a / b, or 0 when b is 0 (an empty class scores 0, not NaN).
 */
function ratio(a: number, b: number): number {
   return b === 0 ? 0 : a / b;
}

/**
 * Purpose: sum of a list of numbers.
 */
function sum(values: number[]): number {
   return values.reduce((s, v) => s + v, 0);
}
