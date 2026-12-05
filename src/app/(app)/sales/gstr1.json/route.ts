/**
 * GSTR-1 download.
 *
 * Purpose: the signed-in client's GSTR-1 for the month as the JSON the
 * GST portal's offline tool imports.
 */
import { toGstr1Json } from '@/domain/returns/gstr1';
import { requireClient } from '@/server/clients';
import { loadWorkspace } from '@/server/store';

/**
 * Purpose: the file, or 404 when no sales register was given.
 */
export async function GET(): Promise<Response> {
   const ws = await loadWorkspace(await requireClient());
   const sales = ws.inputs.sales;
   if (!sales?.length) {
      return new Response('No sales register this month.', { status: 404 });
   }
   const name = `GSTR1_${ws.business.gstin}_${ws.period}.json`;
   return new Response(toGstr1Json(sales, ws.business.gstin, ws.period), {
      headers: {
         'Content-Type': 'application/json',
         'Content-Disposition': `attachment; filename="${name}"`,
      },
   });
}
