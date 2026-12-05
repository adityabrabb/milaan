/**
 * Replacing a month's inputs.
 *
 * Purpose: put newly imported files into the workspace. A 2B file
 * names the buyer and the period, which become the workspace's. Old
 * pending actions are superseded, since they were built on old data.
 */
import type { Bill } from '@/domain/gst/types';
import type { OutwardSupplies } from '@/domain/returns/gstr3b';
import { audit } from '@/firm/audit';
import type { InputSource, Workspace } from '@/firm/types';

export interface NewInputs {
   register?: Bill[];
   portal?: Bill[];
   nextPortal?: Bill[];
   outward?: OutwardSupplies;
   payables?: Bill[];
   buyerGstin?: string | null;
   period?: string | null;
   legalName?: string;
   sources: InputSource[];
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
   for (const p of ws.proposals) {
      if (p.status === 'pending') p.status = 'superseded';
   }
   audit(
      ws,
      {
         actor: 'owner',
         action: 'import',
         target: next.sources.map((s) => s.name).join(', '),
         detail: next.sources.map((s) => `${s.rows} rows`).join(', '),
      },
      now,
   );
}
