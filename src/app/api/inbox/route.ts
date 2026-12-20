/**
 * Inbox endpoint.
 *
 * Purpose: where a connector (the Gmail script in connectors/, or the
 * accounts software's scheduled export) sends new files, so bills reach
 * the books without anyone uploading them. The client's access code in
 * the x-milaan-code header says whose books; demo shops have no code
 * and take no files this way.
 */
import { clientForCode } from '@/server/clients';
import { MAX_FILE_BYTES, receiveFile } from '@/server/inbox';

const MAX_SENDER = 40;

/**
 * Purpose: one multipart "file", and an optional "from" naming the
 * connector. 200 when taken or already known, 422 when the file was
 * read but not fit to book, 4xx/5xx otherwise.
 */
export async function POST(request: Request): Promise<Response> {
   const code = request.headers.get('x-milaan-code') ?? '';
   const client = await clientForCode(code);
   if (!client) {
      return Response.json({ error: 'Unknown access code.' }, { status: 401 });
   }
   let form: FormData;
   try {
      form = await request.formData();
   } catch {
      return Response.json(
         { error: 'Send the file as multipart form data.' },
         { status: 400 },
      );
   }
   const file = form.get('file');
   if (!(file instanceof File) || file.size === 0) {
      return Response.json({ error: 'No file.' }, { status: 400 });
   }
   if (file.size > MAX_FILE_BYTES) {
      return Response.json({ error: 'Over 5 MB.' }, { status: 413 });
   }
   const from =
      String(form.get('from') ?? '')
         .trim()
         .slice(0, MAX_SENDER) || 'a connector';
   try {
      const result = await receiveFile(
         client.id,
         {
            name: file.name,
            type: file.type,
            bytes: Buffer.from(await file.arrayBuffer()),
         },
         from,
      );
      return Response.json(result, {
         status: result.status === 'refused' ? 422 : 200,
      });
   } catch (error) {
      const reason =
         error instanceof Error ? error.message : 'Unreadable file.';
      return Response.json({ error: reason }, { status: 502 });
   }
}
