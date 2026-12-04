/**
 * Workspace store.
 *
 * Purpose: keep the workspace as one JSON file. Writes are atomic
 * (write a temp file, then rename over the old one) and updates are
 * serialised in-process, so two requests never interleave a
 * read-modify-write. The first read creates the demo workspace.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { demoWorkspace } from '@/firm/seed';
import type { Workspace } from '@/firm/types';

// ----- MILAAN_DATA_DIR overrides; serverless hosts only allow /tmp.
const DATA_DIR =
   process.env.MILAAN_DATA_DIR ??
   (process.env.VERCEL ? '/tmp/milaan' : path.resolve('.data'));
const FILE = path.join(DATA_DIR, 'workspace.json');

let queue: Promise<unknown> = Promise.resolve();

/**
 * Purpose: read the workspace, creating the demo one if none exists.
 */
export async function loadWorkspace(): Promise<Workspace> {
   try {
      return JSON.parse(await readFile(FILE, 'utf8')) as Workspace;
   } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const fresh = demoWorkspace(new Date());
      await saveWorkspace(fresh);
      return fresh;
   }
}

/**
 * Purpose: write the workspace atomically.
 */
async function saveWorkspace(ws: Workspace): Promise<void> {
   await mkdir(DATA_DIR, { recursive: true });
   const temp = `${FILE}.${process.pid}.tmp`;
   await writeFile(temp, JSON.stringify(ws), 'utf8');
   await rename(temp, FILE);
}

/**
 * Purpose: load, change and save the workspace as one serialised unit;
 * nothing is saved if the change throws.
 */
export function updateWorkspace<T>(
   change: (ws: Workspace) => T | Promise<T>,
): Promise<T> {
   const next = queue.then(async () => {
      const ws = await loadWorkspace();
      const result = await change(ws);
      await saveWorkspace(ws);
      return result;
   });
   queue = next.catch(() => undefined);
   return next;
}

/**
 * Purpose: replace the workspace with a fresh demo (the Reset button).
 */
export function resetWorkspace(): Promise<Workspace> {
   return updateWorkspace((ws) => Object.assign(ws, demoWorkspace(new Date())));
}
