/**
 * Workspace store.
 *
 * Purpose: keep each client's workspace as its own JSON file, so one
 * client's month never touches another's. Writes are atomic (write a
 * temp file, then rename over the old one) and updates to one client
 * are serialised in-process, so two requests never interleave a
 * read-modify-write. A demo shop is created on its first read, and
 * every visitor gets their own, so what one visitor uploads is never
 * shown to another.
 */
import { createHash } from 'node:crypto';
import {
   mkdir,
   readdir,
   readFile,
   rename,
   rm,
   stat,
   writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { demoWorkspace } from '@/firm/seed';
import type { Workspace } from '@/firm/types';

// ----- MILAAN_DATA_DIR overrides; serverless hosts only allow /tmp.
export const DATA_DIR =
   process.env.MILAAN_DATA_DIR ??
   (process.env.VERCEL ? '/tmp/milaan' : path.resolve('.data'));
const CLIENT_DIR = path.join(DATA_DIR, 'clients');

// ----- The demo shop scripts use (the MCP server, on one's own machine).
// ----- No web visitor is ever given this one: see demoClientId.
export const DEMO_CLIENT = 'demo';
const DEMO_PREFIX = 'demo-';
const DEMO_ID_LENGTH = 32;
// ----- A visitor's demo shop is deleted once unopened for this long.
export const DEMO_KEEP_MS = 24 * 60 * 60 * 1000;

// ----- Client ids are made here (hex); anything else is refused, so an
// ----- id can never walk out of the data folder.
const CLIENT_ID = /^(demo|demo-[a-f0-9]{32}|[a-f0-9]{16})$/;

const queues = new Map<string, Promise<unknown>>();

/**
 * Purpose: the demo shop of one visitor, from the secret token in their
 * cookie. The id is a hash, so an id seen in a log opens nothing.
 */
export function demoClientId(token: string): string {
   const hash = createHash('sha256').update(token).digest('hex');
   return `${DEMO_PREFIX}${hash.slice(0, DEMO_ID_LENGTH)}`;
}

/**
 * Purpose: whether a client id is a demo shop, not a registered client.
 */
export function isDemo(client: string): boolean {
   return client === DEMO_CLIENT || client.startsWith(DEMO_PREFIX);
}

/**
 * Purpose: the file one client's workspace lives in.
 */
function fileFor(client: string): string {
   if (!CLIENT_ID.test(client)) throw new Error('Unknown client.');
   return path.join(CLIENT_DIR, `${client}.json`);
}

/**
 * Purpose: read a client's workspace; a demo shop is created if it
 * does not exist yet, any other missing client is an error.
 */
export async function loadWorkspace(
   client: string = DEMO_CLIENT,
): Promise<Workspace> {
   try {
      return JSON.parse(await readFile(fileFor(client), 'utf8')) as Workspace;
   } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      if (!missing || !isDemo(client)) throw error;
      const fresh = demoWorkspace(new Date());
      await saveWorkspace(client, fresh);
      return fresh;
   }
}

// ----- Windows refuses to rename over a file someone is reading.
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const REPLACE_TRIES = 6;
const REPLACE_WAIT_MS = 25;

/**
 * Purpose: put new text in a file in one step, so a reader sees the old
 * file or the new one, never half. Waits out a reader on Windows.
 */
export async function replaceFile(file: string, text: string): Promise<void> {
   const temp = `${file}.${process.pid}.tmp`;
   await writeFile(temp, text, 'utf8');
   for (let tries = 1; ; tries += 1) {
      try {
         await rename(temp, file);
         return;
      } catch (error) {
         const code = (error as NodeJS.ErrnoException).code ?? '';
         if (!BUSY.has(code) || tries === REPLACE_TRIES) throw error;
         await new Promise((done) => setTimeout(done, REPLACE_WAIT_MS * tries));
      }
   }
}

/**
 * Purpose: write a client's workspace atomically.
 */
export async function saveWorkspace(
   client: string,
   ws: Workspace,
): Promise<void> {
   const file = fileFor(client);
   await mkdir(CLIENT_DIR, { recursive: true });
   await replaceFile(file, JSON.stringify(ws));
}

/**
 * Purpose: load, change and save one client's workspace as one
 * serialised unit; nothing is saved if the change throws.
 */
export function updateWorkspace<T>(
   change: (ws: Workspace) => T | Promise<T>,
   client: string = DEMO_CLIENT,
): Promise<T> {
   const before = queues.get(client) ?? Promise.resolve();
   const next = before.then(async () => {
      const ws = await loadWorkspace(client);
      const result = await change(ws);
      await saveWorkspace(client, ws);
      return result;
   });
   queues.set(
      client,
      next.catch(() => undefined),
   );
   return next;
}

/**
 * Purpose: replace a visitor's demo shop with a fresh one (the Reset
 * button). Nothing of the old one is kept.
 */
export async function resetDemoWorkspace(client: string): Promise<void> {
   if (!isDemo(client)) throw new Error('Only a demo shop can be reset.');
   await removeDemo(client);
   await loadWorkspace(client);
}

/**
 * Purpose: delete a demo shop, after any write to it in progress. With
 * a cut-off, one opened since then is kept.
 */
export function removeDemo(
   client: string,
   unopenedSince = Infinity,
): Promise<boolean> {
   if (!isDemo(client)) throw new Error('Only a demo shop can be deleted.');
   const before = queues.get(client) ?? Promise.resolve();
   const next = before.then(async () => {
      const file = fileFor(client);
      const seen = await stat(file).catch(() => null);
      if (!seen || seen.mtimeMs > unopenedSince) return false;
      await rm(file, { force: true });
      return true;
   });
   const settled = next
      .catch(() => undefined)
      .then(() => {
         if (queues.get(client) === settled) queues.delete(client);
      });
   queues.set(client, settled);
   return next;
}

/**
 * Purpose: delete visitors' demo shops nobody has opened for a day, so
 * files uploaded to one do not stay on the server. Every page view
 * writes the shop's file, so its age is the time since the last visit.
 */
export async function pruneDemos(now: Date): Promise<number> {
   const files = await readdir(CLIENT_DIR).catch(() => []);
   const ids = files
      .map((f) => path.basename(f, '.json'))
      .filter((id) => id.startsWith(DEMO_PREFIX) && CLIENT_ID.test(id));
   const cutOff = now.getTime() - DEMO_KEEP_MS;
   const removed = await Promise.all(ids.map((id) => removeDemo(id, cutOff)));
   return removed.filter(Boolean).length;
}
