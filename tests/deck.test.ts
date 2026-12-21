/**
 * Deck figures: every number the pitch deck and the video quote from the
 * demo or the evaluation is worked out again here, so a change to either
 * shows up as a failing test and not on stage.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import report from '../eval/report.json';
import billReport from '../eval/bills-report.json';
import billSet from '../eval/bills/answers.json';
import type { Finding, FindingKind } from '@/domain/recon/types';
import { formatRupees } from '@/domain/gst/format';
import { runMonth } from '@/firm/pipeline';
import { decide } from '@/firm/queue';
import { demoWorkspace } from '@/firm/seed';
import type { RunRecord, Workspace } from '@/firm/types';

// ----- The day the deck's demo figures were taken.
const DECK_DAY = new Date('2026-12-06T06:30:00Z');
const PRICE = 499;
const deck = readFileSync('deck/deck.html', 'utf8');
const video = readFileSync('video/lines.py', 'utf8');

let ws: Workspace;
let run: RunRecord;

beforeAll(async () => {
   ws = demoWorkspace(DECK_DAY);
   run = await runMonth(ws, { now: () => DECK_DAY, intel: null }, 'test');
});

/**
 * Purpose: one column of the "your books" slide, as label and value.
 */
function rows(heading: string): [string, string][] {
   const from = deck.indexOf(`<h3>${heading}`);
   const list = deck.slice(from, deck.indexOf('</ul>', from));
   return [
      ...list.matchAll(/<li[^>]*><span>(.*?)<\/span><span[^>]*>(.*?)<\/span>/g),
   ].map((m) => [m[1] ?? '', (m[2] ?? '').replace(/<[^>]+>/g, '')]);
}

/**
 * Purpose: the demo's finding for one booked bill.
 */
function booked(invoiceNo: string): Finding | undefined {
   const bill = ws.inputs.register.find((b) => b.invoiceNo === invoiceNo);
   return run.findings.find((f) => bill && f.registerId === bill.id);
}

describe('the deck matches the demo', () => {
   it('shows real demo bills with their own credit on the rule slide', () => {
      const books = rows('Your books');
      const filed = new Map(rows('GSTR-2B'));
      expect(books).toHaveLength(4);
      let matched = 0;
      for (const [invoiceNo, amount] of books) {
         const finding = booked(invoiceNo);
         if (!finding) throw new Error(`${invoiceNo} is not in the demo`);
         expect([invoiceNo, amount]).toEqual([
            invoiceNo,
            formatRupees(finding.creditInBooks),
         ]);
         if (finding.kind === 'MISSING_IN_2B') {
            expect(filed.get(invoiceNo)).toBe('not filed');
            continue;
         }
         const portal = ws.inputs.portal.find((b) => b.id === finding.portalId);
         expect(filed.get(portal?.invoiceNo ?? '')).toBe('matched');
         matched += 1;
      }
      expect(matched).toBe(2);
   });

   it('quotes the demo month’s totals', () => {
      const s = run.summary;
      if (!s) throw new Error('no summary');
      const over = formatRupees(s.overClaimIfFromBooks);
      expect(deck.split(over).length - 1).toBe(3);
      expect(deck).toContain(formatRupees(s.creditAtRisk));
      expect(deck).toContain(formatRupees(s.creditClaimable));
      expect(deck).toContain(formatRupees(s.creditDeferred));
      expect(deck).toContain(`${s.bills} bills, generated data`);
      expect(deck).toContain(`held up by ${s.suppliersToChase} suppliers`);
      expect(deck).toContain(
         `= ${Math.floor(s.overClaimIfFromBooks / PRICE)} months`,
      );
      const waiting = ws.proposals.filter((p) => p.status === 'pending');
      expect(deck).toContain(
         `<b class="num">${waiting.length}</b><p>decisions left`,
      );
   });

   it('keeps the over-claim figure as the owner approves fixes', async () => {
      const day = demoWorkspace(DECK_DAY);
      const deps = { now: () => DECK_DAY, intel: null };
      const opening = (await runMonth(day, deps, 'test')).summary;
      for (const kind of ['FIX_BOOKS', 'BOOK_FROM_2B']) {
         const next = day.proposals.find(
            (p) => p.status === 'pending' && p.kind === kind,
         );
         if (!next) throw new Error(`no ${kind} to approve`);
         const owner = { kind: 'human' as const, name: 'owner' };
         decide(day, next.id, 'approve', owner, null, DECK_DAY);
         const after = (await runMonth(day, deps, 'test')).summary;
         expect(after?.creditInBooks).not.toBe(opening?.creditInBooks);
         expect(after?.overClaimIfFromBooks).toBe(
            opening?.overClaimIfFromBooks,
         );
      }
   });

   it('draws one strip cell for each bill, coloured by its finding', () => {
      const counts = run.summary?.counts;
      if (!counts) throw new Error('no summary');
      const sum = (...kinds: FindingKind[]) =>
         kinds.reduce((n, k) => n + (counts[k] ?? 0), 0);
      const clear = sum('MATCHED', 'MATCHED_FUZZY', 'REVERSE_CHARGE');
      const books = sum(
         'GSTIN_TYPO',
         'TAX_HEAD_MISMATCH',
         'MISSING_IN_BOOKS',
         'DUPLICATE_IN_BOOKS',
      );
      const late = sum('NEXT_PERIOD');
      const none = run.findings.length - clear - books - late;
      expect(deck).toContain(`const N = ${run.findings.length};`);
      expect(deck).toContain(
         `sorted:   { b: ${clear}, k: ${books}, r: ${none}, l: ${late} }`,
      );
   });

   it('quotes the evaluation as it was measured', () => {
      const bills = report.modes.reduce((n, m) => n + m.score.bills, 0);
      const said = bills.toLocaleString('en-IN');
      expect(deck).toContain(`Measured on ${said} bills`);
      expect(video).toContain(`${said} bills`);
      for (const mode of report.modes) {
         const pct = `${(mode.score.accuracy * 100).toFixed(1)}%`;
         expect(deck).toContain(pct);
      }
      const messy = report.modes.find((m) => m.mode === 'hard');
      const pct = `${((messy?.score.accuracy ?? 0) * 100).toFixed(1)}%`;
      expect(video).toContain(pct);
      expect(deck).toContain(`${billSet.cases.length}-bill test set`);
      const off = (messy?.score.creditAtRiskError ?? 0) * 100;
      expect(deck).toContain(`over-stated by ${off.toFixed(1)}%`);
      // ----- The table of kinds, row by row, in the order it is shown.
      const table = deck.slice(deck.indexOf('<table class="kinds">'));
      const shown = [
         ...table.matchAll(
            /<td>([\d,]+)<\/td><td>([\d.]+)%<\/td><td>([\d.]+)%<\/td>/g,
         ),
      ].map((m) => m.slice(1).map((v) => Number(v.replace(',', ''))));
      const round = (n: number) => Number((n * 100).toFixed(1));
      const measured = (messy?.score.perKind ?? []).map((k) => [
         k.support,
         round(k.precision),
         round(k.recall),
      ]);
      expect(shown).toHaveLength(8);
      for (const row of shown) expect(measured).toContainEqual(row);
   });

   it('quotes the Gemini score as it was measured', () => {
      const { outcomes: o, bills } = billReport.measured;
      const traps = billReport.measured.scores.filter((s) => s.trap).length;
      const good = `${o.right} of ${bills - traps}`;
      expect(o.caught).toBe(traps);
      expect(deck).toContain(`${good} booked right, ${o.refused} refused`);
      expect(deck).toContain(`${o.wrong} booked wrong`);
      expect(deck).toContain(`all ${traps} bad bills caught`);
      expect(readFileSync('README.md', 'utf8')).toContain(
         `| Booked right | ${good} |`,
      );
      expect(o.wrong).toBe(0); // the video says "none wrong"
      expect(video).toContain(`${bills} test bills`);
   });

   it('says the same lakhs in the video', () => {
      const lakh = (n: number) => `₹${(n / 100_000).toFixed(1)} lakh`;
      expect(video).toContain(lakh(run.summary?.creditClaimable ?? 0));
      expect(video).toContain(lakh(run.summary?.creditAtRisk ?? 0));
   });
});
