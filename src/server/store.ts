/**
 * Workspace store.
 *
 * Purpose: keep each client's workspace as its own JSON file, so one
 * client's month never touches another's. Writes are atomic (write a
 * temp file, then rename over the old one) and updates to one client
 * are serialised in-process, so two requests never interleave a
 * read-modify-write. The demo client is created on its first read.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { demoWorkspace } from '@/firm/seed';
import type { Workspace } from '@/firm/types';

// ----- MILAAN_DATA_DIR overrides; serverless hosts only allow /tmp.
export const DATA_DIR =
   process.env.MILAAN_DATA_DIR ??
   (process.env.VERCEL ? '/tmp/milaan' : path.resolve('.data'));
const CLIENT_DIR = path.join(DATA_DIR, 'clients');

// ----- The made-up shop anyone can open without registering.
export const DEMO_CLIENT = 'demo';

// ----- Client ids are made here (hex); anything else is refused, so an
// ----- id can never walk out of the data folder.
const CLIENT_ID = /^(demo|[a-f0-9]{16})$/;

const queues = new Map<string, Promise<unknown>>();

/**
 * Purpose: the file one client's workspace lives in.
 */
function fileFor(client: string): string {
   if (!CLIENT_ID.test(client)) throw new Error('Unknown client.');
   return path.join(CLIENT_DIR, `${client}.json`);
}

/**
 * Purpose: read a client's workspace; the demo client is created if
 * it does not exist yet, any other missing client is an error.
 */
export async function loadWorkspace(
   client: string = DEMO_CLIENT,
): Promise<Workspace> {
   try {
      return JSON.parse(await readFile(fileFor(client), 'utf8')) as Workspace;
   } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      if (!missing || client !== DEMO_CLIENT) throw error;
      const fresh = demoWorkspace(new Date());
      await saveWorkspace(client, fresh);
      return fresh;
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
   const temp = `${file}.${process.pid}.tmp`;
   await writeFile(temp, JSON.stringify(ws), 'utf8');
   await rename(temp, file);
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
 * Purpose: replace the demo client with a fresh demo (the Reset button).
 */
export function resetDemoWorkspace(): Promise<Workspace> {
   return updateWorkspace((ws) => Object.assign(ws, demoWorkspace(new Date())));
}
