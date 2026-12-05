/**
 * Follow-up messages.
 *
 * Purpose: the WhatsApp/email text sent to a supplier, in English and
 * Hindi, worded for the follow-up's stage. Deterministic templates: no
 * model writes a message that goes to a real person.
 */
import { formatDateIn, formatRupees } from '@/domain/gst/format';
import { periodLabel } from '@/domain/gst/period';
import type { ChaseStage, FollowUp } from '@/domain/chase/followups';
import { plural } from '@/lib/text';

export interface MessageContext {
   businessName: string;
   period: string;
   fileBy: string; // ISO date the supplier should file by
}

export interface FollowUpMessage {
   en: string;
   hi: string;
}

// ----- At most this many invoice numbers are listed inline.
const MAX_LISTED = 5;

/**
 * Purpose: both language versions for one follow-up.
 */
export function followUpMessage(
   followUp: FollowUp,
   ctx: MessageContext,
): FollowUpMessage {
   return {
      en: english(followUp, ctx),
      hi: hindi(followUp, ctx),
   };
}

/**
 * Purpose: "INV-1, INV-2 and 3 more".
 */
function invoiceList(followUp: FollowUp, more: (n: number) => string) {
   const numbers = followUp.bills.map((b) => b.invoiceNo);
   const shown = numbers.slice(0, MAX_LISTED).join(', ');
   const rest = numbers.length - MAX_LISTED;
   return rest > 0 ? `${shown} ${more(rest)}` : shown;
}

const EN_CLOSE: Record<ChaseStage, string> = {
   ask: 'Please file them in your GSTR-1 by {date} so we can claim the credit.',
   remind:
      'This is a reminder: please file them by {date}. Our return is due ' +
      'soon and the credit is held up.',
   'hold-payment':
      'Until they appear on the portal, we will hold the GST portion ' +
      '({amount}) of your payment, as discussed. Please file by {date}.',
};

const HI_CLOSE: Record<ChaseStage, string> = {
   ask:
      'कृपया इन्हें {date} तक अपने GSTR-1 में फाइल करें, ताकि हम ' +
      'क्रेडिट ले सकें।',
   remind:
      'यह याद दिलाने के लिए संदेश है: कृपया {date} तक फाइल करें। हमारा ' +
      'रिटर्न जल्द भरना है और क्रेडिट रुका हुआ है।',
   'hold-payment':
      'जब तक ये पोर्टल पर नहीं आते, हम आपके भुगतान का GST हिस्सा ({amount}) ' +
      'रोककर रखेंगे। कृपया {date} तक फाइल करें।',
};

/**
 * Purpose: English message.
 */
function english(f: FollowUp, ctx: MessageContext): string {
   const list = invoiceList(f, (n) => `and ${n} more`);
   const by = formatDateIn(ctx.fileBy, 'en-IN');
   const close = fill(EN_CLOSE[f.stage], by, f);
   return (
      `Hello ${f.supplierName}, ${plural(f.bills.length, 'invoice')} ` +
      `of yours (${list}) are missing or differ in our ` +
      `${periodLabel(ctx.period)} ` +
      `GSTR-2B, holding up ${formatRupees(f.creditAtRisk)} of input tax ` +
      `credit. ${close} Thank you, ${ctx.businessName}`
   );
}

/**
 * Purpose: Hindi message.
 */
function hindi(f: FollowUp, ctx: MessageContext): string {
   const list = invoiceList(f, (n) => `और ${n} अन्य`);
   const by = formatDateIn(ctx.fileBy, 'hi-IN');
   const close = fill(HI_CLOSE[f.stage], by, f);
   return (
      `नमस्ते ${f.supplierName}, आपके ${f.bills.length} बिल (${list}) ` +
      `हमारे ${periodLabel(ctx.period)} के GSTR-2B में नहीं दिख रहे या ` +
      `अलग हैं, जिससे ${formatRupees(f.creditAtRisk)} का इनपुट टैक्स ` +
      `क्रेडिट रुका है। ${close} धन्यवाद, ${ctx.businessName}`
   );
}

/**
 * Purpose: fill {date} and {amount} placeholders.
 */
function fill(template: string, date: string, f: FollowUp): string {
   return template
      .replace('{date}', date)
      .replace('{amount}', formatRupees(f.creditAtRisk));
}
