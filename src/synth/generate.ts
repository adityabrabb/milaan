/**
 * Synthetic month generator.
 *
 * Purpose: build a realistic month of GST data for one business: its
 * purchase register, this month's GSTR-2B and next month's, with every
 * error type planted at a known rate and the right answer recorded for
 * each bill. Deterministic for a given seed.
 */
import { creditOf, roundRupees } from '@/domain/gst/money';
import { nextPeriod, parsePeriod } from '@/domain/gst/period';
import type { Bill, Business } from '@/domain/gst/types';
import type { FindingKind } from '@/domain/recon/types';
import {
   draftBill,
   reformatGstin,
   reformatInvoiceNo,
   toBill,
   valueOf,
   type BillDraft,
} from '@/synth/bills';
import { BUSINESS_STATE } from '@/synth/catalog';
import {
   driftRounding,
   mistypeGstin,
   shiftDate,
   shiftValue,
   slipInvoiceDigit,
   swapTaxHead,
} from '@/synth/mutations';
import { Rng } from '@/synth/rng';
import { makeGstin, makeSuppliers } from '@/synth/suppliers';

export type NoiseMode = 'clean' | 'hard';

export interface GenerateOptions {
   seed: number;
   period: string; // MMYYYY
   bills: number; // register bills before duplicates
   suppliers: number;
   mode: NoiseMode;
}

export interface TruthLabel {
   kind: FindingKind;
   creditAtRisk: number;
}

export interface SyntheticMonth {
   business: Business;
   period: string;
   register: Bill[];
   portal: Bill[];
   nextPortal: Bill[];
   truth: Record<string, TruthLabel>; // by register or portal bill id
}

// ----- Share of register bills that carry each planted outcome. The
// last two are extra rows (duplicates, unbooked 2B bills) on top.
export const PLANTED_RATES: Record<FindingKind, number> = {
   MATCHED: 0.62,
   MATCHED_FUZZY: 0.06,
   GSTIN_TYPO: 0.04,
   TAX_HEAD_MISMATCH: 0.03,
   VALUE_MISMATCH: 0.06,
   NEXT_PERIOD: 0.04,
   MISSING_IN_2B: 0.08,
   ITC_BLOCKED: 0.03,
   DUPLICATE_IN_BOOKS: 0.03,
   MISSING_IN_BOOKS: 0.04,
   // ----- Rules checked by their own tests and the demo month, not
   // ----- drawn here, so the scored months stay comparable.
   TIME_BARRED: 0,
   REVERSE_CHARGE: 0,
};

// ----- Harmless noise per mode: re-typed invoice numbers and GSTINs,
// one-day date slips, paise rounding drift.
const NOISE = {
   clean: { invoice: 0.15, gstin: 0.05, date: 0, rounding: 0 },
   hard: { invoice: 0.5, gstin: 0.3, date: 0.2, rounding: 0.3 },
} as const;

// ----- Unrelated next-month bills, as a share of the register.
const NEXT_MONTH_NOISE_SHARE = 0.2;

const PER_BILL_KINDS = (
   Object.keys(PLANTED_RATES) as FindingKind[]
).filter((k) => k !== 'DUPLICATE_IN_BOOKS' && k !== 'MISSING_IN_BOOKS');

/**
 * Purpose: generate one month with ground truth.
 */
export function generateMonth(options: GenerateOptions): SyntheticMonth {
   const rng = new Rng(options.seed);
   const parsed = parsePeriod(options.period);
   if (!parsed) throw new Error(`Invalid period: ${options.period}`);
   const fyStart = parsed.month >= 4 ? parsed.year : parsed.year - 1;
   const fyTag = `${fyStart % 100}-${(fyStart + 1) % 100}`;
   const when = { ...parsed, fyTag };
   const next = nextPeriod(options.period);
   const nextParsed = parsePeriod(next) as { month: number; year: number };

   const business: Business = {
      gstin: makeGstin(rng, BUSINESS_STATE),
      legalName: 'Demo Kirana Mart',
      stateCode: BUSINESS_STATE,
   };
   const suppliers = makeSuppliers(rng, options.suppliers);
   const ids = new IdMaker();
   const month = new MonthBuilder(options.period, next, ids);

   for (let i = 0; i < options.bills; i += 1) {
      const draft = draftBill(rng, rng.pick(suppliers), BUSINESS_STATE, when);
      month.plant(rng, draft, drawKind(rng));
   }
   const dupShare = PLANTED_RATES.DUPLICATE_IN_BOOKS;
   month.addDuplicates(rng, Math.round(options.bills * dupShare));
   const unbooked = Math.round(options.bills * PLANTED_RATES.MISSING_IN_BOOKS);
   for (let i = 0; i < unbooked; i += 1) {
      month.addUnbooked(
         draftBill(rng, rng.pick(suppliers), BUSINESS_STATE, when),
      );
   }
   const nextWhen = { ...nextParsed, fyTag };
   const nextNoise = Math.round(options.bills * NEXT_MONTH_NOISE_SHARE);
   for (let i = 0; i < nextNoise; i += 1) {
      month.addNextMonthOnly(
         draftBill(rng, rng.pick(suppliers), BUSINESS_STATE, nextWhen),
      );
   }
   month.applyNoise(rng, NOISE[options.mode]);

   return {
      business,
      period: options.period,
      register: [...rng.shuffle(month.register), ...month.duplicates],
      portal: rng.shuffle(month.portal),
      nextPortal: rng.shuffle(month.nextPortal),
      truth: month.truth,
   };
}

/**
 * Purpose: draw a per-bill outcome by the planted rates.
 */
function drawKind(rng: Rng): FindingKind {
   const total = PER_BILL_KINDS.reduce((s, k) => s + PLANTED_RATES[k], 0);
   let roll = rng.float(0, total);
   for (const kind of PER_BILL_KINDS) {
      roll -= PLANTED_RATES[kind];
      if (roll < 0) return kind;
   }
   return 'MATCHED';
}

// ----- Sequential, readable bill ids per source.
class IdMaker {
   private counts = { R: 0, P: 0, N: 0 };

   make(prefix: 'R' | 'P' | 'N'): string {
      this.counts[prefix] += 1;
      return `${prefix}-${String(this.counts[prefix]).padStart(4, '0')}`;
   }
}

// ----- Accumulates the three bill lists and the truth while planting.
class MonthBuilder {
   register: Bill[] = [];
   duplicates: Bill[] = [];
   portal: Bill[] = [];
   nextPortal: Bill[] = [];
   truth: Record<string, TruthLabel> = {};

   constructor(
      private readonly period: string,
      private readonly next: string,
      private readonly ids: IdMaker,
   ) {}

   /**
    * Purpose: add one real bill with one planted outcome.
    */
   plant(rng: Rng, draft: BillDraft, kind: FindingKind): void {
      const booked = toBill(draft, this.ids.make('R'), 'register', this.period);
      const filed = toBill(draft, this.ids.make('P'), 'gstr2b', this.period);
      let atRisk = 0;
      switch (kind) {
         case 'MATCHED_FUZZY':
            booked.invoiceNo = slipInvoiceDigit(rng, booked.invoiceNo);
            break;
         case 'GSTIN_TYPO':
            booked.gstin = mistypeGstin(rng, booked.gstin);
            break;
         case 'TAX_HEAD_MISMATCH':
            booked.tax = swapTaxHead(booked.tax);
            break;
         case 'VALUE_MISMATCH':
            booked.tax = shiftValue(rng, booked.tax);
            booked.value = valueOf(booked.tax);
            atRisk = Math.max(0, creditOf(booked.tax) - creditOf(filed.tax));
            break;
         case 'ITC_BLOCKED':
            filed.itcAvailable = false;
            atRisk = creditOf(booked.tax);
            break;
         case 'MISSING_IN_2B':
            atRisk = creditOf(booked.tax);
            break;
         default:
            break;
      }
      this.register.push(booked);
      if (kind === 'NEXT_PERIOD') {
         this.nextPortal.push({
            ...filed,
            id: this.ids.make('N'),
            source: 'gstr2b-next',
            period: this.next,
         });
      } else if (kind !== 'MISSING_IN_2B') {
         this.portal.push(filed);
      }
      this.truth[booked.id] = { kind, creditAtRisk: roundRupees(atRisk) };
   }

   /**
    * Purpose: book some cleanly matched bills a second time.
    */
   addDuplicates(rng: Rng, count: number): void {
      const clean = this.register.filter(
         (b) => this.truth[b.id]?.kind === 'MATCHED',
      );
      for (const original of rng.shuffle(clean).slice(0, count)) {
         const copy: Bill = {
            ...original,
            id: this.ids.make('R'),
            invoiceNo: reformatInvoiceNo(rng, original.invoiceNo),
         };
         this.duplicates.push(copy);
         this.truth[copy.id] = {
            kind: 'DUPLICATE_IN_BOOKS',
            creditAtRisk: creditOf(copy.tax),
         };
      }
   }

   /**
    * Purpose: a 2B bill the business never booked.
    */
   addUnbooked(draft: BillDraft): void {
      const filed = toBill(draft, this.ids.make('P'), 'gstr2b', this.period);
      this.portal.push(filed);
      this.truth[filed.id] = { kind: 'MISSING_IN_BOOKS', creditAtRisk: 0 };
   }

   /**
    * Purpose: a next-month bill with no counterpart this month.
    */
   addNextMonthOnly(draft: BillDraft): void {
      this.nextPortal.push(
         toBill(draft, this.ids.make('N'), 'gstr2b-next', this.next),
      );
   }

   /**
    * Purpose: harmless re-typing and drift on register rows; the truth
    * does not change.
    */
   applyNoise(
      rng: Rng,
      noise: { invoice: number; gstin: number; date: number; rounding: number },
   ): void {
      for (const bill of this.register) {
         if (rng.chance(noise.invoice)) {
            bill.invoiceNo = reformatInvoiceNo(rng, bill.invoiceNo);
         }
         if (rng.chance(noise.gstin)) {
            bill.gstin = reformatGstin(rng, bill.gstin);
         }
         if (rng.chance(noise.date)) bill.date = shiftDate(rng, bill.date);
         if (rng.chance(noise.rounding)) {
            bill.tax = driftRounding(rng, bill.tax);
            bill.value = valueOf(bill.tax);
         }
      }
   }
}
