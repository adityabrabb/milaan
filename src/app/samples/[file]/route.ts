/**
 * Sample files.
 *
 * Purpose: the demo month as real files in the portal's and Tally's
 * layouts, so anyone can download them, edit them and upload them
 * back to see the firm work on "their" data. The GSTR-2B files are made
 * out to the signed-in client's own GSTIN. The Gmail connector script is
 * served from here too.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { nextPeriod } from '@/domain/gst/period';
import { demoWorkspace } from '@/firm/seed';
import {
   toGstr2bJson,
   toPayablesCsv,
   toRegisterCsv,
   toSalesCsv,
} from '@/ingest/export';
import { activeClient } from '@/server/clients';
import { loadWorkspace } from '@/server/store';

const FILES = {
   'purchase-register.csv': 'text/csv; charset=utf-8',
   'gstr2b.json': 'application/json',
   'gstr2b-next-month.json': 'application/json',
   'unpaid-bills.csv': 'text/csv; charset=utf-8',
   'sales-register.csv': 'text/csv; charset=utf-8',
   'gmail-bills.gs': 'text/plain; charset=utf-8',
} as const;

// ----- The Gmail connector, kept as a plain file so it can be read.
const GMAIL_SCRIPT = path.join(process.cwd(), 'connectors/gmail-bills.gs');

type FileName = keyof typeof FILES;

/**
 * Purpose: one sample file by name.
 */
export async function GET(
   _request: Request,
   { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
   const { file } = await params;
   if (!(file in FILES)) return new Response('Not found', { status: 404 });
   const name = file as FileName;
   if (name === 'gmail-bills.gs') {
      return download(name, await readFile(GMAIL_SCRIPT, 'utf8'));
   }
   const ws = demoWorkspace(new Date());
   // ----- Made out to the signed-in client, so their own samples load.
   const client = await activeClient();
   const gstin =
      client && !client.demo
         ? (await loadWorkspace(client.id)).business.gstin
         : ws.business.gstin;
   const body =
      name === 'sales-register.csv'
         ? toSalesCsv(ws.inputs.sales ?? [])
         : name === 'unpaid-bills.csv'
           ? toPayablesCsv(ws.inputs.payables ?? [])
           : name === 'purchase-register.csv'
             ? toRegisterCsv(ws.inputs.register)
             : name === 'gstr2b.json'
               ? toGstr2bJson(ws.inputs.portal, gstin, ws.period)
               : toGstr2bJson(
                    ws.inputs.nextPortal,
                    gstin,
                    nextPeriod(ws.period),
                 );
   return download(name, body);
}

/**
 * Purpose: a file as a download.
 */
function download(name: FileName, body: string): Response {
   return new Response(body, {
      headers: {
         'Content-Type': FILES[name],
         'Content-Disposition': `attachment; filename="${name}"`,
      },
   });
}
