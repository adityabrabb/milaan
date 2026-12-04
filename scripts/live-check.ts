/**
 * Live check of the outside services.
 *
 * Purpose: call each integration once with the keys in .env.local, so
 * a wrong key, quota or reply shape shows up before the demo does.
 * Usage: npx tsx scripts/live-check.ts [bill-image.png]
 */
import { readFile } from 'node:fs/promises';
import { billFromReading } from '@/ingest/photo';
import { crustdataLookup } from '@/integrations/crustdata';
import { readBill } from '@/integrations/gemini';
import { checkDueDate, findContact } from '@/integrations/olostep';

/**
 * Purpose: run one check and print its result or error.
 */
async function check(name: string, work: () => Promise<unknown>) {
   const started = Date.now();
   try {
      const value = await work();
      console.log(`OK   ${name} (${Date.now() - started} ms)`, value);
   } catch (error) {
      console.log(`FAIL ${name}:`, (error as Error).message);
   }
}

/**
 * Purpose: every configured service, one call each.
 */
async function main(): Promise<void> {
   process.loadEnvFile('.env.local');
   const env = process.env;
   const image = process.argv[2];
   if (env.GEMINI_API_KEY && image) {
      const key = env.GEMINI_API_KEY;
      await check('Gemini bill reading', async () => {
         const bytes = await readFile(image);
         const reading = await readBill(key, {
            mimeType: 'image/png',
            base64: bytes.toString('base64'),
         });
         return { reading, booked: billFromReading(reading, 'R-TEST') };
      });
   }
   if (env.CRUSTDATA_API_KEY) {
      const key = env.CRUSTDATA_API_KEY;
      await check('Crustdata lookup', () => crustdataLookup(key, 'Infosys'));
   }
   if (env.OLOSTEP_API_KEY) {
      const key = env.OLOSTEP_API_KEY;
      await check('Olostep contact', () =>
         findContact(key, 'Haldiram Snacks Pvt Ltd', '27AAACH0436Q1ZB'),
      );
      await check('Olostep due date', () =>
         checkDueDate(key, 'Nov 2026', '2026-12-20'),
      );
   }
}

main().catch((error) => {
   console.error(error);
   process.exit(1);
});
