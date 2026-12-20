/**
 * GSTR-3B file.
 *
 * Purpose: an approved return as JSON in the GST offline tool's layout,
 * so the figures are uploaded instead of typed. Tables Milaan has no
 * data for (zero-rated, exempt and non-GST supplies, imports) are
 * written as zero for the owner to fill in on the portal.
 */
import { formatPeriod, parsePeriod } from '@/domain/gst/period';
import { roundRupees, zeroCredit } from '@/domain/gst/money';
import type { TaxCredit } from '@/domain/gst/types';
import type { Gstr3bDraft } from '@/domain/returns/gstr3b';

/**
 * Purpose: tax by head under the portal's field names.
 */
function heads(tax: TaxCredit) {
   return {
      iamt: roundRupees(tax.igst),
      camt: roundRupees(tax.cgst),
      samt: roundRupees(tax.sgst),
      csamt: roundRupees(tax.cess),
   };
}

/**
 * Purpose: one head-by-head sum, a and sign times b.
 */
function combine(a: TaxCredit, b: TaxCredit, sign: 1 | -1): TaxCredit {
   return {
      igst: a.igst + sign * b.igst,
      cgst: a.cgst + sign * b.cgst,
      sgst: a.sgst + sign * b.sgst,
      cess: a.cess + sign * b.cess,
   };
}

/**
 * Purpose: the return as the JSON text the offline tool reads.
 */
export function toGstr3bJson(draft: Gstr3bDraft, gstin: string): string {
   const parsed = parsePeriod(draft.period);
   const none = heads(zeroCredit());
   // ----- 4A(5): everything claimed but reverse charge, with credit
   // ----- taken back after payment (rule 37) added in.
   const other = combine(
      combine(draft.itcAvailable, draft.itcRcm, -1),
      draft.itcReclaimed,
      1,
   );
   const net = combine(
      combine(draft.itcAvailable, draft.itcReclaimed, 1),
      draft.itcReversed,
      -1,
   );
   const doc = {
      gstin,
      ret_period: parsed
         ? formatPeriod(parsed.month, parsed.year)
         : draft.period,
      sup_details: {
         osup_det: {
            txval: roundRupees(draft.outward.taxable),
            ...heads(draft.outward.tax),
         },
         osup_zero: { txval: 0, iamt: 0, csamt: 0 },
         osup_nil_exmp: { txval: 0 },
         isup_rev: {
            txval: roundRupees(draft.inwardRcm.taxable),
            ...heads(draft.inwardRcm.tax),
         },
         osup_nongst: { txval: 0 },
      },
      inter_sup: { unreg_details: [], comp_details: [], uin_details: [] },
      itc_elg: {
         itc_avl: [
            { ty: 'IMPG', ...none },
            { ty: 'IMPS', ...none },
            { ty: 'ISRC', ...heads(draft.itcRcm) },
            { ty: 'ISD', ...none },
            { ty: 'OTH', ...heads(other) },
         ],
         itc_rev: [
            { ty: 'RUL', ...none },
            { ty: 'OTH', ...heads(draft.itcReversed) },
         ],
         itc_net: heads(net),
         itc_inelg: [
            { ty: 'RUL', ...heads(draft.itcReclaimed) },
            { ty: 'OTH', ...heads(draft.itcIneligible) },
         ],
      },
      inward_sup: {
         isup_details: [
            { ty: 'GST', inter: 0, intra: 0 },
            { ty: 'NONGST', inter: 0, intra: 0 },
         ],
      },
      intr_ltfee: { intr_details: none },
   };
   return JSON.stringify(doc, null, 2);
}
