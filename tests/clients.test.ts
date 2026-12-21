/**
 * Client registry tests: registering a business, its access code, and
 * the checks that keep one client's books apart from another's.
 */
import { mkdtempSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const NOW = new Date('2026-12-04T06:30:00Z');
const SHOP = '29AAACS1234K1ZD';
const OTHER = '07AAAFR5678L1ZO';

let clients: typeof import('@/server/clients');
let store: typeof import('@/server/store');
let daily: typeof import('@/server/daily');
let dataDir = '';

beforeAll(async () => {
   dataDir = mkdtempSync(path.join(tmpdir(), 'milaan-clients-'));
   process.env.MILAAN_DATA_DIR = dataDir;
   clients = await import('@/server/clients');
   store = await import('@/server/store');
   daily = await import('@/server/daily');
});

describe('clients', () => {
   it('reads an access code however it is typed', () => {
      expect(clients.formatCode('abcd efgh jkmn')).toBe('ABCD-EFGH-JKMN');
      expect(clients.formatCode('ABCD-EFGH-JKM')).toBe('');
   });

   it('registers a business with its own books and a code', async () => {
      const { id, code } = await clients.registerClient(
         { legalName: 'Sharma Hardware', gstin: SHOP, sample: false },
         NOW,
      );
      expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
      const ws = await store.loadWorkspace(id);
      expect(ws.business.gstin).toBe(SHOP);
      expect(ws.inputs.register).toHaveLength(0);
      const saved = (await clients.listClients())[0];
      expect(saved?.codeHash).not.toContain(code.replace(/-/g, ''));
   });

   it('refuses a GSTIN that is already a client', async () => {
      await expect(
         clients.registerClient(
            { legalName: 'Copy', gstin: SHOP.toLowerCase(), sample: false },
            NOW,
         ),
      ).rejects.toThrow('already a client');
   });

   it('refuses a GSTIN whose check digit is wrong', async () => {
      await expect(
         clients.registerClient(
            { legalName: 'Typo', gstin: '29AAACS1234K1ZZ', sample: false },
            NOW,
         ),
      ).rejects.toThrow('does not check out');
   });

   it('keeps every client in its own file', async () => {
      const { id } = await clients.registerClient(
         { legalName: 'Royal Traders', gstin: OTHER, sample: true },
         NOW,
      );
      const ws = await store.loadWorkspace(id);
      expect(ws.business.legalName).toBe('Royal Traders');
      expect(ws.inputs.register.length).toBeGreaterThan(0);
      const files = readdirSync(path.join(dataDir, 'clients'));
      expect(files).toHaveLength(2);
      await expect(store.loadWorkspace('../clients')).rejects.toThrow(
         'Unknown client',
      );
   });

   it('gives every demo visitor a shop of their own', async () => {
      const open = async () => {
         const client = await clients.clientForSession(
            clients.newDemoSession(),
         );
         if (!client) throw new Error('no demo shop');
         return client.id;
      };
      const [a, b] = [await open(), await open()];
      expect(a).not.toBe(b);
      await store.updateWorkspace((ws) => {
         ws.business.legalName = 'Visitor A Private Ltd';
         ws.inputs.register = ws.inputs.register.slice(0, 1);
         ws.audit = [];
      }, a);
      const other = await store.loadWorkspace(b);
      expect(other.business.legalName).toBe('Demo Kirana Mart');
      expect(other.inputs.register.length).toBeGreaterThan(1);
      // ----- The shop scripts use is untouched too.
      const shared = await store.loadWorkspace();
      expect(JSON.stringify(shared)).not.toContain('Visitor A');

      await store.resetDemoWorkspace(a);
      expect(JSON.stringify(await store.loadWorkspace(a))).not.toContain(
         'Visitor A',
      );
   });

   it('opens nothing for the old shared demo cookie or a made-up one', async () => {
      for (const cookie of ['demo', 'demo.', 'demo.1234', 'demo.../clients']) {
         expect(await clients.clientForSession(cookie)).toBeNull();
      }
      await expect(store.loadWorkspace('demo-../clients')).rejects.toThrow(
         'Unknown client',
      );
   });

   it('deletes demo shops unopened for a day, and only those', async () => {
      const id = store.demoClientId('a visitor who left');
      await store.loadWorkspace(id);
      expect(await store.pruneDemos(new Date())).toBe(0);
      const later = new Date(Date.now() + store.DEMO_KEEP_MS + 60_000);
      expect(await store.pruneDemos(later)).toBeGreaterThan(0);
      const files = readdirSync(path.join(dataDir, 'clients'));
      expect(files.some((f) => f.startsWith('demo-'))).toBe(false);
      // ----- Registered clients and the scripts' demo stay.
      expect(files).toContain('demo.json');
      expect(files).toHaveLength(3);
      expect(() => store.removeDemo('0123456789abcdef')).toThrow('demo shop');
   });

   it('replaces a file while others are reading it', async () => {
      const file = path.join(dataDir, 'busy.json');
      await store.replaceFile(file, '0');
      const reads = Array.from({ length: 40 }, () => readFile(file, 'utf8'));
      await store.replaceFile(file, '1');
      await Promise.all(reads);
      expect(await readFile(file, 'utf8')).toBe('1');
   });

   it('runs every client once a day on its own', async () => {
      const first = await daily.runEveryClient(true);
      expect(first.map((r) => r.status)).toEqual(['ok', 'failed', 'ok']);
      expect(first[1]?.note).toContain('No purchase register');
      const again = await daily.runEveryClient(true);
      expect(again.every((r) => r.status === 'skipped')).toBe(true);
   });
});
