'use server';
/**
 * Upload actions.
 *
 * Purpose: take the owner's files (purchase register CSV, this and
 * next month's GSTR-2B JSON) and the month's sales tax, check them,
 * and make them the month's inputs. A file that cannot be read sends
 * the owner back with the reason; nothing half-imports.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { roundRupees } from '@/domain/gst/money';
import { parseGstr2b } from '@/ingest/gstr2b';
import { billFromReading, notOurs } from '@/ingest/photo';
import { parseRegisterCsv } from '@/ingest/register';
import { parseSalesCsv } from '@/ingest/sales';
import { readBill } from '@/integrations/gemini';
import { billKey } from '@/domain/recon/keys';
import { freeRegisterId } from '@/firm/arrivals';
import { isLive } from '@/firm/delivery';
import { replaceInputs, type NewInputs } from '@/firm/inputs';
import type { InputSource } from '@/firm/types';
import { activeClient, updateActive } from '@/server/clients';
import { BILL_TYPES, MAX_FILE_BYTES } from '@/server/inbox';

const MAX_NAME = 80;

/**
 * Purpose: a non-empty uploaded file's text, or null when none given.
 */
async function fileText(form: FormData, field: string): Promise<File | null> {
   const value = form.get(field);
   if (!(value instanceof File) || value.size === 0) return null;
   if (value.size > MAX_FILE_BYTES) {
      throw new Error(`${value.name} is over 5 MB.`);
   }
   return value;
}

/**
 * Purpose: a source record for the Your files list.
 */
function source(
   kind: InputSource['kind'],
   name: string,
   rows: number,
   notes: string[],
): InputSource {
   return {
      kind,
      name: name.slice(0, MAX_NAME),
      rows,
      at: new Date().toISOString(),
      notes,
   };
}

/**
 * Purpose: read whichever files were given into new inputs.
 */
async function readFiles(form: FormData): Promise<NewInputs> {
   const next: NewInputs = { sources: [] };
   const register = await fileText(form, 'register');
   if (register) {
      const parsed = parseRegisterCsv(await register.text());
      const notes = [
         ...parsed.errors.map((e) => `Row ${e.row}: ${e.message}`),
         ...parsed.warnings,
      ];
      next.register = parsed.bills;
      next.sources.push(
         source('register', register.name, parsed.bills.length, notes),
      );
   }
   const salesFile = await fileText(form, 'sales');
   if (salesFile) {
      // ----- Sales with no place of supply get the shop's own state
      // ----- once the workspace is open (see uploadFiles).
      const parsed = parseSalesCsv(await salesFile.text(), '');
      if (parsed.sales.length === 0) {
         throw new Error(
            `${salesFile.name}: ${parsed.errors[0]?.message ?? 'no sales found.'}`,
         );
      }
      next.sales = parsed.sales;
      next.sources.push(
         source(
            'sales',
            salesFile.name,
            parsed.sales.length,
            parsed.errors.map((e) => `Row ${e.row}: ${e.message}`),
         ),
      );
   }
   const payables = await fileText(form, 'payables');
   if (payables) {
      const parsed = parseRegisterCsv(await payables.text());
      if (!parsed.bills.some((b) => b.unpaid !== undefined)) {
         throw new Error(
            `${payables.name} has no unpaid (pending) amount column.`,
         );
      }
      next.payables = parsed.bills;
      next.sources.push(
         source('payables', payables.name, parsed.bills.length, [
            ...parsed.errors.map((e) => `Row ${e.row}: ${e.message}`),
            ...parsed.warnings,
         ]),
      );
   }
   for (const [field, kind, prefix] of [
      ['gstr2b', 'gstr2b', 'P'],
      ['gstr2bNext', 'gstr2b-next', 'N'],
   ] as const) {
      const file = await fileText(form, field);
      if (!file) continue;
      const parsed = parseGstr2b(await file.text(), kind, prefix);
      if (kind === 'gstr2b') {
         next.portal = parsed.bills;
         next.buyerGstin = parsed.buyerGstin;
         next.period = parsed.period;
      } else {
         next.nextPortal = parsed.bills;
      }
      next.sources.push(
         source(kind, file.name, parsed.bills.length, parsed.warnings),
      );
   }
   const name = String(form.get('legalName') ?? '')
      .trim()
      .slice(0, MAX_NAME);
   if (name) next.legalName = name;
   return next;
}

/**
 * Purpose: import the uploaded files.
 */
export async function uploadFiles(form: FormData): Promise<void> {
   let message = '';
   try {
      const next = await readFiles(form);
      if (next.sources.length === 0)
         throw new Error('Choose at least one file.');
      const demo = (await activeClient())?.demo ?? false;
      await updateActive((ws) => {
         const buyer = next.buyerGstin;
         if (!demo && buyer && buyer !== ws.business.gstin) {
            throw new Error(
               `This GSTR-2B is for ${buyer}, not your GSTIN ` +
                  `${ws.business.gstin}. Download your own from the GST portal.`,
            );
         }
         for (const sale of next.sales ?? []) {
            if (!sale.pos) sale.pos = ws.business.gstin.slice(0, 2);
         }
         replaceInputs(ws, next, new Date());
      });
      message = `Imported ${next.sources.map((s) => s.name).join(', ')}.`;
   } catch (error) {
      const reason =
         error instanceof Error ? error.message : 'Unreadable file.';
      redirect(`/upload?error=${encodeURIComponent(reason)}`);
   }
   revalidatePath('/', 'layout');
   redirect(`/upload?done=${encodeURIComponent(message)}`);
}

/**
 * Purpose: set the month's tax on sales (from the sales register).
 */
export async function saveSales(form: FormData): Promise<void> {
   const read = (field: string) => {
      const n = Number(String(form.get(field) ?? '0').replace(/[,₹\s]/g, ''));
      return Number.isFinite(n) && n >= 0 ? roundRupees(n) : NaN;
   };
   const outward = {
      taxable: read('taxable'),
      tax: {
         igst: read('igst'),
         cgst: read('cgst'),
         sgst: read('sgst'),
         cess: read('cess'),
      },
   };
   const values = [outward.taxable, ...Object.values(outward.tax)];
   if (values.some((v) => Number.isNaN(v))) {
      redirect(
         '/upload?error=' +
            encodeURIComponent('Amounts must be numbers, zero or more.'),
      );
   }
   await updateActive((ws) =>
      replaceInputs(
         ws,
         {
            outward,
            sales: null,
            sources: [source('sales', 'Sales summary', 1, [])],
         },
         new Date(),
      ),
   );
   revalidatePath('/', 'layout');
   redirect('/upload?done=' + encodeURIComponent('Sales summary saved.'));
}

/**
 * Purpose: read a bill photo with Gemini and book it, or say exactly
 * which check the reading failed.
 */
export async function uploadPhoto(form: FormData): Promise<void> {
   const apiKey = process.env.GEMINI_API_KEY;
   let message = '';
   try {
      if (!apiKey) {
         throw new Error('Bill photos need GEMINI_API_KEY on the server.');
      }
      const file = await fileText(form, 'photo');
      if (!file) throw new Error('Choose a photo or PDF of the bill.');
      if (!BILL_TYPES.includes(file.type)) {
         throw new Error('Use a JPEG, PNG, WebP or PDF.');
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      const reading = await readBill(apiKey, {
         mimeType: file.type,
         base64: bytes.toString('base64'),
      });
      message = await updateActive((ws) => {
         const id = freeRegisterId(ws.inputs.register, '-P');
         const { bill, problems } = billFromReading(reading, id);
         if (!bill) {
            throw new Error(`Could not book it: ${problems.join(' ')}`);
         }
         const key = billKey(bill);
         if (ws.inputs.register.some((b) => billKey(b) === key)) {
            throw new Error(
               `${bill.invoiceNo} from ${bill.supplierName} is already booked.`,
            );
         }
         // ----- The demo shop's GSTIN is made up, so any bill may try it.
         const wrong = isLive(ws) && notOurs(reading, ws.business.gstin);
         if (wrong) throw new Error(wrong);
         replaceInputs(
            ws,
            {
               register: [...ws.inputs.register, bill],
               sources: [
                  source('photo', file.name, 1, [
                     `${bill.invoiceNo} from ${bill.supplierName}`,
                  ]),
               ],
            },
            new Date(),
         );
         return `Booked ${bill.invoiceNo} from ${bill.supplierName}.`;
      });
   } catch (error) {
      const reason =
         error instanceof Error ? error.message : 'Unreadable bill.';
      redirect(`/upload?error=${encodeURIComponent(reason)}`);
   }
   revalidatePath('/', 'layout');
   redirect(`/upload?done=${encodeURIComponent(message)}`);
}
