'use server';
/**
 * Server actions.
 *
 * Purpose: everything a person can do from the screens: run the month
 * again, approve or reject an action, and reset the demo. Each one
 * validates its input, goes through the serialised store, and
 * refreshes the screens.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { runMonth } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { pipelineDeps } from '@/server/firm';
import { resetWorkspace, updateWorkspace } from '@/server/store';

const OWNER = { kind: 'human' as const, name: 'owner' };
const MAX_NOTE = 280;

/**
 * Purpose: run the month again now, even on unchanged inputs.
 */
export async function checkAgain(): Promise<void> {
   await updateWorkspace((ws) => runMonth(ws, pipelineDeps(), 'owner', true));
   revalidatePath('/', 'layout');
}

/**
 * Purpose: approve or reject one action from the Actions screen.
 */
export async function decideAction(form: FormData): Promise<void> {
   const id = String(form.get('id') ?? '');
   const decision = form.get('decision');
   if (!/^A-[0-9a-f]+$/.test(id)) throw new Error('Unknown action.');
   if (decision !== 'approve' && decision !== 'reject') {
      throw new Error('Unknown decision.');
   }
   const note = String(form.get('note') ?? '').trim().slice(0, MAX_NOTE);
   await updateWorkspace((ws) =>
      decide(ws, id, decision, OWNER, note || null, new Date()),
   );
   revalidatePath('/', 'layout');
   redirect(`/actions?id=${id}`);
}

/**
 * Purpose: throw the workspace away and start the demo client afresh.
 */
export async function resetDemo(): Promise<void> {
   await resetWorkspace();
   revalidatePath('/', 'layout');
   redirect('/');
}
