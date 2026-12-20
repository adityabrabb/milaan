/**
 * GSTR-3B download.
 *
 * Purpose: the return the owner approved, as JSON in the GST offline
 * tool's layout. Only an approved return can be downloaded, so what is
 * filed is what the owner said yes to.
 */
import { toGstr3bJson } from '@/domain/returns/gstr3bJson';
import { approvedReturn } from '@/firm/filing';
import { requireClient } from '@/server/clients';
import { loadWorkspace } from '@/server/store';

/**
 * Purpose: the file, or 404 when no GSTR-3B is approved this month.
 */
export async function GET(request: Request): Promise<Response> {
   const ws = await loadWorkspace(await requireClient());
   const period = new URL(request.url).searchParams.get('period') ?? ws.period;
   const approved = approvedReturn(ws, period);
   if (!approved || approved.filing.form === 'PMT06') {
      return new Response('No approved GSTR-3B for that month.', {
         status: 404,
      });
   }
   const name = `GSTR3B_${ws.business.gstin}_${approved.filing.period}.json`;
   return new Response(
      toGstr3bJson(approved.payload.draft, ws.business.gstin),
      {
         headers: {
            'Content-Type': 'application/json',
            'Content-Disposition': `attachment; filename="${name}"`,
         },
      },
   );
}
