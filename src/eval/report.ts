/**
 * Evaluation report.
 *
 * Purpose: pool per-seed scores into one result per noise mode and
 * render the Markdown table the README quotes.
 */
import { formatRupees } from '@/domain/gst/format';
import { roundRupees } from '@/domain/gst/money';
import {
   fromConfusion,
   mergeConfusion,
   type EvalScore,
} from '@/eval/score';
import type { NoiseMode } from '@/synth/generate';

export interface ModeResult {
   mode: NoiseMode;
   runs: number;
   score: EvalScore; // pooled over every seed
   msPerMonthMean: number;
   msPerMonthMax: number;
}

export interface EvalReport {
   generatedAt: string;
   seeds: number;
   billsPerMonth: number;
   modes: ModeResult[];
}

const PERCENT = 100;

/**
 * Purpose: pool runs of one mode (micro-averaged: confusion matrices
 * and rupee totals are summed, then scored once).
 */
export function aggregate(
   mode: NoiseMode,
   runs: { score: EvalScore; millis: number }[],
): ModeResult {
   const confusion = mergeConfusion(runs.map((r) => r.score.confusion));
   const atRiskTrue = runs.reduce((s, r) => s + r.score.creditAtRiskTrue, 0);
   const atRiskFound = runs.reduce((s, r) => s + r.score.creditAtRiskFound, 0);
   const millis = runs.map((r) => r.millis);
   return {
      mode,
      runs: runs.length,
      score: fromConfusion(confusion, atRiskTrue, atRiskFound),
      msPerMonthMean: roundRupees(
         millis.reduce((s, m) => s + m, 0) / Math.max(1, millis.length),
      ),
      msPerMonthMax: roundRupees(Math.max(0, ...millis)),
   };
}

/**
 * Purpose: Markdown summary of a report.
 */
export function renderMarkdown(report: EvalReport): string {
   const lines = [
      '# Milaan evaluation',
      '',
      `${report.seeds} synthetic months per mode, ` +
         `${report.billsPerMonth} register bills each ` +
         '(plus planted duplicates and unbooked 2B bills).',
      '',
   ];
   for (const result of report.modes) lines.push(...renderMode(result));
   return `${lines.join('\n')}\n`;
}

/**
 * Purpose: the section for one noise mode.
 */
function renderMode(result: ModeResult): string[] {
   const s = result.score;
   return [
      `## ${result.mode === 'clean' ? 'Clean' : 'Hard'} mode`,
      '',
      `- Bills scored: ${s.bills}`,
      `- Accuracy: ${pct(s.accuracy)}`,
      `- Credit at risk: found ${formatRupees(s.creditAtRiskFound)} ` +
         `of ${formatRupees(s.creditAtRiskTrue)} ` +
         `(error ${pct(s.creditAtRiskError)})`,
      `- Time per month: ${result.msPerMonthMean} ms mean, ` +
         `${result.msPerMonthMax} ms max`,
      '',
      '| Kind | Bills | Precision | Recall | F1 |',
      '|---|---:|---:|---:|---:|',
      ...s.perKind.map(
         (k) =>
            `| ${k.kind} | ${k.support} | ${pct(k.precision)} | ` +
            `${pct(k.recall)} | ${pct(k.f1)} |`,
      ),
      '',
   ];
}

/**
 * Purpose: a ratio as "97.3%".
 */
function pct(value: number): string {
   return `${(value * PERCENT).toFixed(1)}%`;
}
