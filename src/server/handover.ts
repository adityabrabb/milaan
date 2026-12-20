'use server';
/**
 * Hand-over actions.
 *
 * Purpose: the steps only the owner can take after approving: say a
 * message was sent from their own phone, enter the reference the GST
 * portal gave, or take back a return they have not filed yet.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { markSent } from '@/firm/delivery';
import { recordFiling, withdrawFiling } from '@/firm/filing';
import { runMonth } from '@/firm/pipeline';
import { updateActive } from '@/server/clients';
import { pipelineDeps } from '@/server/firm';

const OWNER = { kind: 'human' as const, name: 'owner' };

/**
 * Purpose: an error's text, for the notice on the page.
 */
function reasonOf(error: unknown): string {
   return encodeURIComponent(
      error instanceof Error ? error.message : 'That did not work.',
   );
}

/**
 * Purpose: the owner sent a message themselves.
 */
export async function confirmSent(form: FormData): Promise<void> {
   const id = String(form.get('id') ?? '');
   let error = '';
   try {
      await updateActive((ws) => markSent(ws, id, OWNER, new Date()));
   } catch (caught) {
      error = `?error=${reasonOf(caught)}`;
   }
   revalidatePath('/', 'layout');
   redirect(`/suppliers${error}#sent`);
}

/**
 * Purpose: the owner filed on the portal and enters its reference.
 */
export async function enterReference(form: FormData): Promise<void> {
   const period = String(form.get('period') ?? '');
   const typed = String(form.get('reference') ?? '');
   let error = '';
   try {
      await updateActive((ws) =>
         recordFiling(ws, period, typed, OWNER, new Date()),
      );
   } catch (caught) {
      error = `?error=${reasonOf(caught)}`;
   }
   revalidatePath('/', 'layout');
   redirect(`/return${error}`);
}

/**
 * Purpose: the owner takes back their yes before filing; the return is
 * drafted afresh and waits for a new one.
 */
export async function takeBackReturn(form: FormData): Promise<void> {
   const period = String(form.get('period') ?? '');
   let error = '';
   try {
      await updateActive(async (ws) => {
         withdrawFiling(ws, period, OWNER, new Date());
         await runMonth(ws, pipelineDeps(), 'owner', true);
      });
   } catch (caught) {
      error = `?error=${reasonOf(caught)}`;
   }
   revalidatePath('/', 'layout');
   redirect(`/return${error}`);
}
