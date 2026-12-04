/**
 * Synthetic suppliers.
 *
 * Purpose: build suppliers with valid (checksummed) GSTINs, invented
 * names and a per-supplier invoice-number style.
 */
import { gstinCheckChar } from '@/domain/gst/gstin';
import {
   LETTERS,
   NAME_CORES,
   NAME_PREFIXES,
   PAN_ENTITY_CODES,
   SUPPLIER_STATES,
} from '@/synth/catalog';
import type { Rng } from '@/synth/rng';

export type InvoiceStyle = 'fy-slash' | 'initials-dash' | 'plain' | 'yy-tail';

export interface Supplier {
   gstin: string;
   name: string;
   stateCode: string;
   style: InvoiceStyle;
   initials: string;
   nextSeq: number;
}

const STYLES: InvoiceStyle[] = [
   'fy-slash',
   'initials-dash',
   'plain',
   'yy-tail',
];
const SEQ_START_MIN = 1000;
const SEQ_START_MAX = 8000;

/**
 * Purpose: a valid GSTIN for a state: PAN + entity number + 'Z' +
 * check character.
 */
export function makeGstin(rng: Rng, stateCode: string): string {
   const letters = (n: number) =>
      Array.from({ length: n }, () => rng.pick([...LETTERS])).join('');
   const pan =
      letters(3) +
      rng.pick(PAN_ENTITY_CODES) +
      letters(1) +
      String(rng.int(0, 9999)).padStart(4, '0') +
      letters(1);
   const body = `${stateCode}${pan}${rng.int(1, 3)}Z`;
   return `${body}${gstinCheckChar(body)}`;
}

/**
 * Purpose: n suppliers with distinct GSTINs and names.
 */
export function makeSuppliers(rng: Rng, count: number): Supplier[] {
   const suppliers: Supplier[] = [];
   const usedNames = new Set<string>();
   while (suppliers.length < count) {
      const name = `${rng.pick(NAME_PREFIXES)} ${rng.pick(NAME_CORES)}`;
      if (usedNames.has(name)) continue;
      usedNames.add(name);
      const stateCode = rng.pick(SUPPLIER_STATES);
      suppliers.push({
         gstin: makeGstin(rng, stateCode),
         name,
         stateCode,
         style: rng.pick(STYLES),
         initials: name
            .split(' ')
            .map((w) => w.charAt(0))
            .join('')
            .concat(rng.pick([...LETTERS])),
         nextSeq: rng.int(SEQ_START_MIN, SEQ_START_MAX),
      });
   }
   return suppliers;
}

/**
 * Purpose: the next invoice number of a supplier, in its own style.
 * Advances the supplier's sequence.
 */
export function nextInvoiceNo(supplier: Supplier, fyTag: string): string {
   const seq = supplier.nextSeq;
   supplier.nextSeq += 1;
   switch (supplier.style) {
      case 'fy-slash':
         return `INV/${fyTag}/${String(seq).padStart(5, '0')}`;
      case 'initials-dash':
         return `${supplier.initials}-${seq}`;
      case 'plain':
         return String(seq);
      case 'yy-tail':
         return `${supplier.initials}/${seq}/${fyTag.slice(0, 2)}`;
   }
}
