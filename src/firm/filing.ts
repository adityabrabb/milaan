/**
 * Filing the return.
 *
 * Purpose: what happens after the owner approves a return. For a live
 * client Milaan hands over the return and the owner files it on the GST
 * portal, because only the taxpayer (with an OTP or signature) or a
 * licensed GST Suvidha Provider can. The month counts as filed once the
 * portal's own reference is recorded here. Demo and sample clients get
 * a simulated reference instead.
 */
import { monthFigures } from '@/domain/returns/quarter';
import { noRule37 } from '@/domain/returns/rule37';
import { audit } from '@/firm/audit';
import { isLive } from '@/firm/delivery';
import { shortHash } from '@/firm/hash';
import type { Actor } from '@/firm/queue';
import type { Filing, FilingPayload, Proposal, Workspace } from '@/firm/types';

// ----- An ARN is 15 characters and a challan's CIN 17; banks and older
// ----- returns vary, so only the shape is checked.
const REFERENCE = /^[0-9A-Z]{10,20}$/;

/**
 * Purpose: whether the return (or challan) was really handed in, or
 * simulated for a demo; false while it is only approved.
 */
export function isFiled(filing: Filing): boolean {
   return filing.reference !== '';
}

/**
 * Purpose: this period's filing, approved or filed, or null.
 */
export function filingFor(ws: Workspace, period: string): Filing | null {
   return ws.filings.find((f) => f.period === period) ?? null;
}

/**
 * Purpose: what the portal calls the reference it gives back.
 */
export function referenceName(filing: Pick<Filing, 'form'>): string {
   return filing.form === 'PMT06' ? 'CIN' : 'ARN';
}

/**
 * Purpose: carry out an approved filing: simulated for a demo or sample
 * client, ready to file on the portal for a live one.
 */
export function approveFiling(
   ws: Workspace,
   proposal: Proposal,
   payload: FilingPayload,
   now: Date,
): { ok: boolean; message: string } {
   if (filingFor(ws, payload.period)) {
      return { ok: false, message: `${payload.period} is already filed.` };
   }
   const live = isLive(ws);
   const filing: Filing = {
      period: payload.period,
      reference: live
         ? ''
         : `SIM-${payload.period}-${shortHash([payload, now])}`,
      filedAt: now.toISOString(),
      cashTotal: payload.cashTotal,
      itcClaimed: payload.itcClaimed,
      form: payload.draft.form ?? 'GSTR3B',
      ...(payload.draft.form === 'PMT06'
         ? { figures: monthFigures(payload.draft) }
         : {}),
      mode: live ? 'portal' : 'simulated',
      proposalId: proposal.id,
   };
   ws.filings.unshift(filing);
   if (live) {
      return {
         ok: true,
         message:
            'Approved. Now hand it in on the GST portal and enter the ' +
            `${referenceName(filing)} it gives you on the Return page.`,
      };
   }
   keepReversals(ws, payload);
   const done = filing.form === 'PMT06' ? 'Paid by PMT-06' : 'Filed';
   return {
      ok: true,
      message: `${done} (simulated), reference ${filing.reference}.`,
   };
}

/**
 * Purpose: rule 37: keep what this return reversed, mark what it took
 * back.
 */
function keepReversals(ws: Workspace, payload: FilingPayload): void {
   const { reverse, reclaim } = payload.draft.rule37 ?? noRule37();
   const back = new Set(reclaim.map((r) => r.key));
   ws.reversals = [
      ...reverse,
      ...(ws.reversals ?? []).map((r) =>
         back.has(r.key) && !r.reclaimedIn
            ? { ...r, reclaimedIn: payload.period }
            : r,
      ),
   ];
}

/**
 * Purpose: the return the owner approved for a period, as approved.
 */
export function approvedReturn(
   ws: Workspace,
   period: string,
): { filing: Filing; payload: FilingPayload; proposal: Proposal } | null {
   const filing = filingFor(ws, period);
   const proposal = ws.proposals.find((p) => p.id === filing?.proposalId);
   if (!filing || proposal?.payload.kind !== 'FILE_GSTR3B') return null;
   return { filing, payload: proposal.payload.filing, proposal };
}

/**
 * Purpose: an approved return still waiting for its portal reference;
 * throws when there is none or the actor is not a person.
 */
function waitingReturn(ws: Workspace, period: string, actor: Actor) {
   if (actor.kind !== 'human') {
      throw new Error('Only a person can record a filing.');
   }
   const approved = approvedReturn(ws, period);
   if (!approved || isFiled(approved.filing)) {
      throw new Error('No approved return is waiting to be filed.');
   }
   return approved;
}

/**
 * Purpose: record the portal's reference; the month is filed from here.
 */
export function recordFiling(
   ws: Workspace,
   period: string,
   typed: string,
   actor: Actor,
   now: Date,
): Filing {
   const { filing, payload, proposal } = waitingReturn(ws, period, actor);
   const name = referenceName(filing);
   const reference = typed.toUpperCase().replace(/[\s-]/g, '');
   if (!REFERENCE.test(reference)) {
      throw new Error(
         `That does not look like an ${name}. Copy it from the portal’s ` +
            'confirmation: letters and digits only.',
      );
   }
   filing.reference = reference;
   filing.filedAt = now.toISOString();
   proposal.result = `Filed on the GST portal, ${name} ${reference}.`;
   keepReversals(ws, payload);
   audit(
      ws,
      { actor: actor.name, action: 'filed', target: period, detail: reference },
      now,
   );
   return filing;
}

/**
 * Purpose: take back an approval that was not handed in yet, so the
 * return is drafted again and waits for a new yes.
 */
export function withdrawFiling(
   ws: Workspace,
   period: string,
   actor: Actor,
   now: Date,
): void {
   const { filing, proposal } = waitingReturn(ws, period, actor);
   ws.filings = ws.filings.filter((f) => f !== filing);
   proposal.undoneAt = now.toISOString();
   proposal.result = 'Approval taken back before filing.';
   audit(
      ws,
      { actor: actor.name, action: 'withdraw', target: period, detail: '' },
      now,
   );
}
