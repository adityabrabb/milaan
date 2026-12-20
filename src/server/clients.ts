/**
 * Clients and sign-in.
 *
 * Purpose: the firm's client list and who is signed in. A business
 * registers with its name and GSTIN and gets an access code; the code
 * opens its books on any device. Only a hash of each code is kept.
 * The browser remembers the codes it has opened, so an accountant
 * sees every client they serve on their own machine and no one else's.
 * A visitor who opens the demo shop gets one of their own, known only
 * by a random token in their cookie.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cleanGstin, isValidGstin } from '@/domain/gst/gstin';
import { emptyWorkspace, sampleWorkspace } from '@/firm/seed';
import type { Workspace } from '@/firm/types';
import {
   DATA_DIR,
   demoClientId,
   isDemo,
   removeDemo,
   saveWorkspace,
   updateWorkspace,
} from '@/server/store';

export interface ClientRecord {
   id: string;
   legalName: string;
   gstin: string;
   codeHash: string;
   createdAt: string;
}

// ----- What a page needs to know about the client it is serving.
export interface ActiveClient {
   id: string;
   code: string | null; // null for a demo shop
   demo: boolean;
}

const INDEX_FILE = path.join(DATA_DIR, 'clients.json');
const SESSION_COOKIE = 'milaan_session';
const DEVICE_COOKIE = 'milaan_device';
const DEMO_SESSION = 'demo';
// ----- A demo session cookie: 'demo.' and a 128-bit random token.
const DEMO_COOKIE = /^demo\.([a-f0-9]{32})$/;
const DEMO_TOKEN_BYTES = 16;
const COOKIE_MAX_AGE_S = 60 * 60 * 24 * 365;
const MAX_DEVICE_CLIENTS = 24;
const MAX_NAME = 80;
const ID_BYTES = 8;

// ----- Access codes: 12 characters of Crockford base32 (no I, L, O
// ----- or U, so nothing reads as a different letter), 60 bits.
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 12;
const CODE_GROUP = 4;

let indexQueue: Promise<unknown> = Promise.resolve();

/**
 * Purpose: a fresh access code, grouped for reading aloud.
 */
function newCode(): string {
   const bytes = randomBytes(CODE_LENGTH);
   let code = '';
   for (const b of bytes) code += CODE_ALPHABET[b % CODE_ALPHABET.length];
   return formatCode(code);
}

/**
 * Purpose: a typed code in its canonical form, ignoring case, spaces
 * and dashes; empty when it cannot be a code.
 */
export function formatCode(raw: string): string {
   const plain = raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
   if (plain.length !== CODE_LENGTH) return '';
   const groups = plain.match(new RegExp(`.{${CODE_GROUP}}`, 'g')) ?? [];
   return groups.join('-');
}

/**
 * Purpose: the stored form of a code.
 */
function hashCode(code: string): string {
   return createHash('sha256').update(code).digest('hex');
}

/**
 * Purpose: every registered client.
 */
export async function listClients(): Promise<ClientRecord[]> {
   try {
      return JSON.parse(await readFile(INDEX_FILE, 'utf8')) as ClientRecord[];
   } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
   }
}

/**
 * Purpose: change the client list as one serialised, atomic write.
 */
function updateIndex<T>(change: (list: ClientRecord[]) => T): Promise<T> {
   const next = indexQueue.then(async () => {
      const list = await listClients();
      const result = change(list);
      await mkdir(DATA_DIR, { recursive: true });
      const temp = `${INDEX_FILE}.${process.pid}.tmp`;
      await writeFile(temp, JSON.stringify(list), 'utf8');
      await rename(temp, INDEX_FILE);
      return result;
   });
   indexQueue = next.catch(() => undefined);
   return next;
}

/**
 * Purpose: register a business and open its books. Returns its
 * access code, shown to the owner once on their first screen.
 */
export async function registerClient(
   input: {
      legalName: string;
      gstin: string;
      sample: boolean;
      quarterly?: boolean; // QRMP: file quarterly, pay monthly
   },
   now: Date,
): Promise<{ id: string; code: string }> {
   const legalName = input.legalName.trim().slice(0, MAX_NAME);
   const gstin = cleanGstin(input.gstin);
   if (!legalName) throw new Error('Enter the business name.');
   if (!isValidGstin(gstin)) {
      throw new Error(
         'That GSTIN does not check out. It is 15 characters and its ' +
            'last one is a check digit; look at your registration ' +
            'certificate.',
      );
   }
   const id = randomBytes(ID_BYTES).toString('hex');
   const code = newCode();
   await updateIndex((list) => {
      if (list.some((c) => c.gstin === gstin)) {
         throw new Error(
            'This GSTIN is already a client. Open it with its access code.',
         );
      }
      list.push({
         id,
         legalName,
         gstin,
         codeHash: hashCode(code),
         createdAt: now.toISOString(),
      });
   });
   const business = {
      legalName,
      gstin,
      stateCode: gstin.slice(0, 2),
      filing: input.quarterly ? ('quarterly' as const) : ('monthly' as const),
   };
   const ws: Workspace = input.sample
      ? sampleWorkspace(business, now)
      : emptyWorkspace(business, now);
   await saveWorkspace(id, ws);
   return { id, code };
}

/**
 * Purpose: the client an access code opens, or null.
 */
export async function clientForCode(
   code: string,
): Promise<ClientRecord | null> {
   const canonical = formatCode(code);
   if (!canonical) return null;
   const hash = hashCode(canonical);
   return (await listClients()).find((c) => c.codeHash === hash) ?? null;
}

/**
 * Purpose: a session cookie for a new visitor's own demo shop.
 */
export function newDemoSession(): string {
   return `${DEMO_SESSION}.${randomBytes(DEMO_TOKEN_BYTES).toString('hex')}`;
}

/**
 * Purpose: the client a session cookie opens, or null. The bare 'demo'
 * cookie of earlier versions opened one shop shared by every visitor;
 * it opens nothing now.
 */
export async function clientForSession(
   session: string | undefined,
): Promise<ActiveClient | null> {
   if (!session) return null;
   const token = DEMO_COOKIE.exec(session)?.[1];
   if (token) return { id: demoClientId(token), code: null, demo: true };
   const client = await clientForCode(session);
   return client
      ? { id: client.id, code: formatCode(session), demo: false }
      : null;
}

/**
 * Purpose: the client this browser is signed in to, or null.
 */
export async function activeClient(): Promise<ActiveClient | null> {
   return clientForSession((await cookies()).get(SESSION_COOKIE)?.value);
}

/**
 * Purpose: the signed-in client's id; anyone not signed in goes to
 * the welcome page.
 */
export async function requireClient(): Promise<string> {
   const client = await activeClient();
   if (!client) redirect('/start');
   return client.id;
}

/**
 * Purpose: change the signed-in client's workspace.
 */
export async function updateActive<T>(
   change: (ws: Workspace) => T | Promise<T>,
): Promise<T> {
   return updateWorkspace(change, await requireClient());
}

/**
 * Purpose: the codes this browser has opened.
 */
async function deviceCodes(): Promise<string[]> {
   const raw = (await cookies()).get(DEVICE_COOKIE)?.value ?? '';
   return raw.split('.').map(formatCode).filter(Boolean);
}

/**
 * Purpose: the clients this browser has opened, newest first.
 */
export async function deviceClients(): Promise<ClientRecord[]> {
   const codes = await deviceCodes();
   const list = await listClients();
   const byHash = new Map(list.map((c) => [c.codeHash, c]));
   return codes
      .map((code) => byHash.get(hashCode(code)))
      .filter((c): c is ClientRecord => Boolean(c));
}

/**
 * Purpose: the cookie settings for sign-in.
 */
function cookieOptions() {
   return {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: COOKIE_MAX_AGE_S,
   };
}

/**
 * Purpose: sign in with an access code (or to this visitor's own demo
 * shop) and remember the code on this browser. False when the code is
 * wrong.
 */
export async function startSession(code: string | 'demo'): Promise<boolean> {
   const jar = await cookies();
   if (code === DEMO_SESSION) {
      // ----- A visitor already in their demo shop goes back to it.
      if (!DEMO_COOKIE.test(jar.get(SESSION_COOKIE)?.value ?? '')) {
         jar.set(SESSION_COOKIE, newDemoSession(), cookieOptions());
      }
      return true;
   }
   const client = await clientForCode(code);
   if (!client) return false;
   const canonical = formatCode(code);
   jar.set(SESSION_COOKIE, canonical, cookieOptions());
   const known = (await deviceCodes()).filter((c) => c !== canonical);
   const kept = [canonical, ...known].slice(0, MAX_DEVICE_CLIENTS);
   jar.set(DEVICE_COOKIE, kept.join('.'), cookieOptions());
   return true;
}

/**
 * Purpose: sign in to a client this browser already remembers.
 */
export async function resumeSession(id: string): Promise<boolean> {
   const list = await listClients();
   const wanted = list.find((c) => c.id === id);
   if (!wanted) return false;
   const code = (await deviceCodes()).find(
      (c) => hashCode(c) === wanted.codeHash,
   );
   return code ? startSession(code) : false;
}

/**
 * Purpose: sign out; with forget, this browser also drops every code
 * it remembers. A demo shop is deleted with its session: its token is
 * gone, so nobody could open it again.
 */
export async function endSession(forget: boolean): Promise<void> {
   const jar = await cookies();
   const client = await activeClient();
   if (client && isDemo(client.id)) await removeDemo(client.id);
   jar.delete(SESSION_COOKIE);
   if (forget) jar.delete(DEVICE_COOKIE);
}
