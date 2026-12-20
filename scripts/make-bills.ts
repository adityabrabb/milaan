/**
 * Bill image generator.
 *
 * Purpose: draw the bill images the Gemini evaluation reads, with the
 * right answer for each: four layouts Indian shops really get (a Tally
 * print, a designed invoice, a till receipt, a filled-in bill book), in
 * clean, phone-photo, poor and scanned-PDF quality, and one bill per
 * layout that must be refused. All names and GSTINs are made up. The
 * images are kept in the repo, since fonts differ between machines.
 * Usage: npm run eval:bills:make
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { gstinCheckChar } from '@/domain/gst/gstin';
import { roundRupees } from '@/domain/gst/money';
import type { BillCase, BillSet } from '@/eval/bills';
import type { ReadBill } from '@/integrations/gemini';
import { taxFor } from '@/synth/bills';
import { Rng } from '@/synth/rng';
import { makeSuppliers, nextInvoiceNo, type Supplier } from '@/synth/suppliers';

const SEED = 4;
const OUT = path.resolve('eval/bills');
const BUYER = { name: 'Demo Kirana Mart', state: '27' };
const ITEMS = [
   ['Toor dal 30 kg bag', '0713'],
   ['Sunflower oil 15 L tin', '1512'],
   ['Detergent powder 5 kg', '3402'],
   ['Biscuits assorted, carton', '1905'],
   ['Steel storage rack', '9403'],
   ['LED tube light 20 W', '8539'],
   ['Packing tape, box of 72', '3919'],
   ['Basmati rice 25 kg bag', '1006'],
] as const;
const RATES = [0.05, 0.18];
const FY = '26-27';
const MONTHS = ['Oct', 'Nov'];

const LAYOUTS = ['Tally print', 'designed', 'till receipt', 'bill book'];
// ----- Each layout gets these, the last one a trap.
const QUALITIES = ['clean', 'phone', 'phone', 'poor', 'scanned PDF', 'clean'];
// ----- One trap per layout, in layout order.
const TRAPS = [
   'the seller’s GSTIN is misprinted (its check digit is wrong)',
   'the total does not add up',
   'it is made out to another business',
   'it does not name the buyer’s GSTIN',
];

interface Line {
   name: string;
   hsn: string;
   qty: number;
   rate: number;
   amount: number;
}

interface Sheet {
   truth: ReadBill;
   seller: Supplier;
   lines: Line[];
   percent: number; // the bill's GST rate
   roundOff: number;
   buyerName: string;
   dateText: string;
}

/**
 * Purpose: rupees as printed on a bill: Indian commas, two decimals.
 */
function inr(value: number): string {
   return value.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
   });
}

const esc = (s: string) =>
   s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Purpose: one text run at a place.
 */
function text(
   x: number,
   y: number,
   value: string,
   o: {
      size?: number;
      bold?: boolean;
      end?: boolean;
      font?: string;
      fill?: string;
   } = {},
): string {
   return (
      `<text x="${x}" y="${y}" font-size="${o.size ?? 22}"` +
      ` font-family="${o.font ?? 'Arial'}" fill="${o.fill ?? '#111'}"` +
      `${o.bold ? ' font-weight="700"' : ''}` +
      `${o.end ? ' text-anchor="end"' : ''}>${esc(value)}</text>`
   );
}

const rule = (x1: number, y1: number, x2: number, y2: number, c = '#333') =>
   `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="2"/>`;

const page = (w: number, h: number, body: string, paper = '#fff') =>
   `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
   `<rect width="${w}" height="${h}" fill="${paper}"/>${body}</svg>`;

/**
 * Purpose: the tax rows a bill prints: IGST, or CGST and SGST.
 */
function taxRows(s: Sheet): [string, number][] {
   const t = s.truth;
   const rows: [string, number][] =
      t.igst > 0
         ? [[`IGST @ ${s.percent}%`, t.igst]]
         : [
              [`CGST @ ${s.percent / 2}%`, t.cgst],
              [`SGST @ ${s.percent / 2}%`, t.sgst],
           ];
   if (s.roundOff !== 0) rows.push(['Round off', s.roundOff]);
   return rows;
}

/**
 * Purpose: a Tally-style print: boxes, small type, two parties stacked.
 */
function tallyPrint(s: Sheet): string {
   const t = s.truth;
   const out = [
      text(500, 50, 'TAX INVOICE', { bold: true, size: 26 }),
      '<rect x="40" y="70" width="1120" height="1480" fill="none" stroke="#333" stroke-width="2"/>',
      text(60, 110, t.supplierName, { bold: true, size: 26 }),
      text(60, 142, 'Shop 14, Market Yard Road', { size: 20 }),
      text(60, 170, `GSTIN/UIN: ${t.supplierGstin}`, { size: 20 }),
      text(60, 198, `State Code: ${s.seller.stateCode}`, { size: 20 }),
      rule(40, 225, 620, 225),
      text(60, 255, 'Buyer (Bill to)', { size: 18 }),
      text(60, 287, s.buyerName, { bold: true, size: 24 }),
      text(60, 317, `GSTIN/UIN: ${t.buyerGstin}`, { size: 20 }),
      text(60, 345, 'State Name: Maharashtra, Code: 27', { size: 20 }),
      rule(620, 70, 620, 380),
      text(640, 102, 'Invoice No.', { size: 18 }),
      text(640, 134, t.invoiceNo, { bold: true }),
      text(900, 102, 'Dated', { size: 18 }),
      text(900, 134, s.dateText, { bold: true }),
      rule(620, 155, 1160, 155),
      text(640, 185, 'Delivery Note', { size: 18 }),
      text(900, 185, 'Mode/Terms of Payment', { size: 18 }),
      text(900, 213, '30 Days', { size: 20 }),
      rule(40, 380, 1160, 380),
   ];
   const cols = [70, 110, 590, 720, 900, 1140];
   ['Sl', 'Description of Goods', 'HSN/SAC', 'Qty', 'Rate', 'Amount'].forEach(
      (h, i) => out.push(text(cols[i] ?? 0, 412, h, { size: 18, end: i > 2 })),
   );
   out.push(rule(40, 428, 1160, 428));
   s.lines.forEach((l, i) => {
      const y = 465 + i * 38;
      out.push(
         text(70, y, String(i + 1), { size: 20 }),
         text(110, y, l.name, { size: 20, bold: true }),
         text(590, y, l.hsn, { size: 20 }),
         text(720, y, `${l.qty} Nos`, { size: 20, end: true }),
         text(900, y, inr(l.rate), { size: 20, end: true }),
         text(1140, y, inr(l.amount), { size: 20, end: true }),
      );
   });
   let y = 480 + s.lines.length * 38;
   out.push(
      rule(950, y, 1140, y),
      text(1140, y + 30, inr(t.taxable), { size: 20, end: true }),
   );
   y += 66;
   for (const [label, value] of taxRows(s)) {
      out.push(
         text(560, y, label, { size: 20, bold: true }),
         text(1140, y, inr(value), { size: 20, end: true }),
      );
      y += 34;
   }
   out.push(
      rule(40, 1150, 1160, 1150),
      text(560, 1185, 'Total', { bold: true }),
      text(1140, 1185, `₹ ${inr(t.total)}`, {
         bold: true,
         end: true,
         size: 24,
      }),
      rule(40, 1205, 1160, 1205),
      text(
         60,
         1240,
         `Taxable Value: ${inr(t.taxable)}    Tax Amount: ${inr(t.igst + t.cgst + t.sgst)}`,
         { size: 20 },
      ),
      text(
         60,
         1440,
         'Declaration: we declare that this invoice shows the actual price.',
         { size: 16 },
      ),
      text(1140, 1440, `for ${t.supplierName}`, { size: 18, end: true }),
      text(1140, 1520, 'Authorised Signatory', { size: 18, end: true }),
   );
   return page(1200, 1600, out.join(''));
}

/**
 * Purpose: a designed invoice: colour band, totals box on the right.
 */
function designed(s: Sheet): string {
   const t = s.truth;
   const g = 'Georgia';
   const out = [
      '<rect width="1200" height="190" fill="#1f4e5f"/>',
      text(60, 90, t.supplierName, { font: g, size: 42, fill: '#fff' }),
      text(60, 135, `GSTIN ${t.supplierGstin}`, { size: 22, fill: '#d7e6ea' }),
      text(1140, 90, 'Invoice', { font: g, size: 42, fill: '#fff', end: true }),
      text(60, 250, 'BILLED TO', { size: 16, fill: '#678' }),
      text(60, 284, s.buyerName, { font: g, size: 28 }),
      text(60, 316, `GSTIN ${t.buyerGstin}`, { size: 20 }),
      text(760, 250, 'INVOICE NUMBER', { size: 16, fill: '#678' }),
      text(760, 282, t.invoiceNo, { size: 24 }),
      text(760, 324, 'INVOICE DATE', { size: 16, fill: '#678' }),
      text(760, 356, s.dateText, { size: 24 }),
      '<rect x="60" y="410" width="1080" height="50" fill="#e8eff1"/>',
      text(80, 443, 'Item', { size: 18 }),
      text(620, 443, 'HSN', { size: 18 }),
      text(790, 443, 'Qty', { size: 18, end: true }),
      text(950, 443, 'Price', { size: 18, end: true }),
      text(1120, 443, 'Amount', { size: 18, end: true }),
   ];
   s.lines.forEach((l, i) => {
      const y = 505 + i * 52;
      out.push(
         text(80, y, l.name, { size: 21 }),
         text(620, y, l.hsn, { size: 21 }),
         text(790, y, String(l.qty), { size: 21, end: true }),
         text(950, y, inr(l.rate), { size: 21, end: true }),
         text(1120, y, inr(l.amount), { size: 21, end: true }),
         rule(60, y + 18, 1140, y + 18, '#dde5e8'),
      );
   });
   let y = 560 + s.lines.length * 52;
   const row = (label: string, value: string, bold = false) => {
      out.push(
         text(740, y, label, { size: bold ? 26 : 21, bold }),
         text(1120, y, value, { size: bold ? 26 : 21, bold, end: true }),
      );
      y += 42;
   };
   row('Subtotal', `₹${inr(t.taxable)}`);
   for (const [label, value] of taxRows(s)) row(label, `₹${inr(value)}`);
   out.push(rule(740, y - 22, 1120, y - 22));
   y += 16;
   row('Amount due', `₹${inr(t.total)}`, true);
   out.push(
      text(60, 1520, 'Thank you for your business. Payment within 15 days.', {
         font: g,
         size: 20,
         fill: '#678',
      }),
   );
   return page(1200, 1600, out.join(''));
}

/**
 * Purpose: a till receipt: narrow, monospaced, everything in one column.
 */
function tillReceipt(s: Sheet): string {
   const t = s.truth;
   const f = 'Courier New';
   const out: string[] = [];
   let y = 60;
   const left = (v: string, bold = false, size = 22) => {
      out.push(text(30, y, v, { font: f, size, bold }));
      y += 32;
   };
   const pair = (a: string, b: string, bold = false) => {
      out.push(
         text(30, y, a, { font: f, bold }),
         text(570, y, b, { font: f, bold, end: true }),
      );
      y += 32;
   };
   const dashes = () => left('-'.repeat(40));
   left(t.supplierName.toUpperCase(), true, 24);
   left(`GSTIN: ${t.supplierGstin}`);
   left('TAX INVOICE');
   dashes();
   pair('Bill No', t.invoiceNo);
   pair('Date', s.dateText);
   left(`Party: ${s.buyerName}`);
   left(`Party GSTIN: ${t.buyerGstin}`);
   dashes();
   for (const l of s.lines) {
      left(l.name);
      pair(`  ${l.qty} x ${inr(l.rate)}`, inr(l.amount));
   }
   dashes();
   pair('Taxable Amt', inr(t.taxable));
   for (const [label, value] of taxRows(s)) pair(label, inr(value));
   dashes();
   pair('NET TOTAL Rs', inr(t.total), true);
   dashes();
   left('Goods once sold are not taken back');
   return page(600, y + 40, out.join(''), '#fdfdfa');
}

/**
 * Purpose: a printed bill book filled in by hand (a handwriting font,
 * which is tidier than a real hand).
 */
function billBook(s: Sheet): string {
   const t = s.truth;
   const pen = { font: 'Bradley Hand', fill: '#1c3f94', size: 30 };
   const form = '#8a2b2b';
   const print = { fill: form, size: 20 };
   const out = [
      text(60, 90, t.supplierName, {
         fill: form,
         size: 44,
         bold: true,
         font: 'Georgia',
      }),
      text(60, 126, `GSTIN: ${t.supplierGstin}`, print),
      text(860, 60, 'TAX INVOICE', { ...print, bold: true }),
      text(820, 110, 'No.', print),
      text(870, 110, t.invoiceNo, pen),
      text(820, 156, 'Date', print),
      text(880, 156, s.dateText, pen),
      text(60, 200, 'M/s.', print),
      text(120, 200, s.buyerName, pen),
      text(60, 246, 'Party GSTIN', print),
      text(200, 246, t.buyerGstin, pen),
      rule(60, 270, 1140, 270, form),
      text(80, 302, 'Particulars', print),
      text(700, 302, 'Qty', print),
      text(820, 302, 'Rate', print),
      text(1000, 302, 'Amount', print),
      rule(60, 318, 1140, 318, form),
      ...[680, 790, 960].map((x) => rule(x, 270, x, 1000, form)),
   ];
   s.lines.forEach((l, i) => {
      const y = 362 + i * 56;
      out.push(
         text(80, y, l.name, pen),
         text(700, y, String(l.qty), pen),
         text(945, y, inr(l.rate), { ...pen, size: 26, end: true }),
         text(1130, y, inr(l.amount), { ...pen, size: 28, end: true }),
      );
   });
   out.push(rule(60, 1000, 1140, 1000, form));
   let y = 1044;
   for (const [label, value] of [
      ['Taxable value', t.taxable] as [string, number],
      ...taxRows(s),
      ['TOTAL', t.total] as [string, number],
   ]) {
      out.push(
         text(760, y, label, { ...print, end: false }),
         text(1130, y, inr(value), { ...pen, end: true }),
      );
      y += 50;
   }
   out.push(
      text(60, 1330, 'E. & O. E.', print),
      text(1130, 1330, 'Signature', { ...print, end: true }),
   );
   return page(1200, 1380, out.join(''), '#fffbe9');
}

const DRAW = [tallyPrint, designed, tillReceipt, billBook];

/**
 * Purpose: one bill's contents and printed figures. Advances the rng.
 */
function makeSheet(
   rng: Rng,
   seller: Supplier,
   buyerGstin: string,
   no: number,
): Sheet {
   const lines = rng
      .shuffle(ITEMS)
      .slice(0, rng.int(2, 5))
      .map(([name, hsn]) => {
         const qty = rng.int(1, 24);
         const rate = roundRupees(rng.float(45, 2400));
         return { name, hsn, qty, rate, amount: roundRupees(qty * rate) };
      });
   const gst = rng.pick(RATES);
   const taxable = lines.reduce((sum, l) => sum + l.amount, 0);
   const tax = taxFor(taxable, gst, seller.stateCode !== BUYER.state, 0);
   const exact = roundRupees(tax.taxable + tax.igst + tax.cgst + tax.sgst);
   // ----- Most Indian bills round the total to the rupee.
   const total = rng.chance(0.6) ? Math.round(exact) : exact;
   const month = rng.int(0, MONTHS.length - 1);
   const day = String(rng.int(1, 28)).padStart(2, '0');
   const printed = [
      `${day}-${MONTHS[month]}-26`,
      `${day}/${10 + month}/2026`,
      `${day}.${10 + month}.2026`,
   ];
   return {
      truth: {
         supplierGstin: seller.gstin,
         supplierName: seller.name,
         buyerGstin,
         invoiceNo: nextInvoiceNo(seller, FY),
         invoiceDate: `2026-${10 + month}-${day}`,
         ...tax,
         total,
      },
      seller,
      lines,
      percent: Math.round(gst * 100),
      roundOff: roundRupees(total - exact),
      buyerName: BUYER.name,
      dateText: printed[no % printed.length] ?? '',
   };
}

/**
 * Purpose: spoil a bill the way its trap says.
 */
function setTrap(sheet: Sheet, trap: number, other: Supplier): void {
   const t = sheet.truth;
   if (trap === 0) {
      const last = t.supplierGstin.slice(-1);
      t.supplierGstin =
         t.supplierGstin.slice(0, -1) + (last === '7' ? '2' : '7');
   } else if (trap === 1) t.total = roundRupees(t.total + 900);
   else if (trap === 2) {
      t.buyerGstin = other.gstin;
      sheet.buyerName = 'Anand General Stores';
   } else t.buyerGstin = '';
}

/**
 * Purpose: an even speckle, as a cheap camera leaves in poor light.
 */
async function speckle(
   image: Buffer,
   rng: Rng,
   strength: number,
): Promise<Buffer> {
   const { data, info } = await sharp(image)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
   for (let i = 0; i < data.length; i += info.channels) {
      const shift = (rng.next() - 0.5) * strength;
      for (let c = 0; c < info.channels; c += 1) {
         const at = i + c;
         data[at] = Math.max(0, Math.min(255, (data[at] ?? 0) + shift));
      }
   }
   return sharp(data, { raw: info }).png().toBuffer();
}

/**
 * Purpose: the drawn bill as it would reach Milaan.
 */
async function photograph(
   svg: string,
   quality: string,
   rng: Rng,
): Promise<Buffer> {
   const flat = await sharp(Buffer.from(svg)).png().toBuffer();
   if (quality === 'clean') return flat;
   if (quality === 'scanned PDF') {
      return sharp(flat)
         .grayscale()
         .rotate(0.6, { background: '#fff' })
         .jpeg({ quality: 72 })
         .toBuffer();
   }
   const poor = quality === 'poor';
   const tilted = await sharp(flat)
      .rotate(
         rng.float(poor ? 3 : 1, poor ? 6 : 3) * (rng.chance(0.5) ? 1 : -1),
         {
            background: '#6b5a48',
         },
      )
      .toBuffer();
   const { width = 0, height = 0 } = await sharp(tilted).metadata();
   // ----- A shadow falling across the page.
   const dark = poor ? 0.55 : 0.3;
   const shadow =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0.2" stop-color="#000" stop-opacity="0"/>' +
      `<stop offset="1" stop-color="#000" stop-opacity="${dark}"/>` +
      '</linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>';
   const shaded = await sharp(tilted)
      .composite([{ input: Buffer.from(shadow) }])
      .blur(poor ? 1.5 : 0.7)
      .toBuffer();
   const noisy = await speckle(shaded, rng, poor ? 60 : 24);
   return sharp(noisy)
      .resize({ width: Math.round(width * (poor ? 0.6 : 0.85)) })
      .jpeg({ quality: poor ? 38 : 70 })
      .toBuffer();
}

/**
 * Purpose: a one-page PDF around a JPEG, as office scanners make.
 */
async function pdfOf(jpeg: Buffer): Promise<Buffer> {
   const { width = 0, height = 0, channels } = await sharp(jpeg).metadata();
   const space = channels === 1 ? '/DeviceGray' : '/DeviceRGB';
   const [w, h] = [595, Math.round((595 * height) / width)];
   const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
   const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
         '/Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>',
      `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`,
   ].map((o) => Buffer.from(o));
   objects.push(
      Buffer.concat([
         Buffer.from(
            `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
               `/ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode ` +
               `/Length ${jpeg.length} >>\nstream\n`,
         ),
         jpeg,
         Buffer.from('\nendstream'),
      ]),
   );
   let file = Buffer.from('%PDF-1.4\n');
   const offsets: number[] = [];
   objects.forEach((body, i) => {
      offsets.push(file.length);
      file = Buffer.concat([
         file,
         Buffer.from(`${i + 1} 0 obj\n`),
         body,
         Buffer.from('\nendobj\n'),
      ]);
   });
   const table = offsets
      .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
      .join('');
   const tail =
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}` +
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${file.length}\n%%EOF\n`;
   return Buffer.concat([file, Buffer.from(tail)]);
}

/**
 * Purpose: draw every bill and write the answers beside them.
 */
async function main(): Promise<void> {
   const rng = new Rng(SEED);
   mkdirSync(OUT, { recursive: true });
   const body = `${BUYER.state}AAQFK8812D1Z`;
   const buyerGstin = body + gstinCheckChar(body);
   const sellers = makeSuppliers(rng, LAYOUTS.length * QUALITIES.length + 1);
   const other = sellers.pop();
   if (!other) throw new Error('no suppliers');
   const cases: BillCase[] = [];
   for (const [i, seller] of sellers.entries()) {
      const layout = Math.floor(i / QUALITIES.length);
      const slot = i % QUALITIES.length;
      const quality = QUALITIES[slot] ?? 'clean';
      const isTrap = slot === QUALITIES.length - 1;
      const sheet = makeSheet(rng, seller, buyerGstin, i);
      if (isTrap) setTrap(sheet, layout, other);
      const draw = DRAW[layout];
      if (!draw) throw new Error('no layout');
      const image = await photograph(draw(sheet), quality, rng);
      const pdf = quality === 'scanned PDF';
      const ext = pdf ? 'pdf' : quality === 'clean' ? 'png' : 'jpg';
      const file = `bill-${String(i + 1).padStart(2, '0')}.${ext}`;
      writeFileSync(path.join(OUT, file), pdf ? await pdfOf(image) : image);
      cases.push({
         file,
         layout: LAYOUTS[layout] ?? '',
         quality,
         trap: isTrap ? (TRAPS[layout] ?? null) : null,
         truth: sheet.truth,
      });
   }
   const set: BillSet = { buyerGstin, cases };
   writeFileSync(
      path.join(OUT, 'answers.json'),
      `${JSON.stringify(set, null, 2)}\n`,
   );
   process.stdout.write(`${cases.length} bills written to ${OUT}\n`);
}

main().catch((error: unknown) => {
   process.stderr.write(`${String(error)}\n`);
   process.exitCode = 1;
});
