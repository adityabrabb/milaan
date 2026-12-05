/**
 * Generator and evaluation tests: determinism, valid data, planted
 * rates, and scoring arithmetic.
 */
import { describe, expect, it } from 'vitest';
import { isValidGstin } from '@/domain/gst/gstin';
import { reconcile } from '@/domain/recon/reconcile';
import { FINDING_KINDS, type FindingKind } from '@/domain/recon/types';
import { scoreFindings } from '@/eval/score';
import { PLANTED_RATES, generateMonth } from '@/synth/generate';
import { Rng } from '@/synth/rng';

const OPTIONS = {
   seed: 7,
   period: '102026',
   bills: 300,
   suppliers: 30,
   mode: 'clean' as const,
};

describe('Rng', () => {
   it('is reproducible per seed', () => {
      const a = new Rng(42);
      const b = new Rng(42);
      expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
      expect(new Rng(1).next()).not.toBe(new Rng(2).next());
   });

   it('keeps int() inside its bounds', () => {
      const rng = new Rng(3);
      for (let i = 0; i < 500; i += 1) {
         const v = rng.int(2, 5);
         expect(v).toBeGreaterThanOrEqual(2);
         expect(v).toBeLessThanOrEqual(5);
      }
   });

   it('shuffles without losing items', () => {
      expect(new Rng(9).shuffle([1, 2, 3, 4]).sort()).toEqual([1, 2, 3, 4]);
   });
});

describe('generateMonth', () => {
   it('is deterministic for a seed', () => {
      expect(generateMonth(OPTIONS)).toEqual(generateMonth(OPTIONS));
   });

   it('gives the business and every 2B supplier a valid GSTIN', () => {
      const month = generateMonth(OPTIONS);
      expect(isValidGstin(month.business.gstin)).toBe(true);
      for (const b of month.portal) expect(isValidGstin(b.gstin)).toBe(true);
   });

   it('plants every finding kind and labels every register bill', () => {
      const month = generateMonth(OPTIONS);
      const kinds = new Set(Object.values(month.truth).map((t) => t.kind));
      const drawn = FINDING_KINDS.filter((k) => PLANTED_RATES[k] > 0);
      for (const kind of drawn) expect(kinds.has(kind)).toBe(true);
      for (const b of month.register) expect(month.truth[b.id]).toBeDefined();
   });
});

describe('scoreFindings', () => {
   it('scores a perfect prediction as 1', () => {
      const month = generateMonth(OPTIONS);
      const score = scoreFindings(reconcile(month), month.truth);
      expect(score.accuracy).toBe(1);
      expect(score.creditAtRiskError).toBe(0);
   });

   it('drops accuracy when a finding is wrong', () => {
      const month = generateMonth(OPTIONS);
      const flip = (kind: FindingKind): FindingKind =>
         kind === 'MATCHED' ? 'MISSING_IN_2B' : 'MATCHED';
      const findings = reconcile(month).map((f, i) =>
         i === 0 ? { ...f, kind: flip(f.kind) } : f,
      );
      expect(scoreFindings(findings, month.truth).accuracy).toBeLessThan(1);
   });

   it('stays high in hard mode', () => {
      const month = generateMonth({ ...OPTIONS, mode: 'hard' });
      const score = scoreFindings(reconcile(month), month.truth);
      expect(score.accuracy).toBeGreaterThan(0.97);
   });
});
