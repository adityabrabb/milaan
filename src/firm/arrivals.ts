/**
 * Files that arrive by themselves.
 *
 * Purpose: take one file a connector sent (a bill from the owner's
 * mailbox, an export from the accounts software, a GSTR-2B) and put it
 * where it belongs, without the owner opening Milaan. The file's own
 * contents decide what it is. Anything already in the books is skipped,
 * so sending a file twice changes nothing.
 */
import { nextPeriod, periodLabel } from '@/domain/gst/period';
import type { Bill } from '@/domain/gst/types';
import { billKey } from '@/domain/recon/keys';
import { replaceInputs } from '@/firm/inputs';
import type { InputSource, Workspace } from '@/firm/types';
import { parseGstr2b } from '@/ingest/gstr2b';
import { billFromReading, notOurs } from '@/ingest/photo';
import { parseRegisterCsv } from '@/ingest/register';
import type { ReadBill } from '@/integrations/gemini';
import { plural } from '@/lib/text';

export interface Arrival {
   name: string;
   from: string; // the connector's name, for the Your files list
}

export interface ArrivalResult {
   status: 'added' | 'known' | 'refused';
   message: string;
   added: number; // bills
}

const MAX_NAME = 80;
// ----- Digits in a register id: R-0241.
const ID_DIGITS = 4;
// ----- File hashes kept to spot a file sent before.
const HASHES_KEPT = 2000;

/**
 * Purpose: a register id no row uses yet. Ids can have gaps (removed
 * duplicates), so counting rows is not enough.
 */
export function freeRegisterId(register: Bill[], suffix: string): string {
   const taken = new Set(register.map((b) => b.id));
   let n = register.length + 1;
   const id = () => `R-${String(n).padStart(ID_DIGITS, '0')}${suffix}`;
   while (taken.has(id())) n += 1;
   return id();
}

/**
 * Purpose: whether this exact file came before.
 */
export function seenBefore(ws: Workspace, hash: string): boolean {
   return ws.arrived?.includes(hash) ?? false;
}

/**
 * Purpose: remember a file that was dealt with.
 */
export function rememberFile(ws: Workspace, hash: string): void {
   ws.arrived = [hash, ...(ws.arrived ?? [])].slice(0, HASHES_KEPT);
}

/**
 * Purpose: a refusal, in words the owner can act on.
 */
function refused(message: string): ArrivalResult {
   return { status: 'refused', message, added: 0 };
}

/**
 * Purpose: a source record for the Your files list.
 */
function sourceOf(
   arrival: Arrival,
   kind: InputSource['kind'],
   rows: number,
   notes: string[],
   now: Date,
): InputSource {
   return {
      kind,
      name: arrival.name.slice(0, MAX_NAME),
      rows,
      at: now.toISOString(),
      notes: [`Arrived by itself from ${arrival.from}.`, ...notes],
   };
}

/**
 * Purpose: bills as they stood before a fix the owner approved. The
 * accounts software still exports them that way.
 */
function corrected(ws: Workspace): Bill[] {
   return ws.proposals.flatMap((p) =>
      p.status === 'executed' && !p.undoneAt && p.payload.kind === 'FIX_BOOKS'
         ? p.payload.corrections.flatMap((c) => c.before ?? [])
         : [],
   );
}

/**
 * Purpose: book the bills of a purchase register export that are not in
 * the books yet. Rows already booked are left as they are, so a fix the
 * owner approved is never undone by a later export.
 */
export function takeRegister(
   ws: Workspace,
   csv: string,
   arrival: Arrival,
   now: Date,
): ArrivalResult {
   const parsed = parseRegisterCsv(csv);
   if (parsed.bills.length === 0) {
      return refused(parsed.errors[0]?.message ?? 'No bills in this file.');
   }
   const known = new Set(
      [...ws.inputs.register, ...corrected(ws)].map(billKey),
   );
   const register = [...ws.inputs.register];
   for (const bill of parsed.bills) {
      if (known.has(billKey(bill))) continue;
      register.push({ ...bill, id: freeRegisterId(register, '') });
   }
   const added = register.length - ws.inputs.register.length;
   if (added === 0) {
      return { status: 'known', message: 'Every bill is booked.', added };
   }
   const notes = [
      `${plural(added, 'new bill')} of ${parsed.bills.length}.`,
      ...parsed.errors.map((e) => `Row ${e.row}: ${e.message}`),
   ];
   const by = `inbox:${arrival.from}`;
   const source = sourceOf(arrival, 'register', added, notes, now);
   replaceInputs(ws, { register, sources: [source], by }, now);
   return {
      status: 'added',
      message: `Booked ${plural(added, 'new bill')}.`,
      added,
   };
}

/**
 * Purpose: take a GSTR-2B for the month being worked on or the one
 * after. Another business's, or another month's, is refused: a file
 * nobody looked at must not switch the books to a different month.
 */
export function takeGstr2b(
   ws: Workspace,
   json: string,
   arrival: Arrival,
   now: Date,
): ArrivalResult {
   const first = parseGstr2b(json, 'gstr2b', 'P');
   if (first.buyerGstin !== ws.business.gstin) {
      return refused(
         `This GSTR-2B is for ${first.buyerGstin ?? 'an unnamed business'}, ` +
            `not ${ws.business.gstin}.`,
      );
   }
   const current = first.period === ws.period;
   if (!current && first.period !== nextPeriod(ws.period)) {
      return refused(
         `This GSTR-2B is for ${first.period ? periodLabel(first.period) : 'no month'}; ` +
            `the books are on ${periodLabel(ws.period)}.`,
      );
   }
   const kind = current ? 'gstr2b' : 'gstr2b-next';
   const { bills, warnings } = current ? first : parseGstr2b(json, kind, 'N');
   const by = `inbox:${arrival.from}`;
   const source = sourceOf(arrival, kind, bills.length, warnings, now);
   replaceInputs(
      ws,
      current
         ? { portal: bills, sources: [source], by }
         : { nextPortal: bills, sources: [source], by },
      now,
   );
   return {
      status: 'added',
      message:
         `GSTR-2B for ${periodLabel(first.period ?? ws.period)} in: ` +
         `${plural(bills.length, 'bill')}.`,
      added: bills.length,
   };
}

/**
 * Purpose: book a bill the model read, if the reading passes every
 * check, the bill is made out to this business and it is not booked yet.
 */
export function takeReading(
   ws: Workspace,
   reading: ReadBill,
   arrival: Arrival,
   now: Date,
): ArrivalResult {
   const id = freeRegisterId(ws.inputs.register, '-P');
   const { bill, problems } = billFromReading(reading, id);
   if (!bill) return refused(`Could not book it: ${problems.join(' ')}`);
   const wrong = notOurs(reading, ws.business.gstin);
   if (wrong) return refused(wrong);
   const key = billKey(bill);
   if (ws.inputs.register.some((b) => billKey(b) === key)) {
      return {
         status: 'known',
         message: `${bill.invoiceNo} from ${bill.supplierName} is booked already.`,
         added: 0,
      };
   }
   const note = `${bill.invoiceNo} from ${bill.supplierName}`;
   replaceInputs(
      ws,
      {
         register: [...ws.inputs.register, bill],
         sources: [sourceOf(arrival, 'photo', 1, [note], now)],
         by: `inbox:${arrival.from}`,
      },
      now,
   );
   return { status: 'added', message: `Booked ${note}.`, added: 1 };
}
