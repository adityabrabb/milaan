'use server';
/**
 * Sign-in actions.
 *
 * Purpose: what the welcome page's forms do: register a business,
 * sign in with an access code, reopen a client this browser knows,
 * open the demo shop, and sign out.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
   endSession,
   registerClient,
   resumeSession,
   startSession,
} from '@/server/clients';

const WRONG_CODE = 'That access code does not open any books. Check it.';

/**
 * Purpose: send the owner back to the welcome page with a message.
 */
function backWith(error: string): never {
   redirect(`/start?error=${encodeURIComponent(error)}`);
}

/**
 * Purpose: register a business and land on its first screen.
 */
export async function registerBusiness(form: FormData): Promise<void> {
   let code = '';
   try {
      ({ code } = await registerClient(
         {
            legalName: String(form.get('legalName') ?? ''),
            gstin: String(form.get('gstin') ?? ''),
            sample: form.get('start') === 'sample',
            quarterly: form.get('filing') === 'quarterly',
         },
         new Date(),
      ));
   } catch (error) {
      // ----- A system error (it has a code) is for the log, not the owner.
      if (!(error instanceof Error) || 'code' in error) {
         console.error('[milaan] registration failed', error);
         backWith('Could not register just now. Please try again.');
      }
      backWith(error.message);
   }
   await startSession(code);
   revalidatePath('/', 'layout');
   redirect('/?welcome=1');
}

/**
 * Purpose: sign in with an access code.
 */
export async function signIn(form: FormData): Promise<void> {
   const opened = await startSession(String(form.get('code') ?? ''));
   if (!opened) backWith(WRONG_CODE);
   revalidatePath('/', 'layout');
   redirect('/');
}

/**
 * Purpose: reopen a client this browser has opened before.
 */
export async function openRemembered(form: FormData): Promise<void> {
   const opened = await resumeSession(String(form.get('id') ?? ''));
   if (!opened) backWith(WRONG_CODE);
   revalidatePath('/', 'layout');
   redirect('/');
}

/**
 * Purpose: open the demo shop, no registration needed.
 */
export async function openDemo(): Promise<void> {
   await startSession('demo');
   revalidatePath('/', 'layout');
   redirect('/');
}

/**
 * Purpose: sign out of the client on screen.
 */
export async function signOut(): Promise<void> {
   await endSession(false);
   redirect('/start');
}

/**
 * Purpose: sign out and make this browser forget every client.
 */
export async function forgetDevice(): Promise<void> {
   await endSession(true);
   redirect('/start');
}
