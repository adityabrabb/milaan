/**
 * Bill reading evaluation.
 *
 * Purpose: have Gemini read every bill in eval/bills and score it
 * against the printed answers. The raw readings are saved, so --replay
 * scores them again without a key (after a change to the checks, say).
 * Usage: npm run eval:bills [-- --replay]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
   renderBillReport,
   scoreBills,
   type BillReadings,
   type BillSet,
} from '@/eval/bills';
import { runStep } from '@/firm/steps';
import { DEFAULT_MODEL, readBill } from '@/integrations/gemini';

const DIR = path.resolve('eval');
const READINGS = path.join(DIR, 'bills-readings.json');
const RETRIES = 3;
const RETRY_BASE_MS = 4_000; // the free tier allows few calls a minute
const TYPES: Record<string, string> = {
   '.png': 'image/png',
   '.jpg': 'image/jpeg',
   '.pdf': 'application/pdf',
};

/**
 * Purpose: ask Gemini for every bill, one at a time.
 */
async function readAll(set: BillSet, apiKey: string): Promise<BillReadings> {
   const readings: BillReadings['readings'] = {};
   for (const { file } of set.cases) {
      const bytes = readFileSync(path.join(DIR, 'bills', file));
      const image = {
         mimeType: TYPES[path.extname(file)] ?? 'image/png',
         base64: bytes.toString('base64'),
      };
      const { value, log } = await runStep(
         file,
         () => readBill(apiKey, image),
         { retries: RETRIES, baseDelayMs: RETRY_BASE_MS },
      );
      readings[file] = value ?? { error: log.note };
      process.stderr.write(`${file}: ${log.status} in ${log.ms} ms\n`);
   }
   return {
      model: process.env.GEMINI_MODEL ?? DEFAULT_MODEL,
      readAt: new Date().toISOString(),
      readings,
   };
}

/**
 * Purpose: read (or replay), score, and write the report.
 */
async function main(): Promise<void> {
   if (existsSync('.env.local')) process.loadEnvFile('.env.local');
   const set = JSON.parse(
      readFileSync(path.join(DIR, 'bills', 'answers.json'), 'utf8'),
   ) as BillSet;
   let answers: BillReadings;
   if (process.argv.includes('--replay')) {
      if (!existsSync(READINGS)) throw new Error('No saved readings yet.');
      answers = JSON.parse(readFileSync(READINGS, 'utf8')) as BillReadings;
   } else {
      const key = process.env.GEMINI_API_KEY;
      if (!key) throw new Error('Set GEMINI_API_KEY in .env.local first.');
      answers = await readAll(set, key);
      const failed = Object.values(answers.readings).filter(
         (r) => 'error' in r,
      );
      // ----- A wrong key or no quota is not a measurement.
      if (failed.length === set.cases.length) {
         throw new Error(`No bill was read. ${JSON.stringify(failed[0])}`);
      }
      writeFileSync(READINGS, `${JSON.stringify(answers, null, 2)}\n`);
   }
   const report = scoreBills(set, answers);
   writeFileSync(
      path.join(DIR, 'bills-report.json'),
      `${JSON.stringify({ measured: report }, null, 2)}\n`,
   );
   const markdown = renderBillReport(report);
   writeFileSync(path.join(DIR, 'bills-report.md'), markdown);
   process.stdout.write(markdown);
}

main().catch((error: unknown) => {
   const why = error instanceof Error ? error.message : String(error);
   process.stderr.write(`${why}\n`);
   process.exitCode = 1;
});
