/**
 * The inbox.
 *
 * Purpose: what happens when a connector sends a file: work out what it
 * is, read it, book what is new and run the month again, so the work is
 * waiting when the owner opens Milaan.
 */
import { createHash } from 'node:crypto';
import {
   rememberFile,
   seenBefore,
   takeGstr2b,
   takeReading,
   takeRegister,
   type Arrival,
   type ArrivalResult,
} from '@/firm/arrivals';
import { runMonth } from '@/firm/pipeline';
import type { Workspace } from '@/firm/types';
import { readBill, type ReadBill } from '@/integrations/gemini';
import { pipelineDeps } from '@/server/firm';
import { loadWorkspace, updateWorkspace } from '@/server/store';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const BILL_TYPES = [
   'image/jpeg',
   'image/png',
   'image/webp',
   'application/pdf',
];

// ----- Reads one bill image; swapped for a fake in tests.
export type BillReader = (image: {
   mimeType: string;
   base64: string;
}) => Promise<ReadBill>;

/**
 * Purpose: the configured bill reader, or null without a Gemini key.
 */
export function billReader(): BillReader | null {
   const key = process.env.GEMINI_API_KEY;
   return key ? (image) => readBill(key, image) : null;
}

/**
 * Purpose: what a file is, from its type and its first character:
 * senders often label a CSV or JSON export as plain text or bytes.
 */
function kindOf(type: string, bytes: Buffer): 'bill' | 'json' | 'csv' {
   if (BILL_TYPES.includes(type)) return 'bill';
   return bytes
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .trimStart()[0] === '{'
      ? 'json'
      : 'csv';
}

/**
 * Purpose: a file that cannot be parsed is refused with the reason.
 */
function attempt(work: () => ArrivalResult): ArrivalResult {
   try {
      return work();
   } catch (error) {
      const why = error instanceof Error ? error.message : 'Unreadable file.';
      return { status: 'refused', message: why, added: 0 };
   }
}

/**
 * Purpose: take one file into a client's books. A file sent before is
 * answered without reading it again; a bill is read before the books are
 * locked, so a slow model never holds up the owner's screens.
 */
export async function receiveFile(
   client: string,
   file: { name: string; type: string; bytes: Buffer },
   from: string,
   reader: BillReader | null = billReader(),
): Promise<ArrivalResult> {
   const hash = createHash('sha256').update(file.bytes).digest('hex');
   const repeat: ArrivalResult = {
      status: 'known',
      message: 'This file came before.',
      added: 0,
   };
   if (seenBefore(await loadWorkspace(client), hash)) return repeat;
   const kind = kindOf(file.type, file.bytes);
   let reading: ReadBill | null = null;
   if (kind === 'bill') {
      if (!reader) {
         throw new Error('Reading bills needs GEMINI_API_KEY on the server.');
      }
      reading = await reader({
         mimeType: file.type,
         base64: file.bytes.toString('base64'),
      });
   }
   const arrival: Arrival = { name: file.name, from };
   const take = (ws: Workspace, now: Date): ArrivalResult => {
      if (reading) return takeReading(ws, reading, arrival, now);
      const text = file.bytes.toString('utf8').replace(/^\uFEFF/, '');
      return kind === 'json'
         ? takeGstr2b(ws, text, arrival, now)
         : takeRegister(ws, text, arrival, now);
   };
   return updateWorkspace(async (ws) => {
      if (seenBefore(ws, hash)) return repeat;
      const result = attempt(() => take(ws, new Date()));
      // ----- A refused export may fit later (a GSTR-2B for a month not
      // ----- started yet), so only bills are remembered when refused.
      if (reading || result.status !== 'refused') rememberFile(ws, hash);
      if (result.status === 'added') {
         // ----- Local checks only: the sender should not wait on the web.
         const deps = { ...pipelineDeps(), intel: null, watchDueDate: null };
         await runMonth(ws, deps, `inbox:${from}`);
      }
      return result;
   }, client);
}
