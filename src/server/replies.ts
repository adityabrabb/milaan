'use server';
/**
 * Supplier reply actions.
 *
 * Purpose: take what a supplier wrote back, have it read (Gemini when
 * the server has a key, the rules otherwise or when Gemini fails),
 * check the reading, and keep it, so the next reminder waits or stops
 * as the reply asks. The owner can overrule a dispute and keep chasing.
 */
import { randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
   checkReading,
   readReplyByRules,
   type ReplyContext,
   type ReplyReading,
} from '@/domain/chase/replies';
import { cleanGstin } from '@/domain/gst/gstin';
import { addDays, todayInIndia } from '@/domain/gst/period';
import { readReply } from '@/integrations/gemini';
import { audit } from '@/firm/audit';
import { keepReply } from '@/firm/replies';
import type { SupplierReply, Workspace } from '@/firm/types';
import { requireClient, updateActive } from '@/server/clients';
import { readFirm } from '@/server/firm';

const MAX_REPLY = 1000;
const ID_BYTES = 6;
// ----- The sample replies promise a date this many days out.
const SAMPLE_PROMISE_DAYS = 4;

/**
 * Purpose: the sample replies the demo offers, in the Hinglish
 * suppliers actually write, naming the first bill asked about.
 */
function sampleReply(kind: string, invoice: string, today: string): string {
   const day = Number(addDays(today, SAMPLE_PROMISE_DAYS).slice(8, 10));
   const samples: Record<string, string> = {
      promise: `Ji sir, ${invoice} hum ${day} tareekh tak GSTR-1 mein daal denge.`,
      filed: `Done sir, ${invoice} GSTR-1 mein kal upload kar diya.`,
      dispute:
         `Sir ${invoice} hamara bill nahi hai, humne aapko ye invoice ` +
         'kabhi issue nahi kiya.',
   };
   return samples[kind] ?? '';
}

/**
 * Purpose: send the owner back to the replies panel with a message.
 */
function backWith(query: string): never {
   redirect(`/suppliers?${query}#replies`);
}

/**
 * Purpose: read a reply, with Gemini first when there is a key.
 */
async function read(
   text: string,
   ctx: ReplyContext,
): Promise<{ reading: ReplyReading; by: SupplierReply['readBy'] }> {
   const apiKey = process.env.GEMINI_API_KEY;
   if (apiKey) {
      try {
         const raw = await readReply(apiKey, text, ctx);
         return { reading: checkReading(raw, text, ctx), by: 'gemini' };
      } catch {
         // ----- Gemini is down or refused: the rules still read it.
      }
   }
   return { reading: readReplyByRules(text, ctx), by: 'rules' };
}

/**
 * Purpose: the invoices a supplier was asked about this month.
 */
function askedInvoices(ws: Workspace, gstin: string): string[] {
   const followUp = ws.runs[0]?.followUps.find(
      (f) => f.supplierGstin === gstin,
   );
   return followUp?.bills.map((b) => b.invoiceNo) ?? [];
}

/**
 * Purpose: read and keep a supplier's reply.
 */
export async function logReply(form: FormData): Promise<void> {
   const gstin = cleanGstin(String(form.get('gstin') ?? ''));
   const now = new Date();
   const today = todayInIndia(now);
   const { ws } = await readFirm(await requireClient());
   if (!ws.outbox.some((m) => m.supplierGstin === gstin)) {
      backWith(
         `error=${encodeURIComponent('Milaan has not messaged that supplier yet.')}`,
      );
   }
   const invoices = askedInvoices(ws, gstin);
   const sample = String(form.get('sample') ?? '');
   const text = (
      sample
         ? sampleReply(sample, invoices[0] ?? 'the bill', today)
         : String(form.get('text') ?? '')
   )
      .trim()
      .slice(0, MAX_REPLY);
   if (!text) {
      backWith(
         `gstin=${gstin}&error=${encodeURIComponent('Paste what the supplier wrote.')}`,
      );
   }
   const { reading, by } = await read(text, { today, invoices });
   const id = randomBytes(ID_BYTES).toString('hex');
   await updateActive((live) => {
      keepReply(live, {
         ...reading,
         id,
         period: live.period,
         supplierGstin: gstin,
         text,
         receivedAt: now.toISOString(),
         readBy: by,
      });
      audit(
         live,
         {
            actor: by === 'gemini' ? 'Milaan (Gemini)' : 'Milaan (rules)',
            action: 'read reply',
            target: live.suppliers[gstin]?.name ?? gstin,
            detail: reading.intent.replace('_', ' '),
         },
         now,
      );
   });
   revalidatePath('/', 'layout');
   backWith(`reply=${id}`);
}

/**
 * Purpose: the owner overrules a dispute: reminders go on.
 */
export async function keepChasing(form: FormData): Promise<void> {
   const id = String(form.get('id') ?? '');
   await updateActive((ws) => {
      const reply = (ws.replies ?? []).find((r) => r.id === id);
      if (!reply || reply.intent !== 'disputes') return;
      reply.overruled = true;
      audit(
         ws,
         {
            actor: 'owner',
            action: 'keep chasing',
            target: ws.suppliers[reply.supplierGstin]?.name ?? '',
            detail: 'Dispute overruled; reminders go on.',
         },
         new Date(),
      );
   });
   revalidatePath('/', 'layout');
   backWith(`reply=${id}`);
}
