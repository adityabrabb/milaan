/**
 * Sample files.
 *
 * Purpose: the demo month as real files in the portal's and Tally's
 * layouts, so anyone can download them, edit them and upload them
 * back to see the firm work on "their" data.
 */
import { nextPeriod } from '@/domain/gst/period';
import { demoWorkspace } from '@/firm/seed';
import { toGstr2bJson, toRegisterCsv } from '@/ingest/export';

const FILES = {
   'purchase-register.csv': 'text/csv; charset=utf-8',
   'gstr2b.json': 'application/json',
   'gstr2b-next-month.json': 'application/json',
} as const;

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
   const ws = demoWorkspace(new Date());
   const gstin = ws.business.gstin;
   const body =
      name === 'purchase-register.csv'
         ? toRegisterCsv(ws.inputs.register)
         : name === 'gstr2b.json'
           ? toGstr2bJson(ws.inputs.portal, gstin, ws.period)
           : toGstr2bJson(ws.inputs.nextPortal, gstin, nextPeriod(ws.period));
   return new Response(body, {
      headers: {
         'Content-Type': FILES[name],
         'Content-Disposition': `attachment; filename="${name}"`,
      },
   });
}
