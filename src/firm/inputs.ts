/**
 * Replacing a month's inputs.
 *
 * Purpose: put newly imported files into the workspace. A 2B file
 * names the buyer and the period, which become the workspace's. Old
 * pending actions are superseded, since they were built on old data. A
 * sales register sets the tax on sales (3.1(a)) from its invoices. A
 * sample client goes live once its own files have replaced the sample.
 */
import { cleanGstin } from '@/domain/gst/gstin';
import type { Bill } from '@/domain/gst/types';
import { outwardOf, type Sale } from '@/domain/returns/gstr1';
import type { OutwardSupplies } from '@/domain/returns/gstr3b';
import { audit } from '@/firm/audit';
import { demoWorkspace } from '@/firm/seed';
import type { InputSource, Workspace } from '@/firm/types';

export interface NewInputs {
   register?: Bill[];
   portal?: Bill[];
   nextPortal?: Bill[];
   outward?: OutwardSupplies;
   payables?: Bill[];
   sales?: Sale[] | null; // null: totals typed in, no invoices
   buyerGstin?: string | null;
   period?: string | null;
   legalName?: string;
   sources: InputSource[];
   by?: string; // who brought them, when not the owner
}

/**
 * Purpose: apply imported inputs to the workspace.
 */
export function replaceInputs(ws: Workspace, next: NewInputs, now: Date): void {
   const inputs = ws.inputs;
   if (next.register) inputs.register = next.register;
   if (next.portal) inputs.portal = next.portal;
   if (next.nextPortal) inputs.nextPortal = next.nextPortal;
   if (next.outward) inputs.outward = next.outward;
   // ----- A sales register sets the tax on sales; typed totals drop it.
   if (next.sales) inputs.outward = outwardOf(next.sales);
   if (next.sales !== undefined) inputs.sales = next.sales;
   if (next.payables) inputs.payables = next.payables;
   if (next.buyerGstin) {
      ws.business.gstin = next.buyerGstin;
      ws.business.stateCode = next.buyerGstin.slice(0, 2);
   }
   if (next.legalName) ws.business.legalName = next.legalName;
   if (next.period && next.period !== ws.period) {
      ws.period = next.period;
      ws.timesAsked = {};
   }
   inputs.sources = [...next.sources, ...inputs.sources];
   markSampleSuppliers(ws, next, now);
   goLive(ws);
   for (const p of ws.proposals) {
      if (p.status === 'pending') p.status = 'superseded';
   }
   audit(
      ws,
      {
         actor: next.by ?? 'owner',
         action: 'import',
         target: next.sources.map((s) => s.name).join(', '),
         detail: next.sources.map((s) => `${s.rows} rows`).join(', '),
      },
      now,
   );
}

/**
 * Purpose: remember which suppliers come from Milaan's own sample files.
 * They are made up, but their names and GSTINs look real, so they must
 * never be looked up or written to, whoever uploads them.
 */
function markSampleSuppliers(ws: Workspace, next: NewInputs, now: Date): void {
   const made = new Set(demoWorkspace(now).syntheticGstins);
   const bills = [
      ...(next.register ?? []),
      ...(next.portal ?? []),
      ...(next.nextPortal ?? []),
   ];
   const found = bills
      .map((b) => cleanGstin(b.gstin))
      .filter((g) => made.has(g));
   if (found.length === 0) return;
   ws.syntheticGstins = [...new Set([...(ws.syntheticGstins ?? []), ...found])];
}

// ----- The files that must be the client's own before anything is real.
const OWN_FILES = ['register', 'gstr2b', 'sales'] as const;

/**
 * Purpose: move a sample client to its own books once the purchase
 * register, GSTR-2B and sales are all its own. What is left of the
 * sample (later 2B, unpaid bills, simulated messages and filings) goes,
 * so none of it ends up in a real return.
 */
function goLive(ws: Workspace): void {
   if (ws.mode !== 'sample') return;
   const given = new Set(ws.inputs.sources.map((s) => s.kind));
   if (!OWN_FILES.every((kind) => given.has(kind))) return;
   ws.mode = 'live';
   ws.inputs.sources = ws.inputs.sources.filter((s) => s.kind !== 'demo');
   if (!given.has('gstr2b-next')) ws.inputs.nextPortal = [];
   if (!given.has('payables')) ws.inputs.payables = null;
   ws.suppliers = {};
   ws.timesAsked = {};
   ws.outbox = [];
   ws.filings = [];
   ws.replies = [];
   ws.reversals = [];
}
