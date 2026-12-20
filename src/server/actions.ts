'use server';
/**
 * Server actions.
 *
 * Purpose: everything a person can do from the screens: run the month
 * again, approve or reject an action (one, or every message of a
 * step), and reset the demo. Each one validates its input, goes
 * through the serialised store, refreshes the screens, and moves the
 * owner on to the next decision of the same step.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { deliverQueued } from '@/firm/delivery';
import { runMonth } from '@/firm/pipeline';
import { configuredMailer } from '@/integrations/resend';
import { decide } from '@/firm/queue';
import { undoBookChange } from '@/firm/undo';
import type { ProposalKind } from '@/firm/types';
import { STEP_IDS, STEP_KINDS, asStepId, pendingFor } from '@/lib/journey';
import { pipelineDeps } from '@/server/firm';
import { activeClient, updateActive } from '@/server/clients';
import { resetDemoWorkspace } from '@/server/store';

const OWNER = { kind: 'human' as const, name: 'owner' };
const MAX_NOTE = 280;

/**
 * Purpose: run the month again now, even on unchanged inputs.
 */
export async function checkAgain(): Promise<void> {
   await updateActive((ws) => runMonth(ws, pipelineDeps(), 'owner', true));
   revalidatePath('/', 'layout');
}

/**
 * Purpose: the journey step an action belongs to.
 */
function stepOf(kind: ProposalKind): string {
   return STEP_IDS.find((id) => STEP_KINDS[id].includes(kind)) ?? 'books';
}

/**
 * Purpose: email what was just approved. A second step on purpose: the
 * approval is saved before anything leaves.
 */
async function sendQueued(): Promise<void> {
   await updateActive((ws) =>
      deliverQueued(ws, configuredMailer(), new Date()),
   );
}

/**
 * Purpose: approve or reject one action, then show the next one
 * waiting in the same step, with a line on what was just done.
 */
export async function decideAction(form: FormData): Promise<void> {
   const id = String(form.get('id') ?? '');
   const decision = form.get('decision');
   if (!/^A-[0-9a-f]+$/.test(id)) throw new Error('Unknown action.');
   if (decision !== 'approve' && decision !== 'reject') {
      throw new Error('Unknown decision.');
   }
   const note = String(form.get('note') ?? '')
      .trim()
      .slice(0, MAX_NOTE);
   const done = await updateActive((ws) =>
      decide(ws, id, decision, OWNER, note || null, new Date()),
   );
   if (done.kind === 'SEND_FOLLOWUP') await sendQueued();
   revalidatePath('/', 'layout');
   redirect(`/actions?step=${stepOf(done.kind)}&done=${id}`);
}

/**
 * Purpose: take back an approved book change, then re-check the month
 * so the fix waits for a yes again.
 */
export async function undoAction(form: FormData): Promise<void> {
   const id = String(form.get('id') ?? '');
   if (!/^A-[0-9a-f]+$/.test(id)) throw new Error('Unknown action.');
   const done = await updateActive(async (ws) => {
      const now = new Date();
      const proposal = undoBookChange(ws, id, OWNER, now);
      await runMonth(ws, { ...pipelineDeps(), now: () => now }, 'owner', true);
      return proposal;
   });
   revalidatePath('/', 'layout');
   redirect(`/actions?step=${stepOf(done.kind)}&show=done&id=${id}`);
}

/**
 * Purpose: approve every message waiting in the suppliers step at
 * once. Each one is still decided by the owner and executed singly.
 */
export async function approveAllMessages(form: FormData): Promise<void> {
   const step = asStepId(String(form.get('step') ?? ''));
   if (step !== 'suppliers') throw new Error('Only messages go in bulk.');
   const count = await updateActive((ws) => {
      const now = new Date();
      const waiting = pendingFor(ws, step);
      for (const p of waiting) {
         decide(ws, p.id, 'approve', OWNER, 'Approved with the rest.', now);
      }
      return waiting.length;
   });
   await sendQueued();
   revalidatePath('/', 'layout');
   redirect(`/actions?step=${step}&sent=${count}`);
}

/**
 * Purpose: throw this visitor's demo shop away and start it afresh.
 */
export async function resetDemo(): Promise<void> {
   const client = await activeClient();
   if (!client?.demo) redirect('/upload');
   await resetDemoWorkspace(client.id);
   revalidatePath('/', 'layout');
   redirect('/');
}
