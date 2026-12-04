/**
 * Evaluation runner.
 *
 * Purpose: generate synthetic months over many seeds in both noise
 * modes, reconcile each, score against ground truth, and write the
 * report (eval/report.json + eval/report.md) the README and the
 * Evidence page quote. Usage: npm run eval [-- --seeds 20]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { aggregate, renderMarkdown } from '@/eval/report';
import { scoreFindings } from '@/eval/score';
import { reconcile } from '@/domain/recon/reconcile';
import { generateMonth, type NoiseMode } from '@/synth/generate';

const DEFAULT_SEEDS = 20;
const BILLS_PER_MONTH = 400;
const SUPPLIERS = 40;
const PERIOD = '102026';
const OUT_DIR = path.resolve('eval');

/**
 * Purpose: read "--seeds N" from the command line.
 */
function seedCount(argv: string[]): number {
   const at = argv.indexOf('--seeds');
   const value = at >= 0 ? Number(argv[at + 1]) : DEFAULT_SEEDS;
   return Number.isInteger(value) && value > 0 ? value : DEFAULT_SEEDS;
}

/**
 * Purpose: run every seed in one mode and aggregate the scores.
 */
function runMode(mode: NoiseMode, seeds: number) {
   const runs = [];
   for (let seed = 1; seed <= seeds; seed += 1) {
      const month = generateMonth({
         seed,
         period: PERIOD,
         bills: BILLS_PER_MONTH,
         suppliers: SUPPLIERS,
         mode,
      });
      const started = performance.now();
      const findings = reconcile(month);
      const millis = performance.now() - started;
      runs.push({ score: scoreFindings(findings, month.truth), millis });
   }
   return aggregate(mode, runs);
}

const seeds = seedCount(process.argv);
const report = {
   generatedAt: new Date().toISOString(),
   seeds,
   billsPerMonth: BILLS_PER_MONTH,
   modes: [runMode('clean', seeds), runMode('hard', seeds)],
};
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(
   path.join(OUT_DIR, 'report.json'),
   `${JSON.stringify(report, null, 2)}\n`,
);
writeFileSync(path.join(OUT_DIR, 'report.md'), renderMarkdown(report));
process.stdout.write(renderMarkdown(report));
