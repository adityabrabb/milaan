/**
 * Gemini bill reader.
 *
 * Purpose: read a photo or PDF of a purchase bill into the register's
 * fields. The model only reads; every figure it returns is checked
 * (GSTIN checksum, tax adding up to the total) before the bill is
 * booked, and a failed check is shown, never hidden.
 */
import { GoogleGenAI } from '@google/genai';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

export interface ReadBill {
   supplierGstin: string;
   supplierName: string;
   invoiceNo: string;
   invoiceDate: string; // as printed
   taxable: number;
   igst: number;
   cgst: number;
   sgst: number;
   cess: number;
   total: number;
}

const BILL_SCHEMA = {
   type: 'object',
   properties: {
      supplierGstin: {
         type: 'string',
         description: "Seller's 15-character GSTIN",
      },
      supplierName: { type: 'string' },
      invoiceNo: { type: 'string' },
      invoiceDate: { type: 'string', description: 'As printed, day first' },
      taxable: { type: 'number', description: 'Total taxable value in rupees' },
      igst: { type: 'number' },
      cgst: { type: 'number' },
      sgst: { type: 'number' },
      cess: { type: 'number' },
      total: { type: 'number', description: 'Invoice total in rupees' },
   },
   required: [
      'supplierGstin',
      'supplierName',
      'invoiceNo',
      'invoiceDate',
      'taxable',
      'igst',
      'cgst',
      'sgst',
      'cess',
      'total',
   ],
} as const;

const PROMPT =
   'This is an Indian GST tax invoice for a purchase. Read the seller ' +
   '(supplier) details, not the buyer. Give amounts in rupees as plain ' +
   'numbers; a tax head that is not on the bill is 0. Do not guess: if ' +
   'a field is unreadable, return an empty string or 0.';

/**
 * Purpose: read one bill image (base64) with Gemini.
 */
export async function readBill(
   apiKey: string,
   image: { mimeType: string; base64: string },
   model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL,
): Promise<ReadBill> {
   const ai = new GoogleGenAI({ apiKey });
   const response = await ai.models.generateContent({
      model,
      contents: [
         {
            role: 'user',
            parts: [
               { inlineData: { mimeType: image.mimeType, data: image.base64 } },
               { text: PROMPT },
            ],
         },
      ],
      config: {
         responseMimeType: 'application/json',
         responseJsonSchema: BILL_SCHEMA,
         temperature: 0,
      },
   });
   const raw = response.text;
   if (!raw) throw new Error('Gemini returned no reading.');
   return JSON.parse(raw) as ReadBill;
}
