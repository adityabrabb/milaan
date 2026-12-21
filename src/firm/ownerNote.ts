/**
 * The owner's morning note.
 *
 * Purpose: after the daily run, one short note to the owner, in
 * English and Hindi, on what needs them today: decisions waiting by
 * step, credit at risk, disputes to settle and the days left to file.
 * Sent on WhatsApp in a live version; kept here (delivery simulated).
 */
import { formatDateIn, formatRupees } from '@/domain/gst/format';
import { daysBetween, periodLabel } from '@/domain/gst/period';
import { latestReply } from '@/firm/replies';
import { toSendByOwner } from '@/firm/delivery';
import { filingFor, isFiled } from '@/firm/filing';
import type { RunRecord, Workspace } from '@/firm/types';
import { dueInHindi, dueInWords, plural } from '@/lib/text';

export interface OwnerNote {
   at: string;
   period: string;
   en: string;
   hi: string;
   delivery: 'simulated';
}

const KEPT_NOTES = 30;

/**
 * Purpose: how many pending proposals of these kinds wait.
 */
function waiting(ws: Workspace, kinds: string[]): number {
   return ws.proposals.filter(
      (p) => p.status === 'pending' && kinds.includes(p.kind),
   ).length;
}

/**
 * Purpose: the note for the month as it stands after a run.
 */
export function ownerNote(
   ws: Workspace,
   run: RunRecord,
   now: Date,
   today: string,
): OwnerNote {
   const month = periodLabel(ws.period);
   const books = waiting(ws, ['FIX_BOOKS', 'BOOK_FROM_2B']);
   const messages = waiting(ws, ['SEND_FOLLOWUP']);
   const toFile = waiting(ws, ['FILE_GSTR3B']);
   const disputes = new Set(
      (ws.replies ?? [])
         .filter((r) => r.period === ws.period)
         .map((r) => r.supplierGstin),
   );
   const open = [...disputes].filter((g) => {
      const r = latestReply(ws, g);
      return r?.intent === 'disputes' && !r.overruled;
   }).length;
   const atRisk = run.summary?.creditAtRisk ?? 0;
   const due = run.draft?.dueDate ?? null;
   const filing = filingFor(ws, ws.period);
   const filed = filing !== null && isFiled(filing);
   const unsent = toSendByOwner(ws).length;
   const base = { at: now.toISOString(), period: ws.period };
   if (filed) {
      // ----- A PMT-06 pays the month; the return comes after the quarter.
      const paid = filing.form === 'PMT06';
      return {
         ...base,
         en:
            `Good morning. Your ${month} ` +
            `${paid ? 'tax is paid by PMT-06' : 'return is filed'}. ` +
            'Nothing needs you today.',
         hi:
            `सुप्रभात। आपका ${month} का ` +
            `${paid ? 'टैक्स PMT-06 से भर दिया गया है' : 'रिटर्न फाइल हो चुका है'}। ` +
            'आज आपके लिए कोई काम नहीं।',
         delivery: 'simulated',
      };
   }
   const en: string[] = [`Good morning. Your ${month} return:`];
   const hi: string[] = [`सुप्रभात। आपका ${month} का रिटर्न:`];
   if (books) {
      en.push(`${plural(books, 'book fix', 'book fixes')} to approve.`);
      hi.push(`किताबों के ${books} सुधार आपकी हाँ के लिए।`);
   }
   if (messages) {
      en.push(`${plural(messages, 'supplier message')} to approve.`);
      hi.push(`सप्लायरों को ${messages} संदेश आपकी हाँ के लिए।`);
   }
   if (unsent) {
      en.push(`${plural(unsent, 'approved message')} for you to send.`);
      hi.push(`${unsent} मंज़ूर संदेश आपको भेजने हैं।`);
   }
   if (toFile) {
      en.push('The return is ready for your yes.');
      hi.push('रिटर्न तैयार है, आपकी हाँ चाहिए।');
   }
   if (filing) {
      en.push('You approved the return: file it on the GST portal.');
      hi.push('आपने रिटर्न मंज़ूर किया: अब GST पोर्टल पर फाइल करें।');
   }
   if (open) {
      en.push(
         `${plural(open, 'supplier disputes', 'suppliers dispute')} a bill.`,
      );
      hi.push(`${open} सप्लायर बिल से इनकार कर रहे हैं।`);
   }
   if (!books && !messages && !unsent && !toFile && !filing && !open) {
      en.push('Nothing needs you today.');
      hi.push('आज आपके लिए कोई काम नहीं।');
   }
   if (atRisk > 0) {
      en.push(`${formatRupees(atRisk)} of credit is at risk.`);
      hi.push(`${formatRupees(atRisk)} का क्रेडिट जोखिम में है।`);
   }
   if (due) {
      const left = daysBetween(today, due);
      en.push(`Due ${formatDateIn(due, 'en-IN')} (${dueInWords(left)}).`);
      hi.push(
         `आख़िरी तारीख ${formatDateIn(due, 'hi-IN')} (${dueInHindi(left)})।`,
      );
   }
   return {
      ...base,
      en: en.join(' '),
      hi: hi.join(' '),
      delivery: 'simulated',
   };
}

/**
 * Purpose: keep a sent note, newest first.
 */
export function keepNote(ws: Workspace, note: OwnerNote): void {
   ws.ownerNotes = [note, ...(ws.ownerNotes ?? [])].slice(0, KEPT_NOTES);
}
