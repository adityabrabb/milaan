/**
 * Pipeline steps.
 *
 * Purpose: run one named step with a time budget, retries with
 * exponential backoff, and an optional fallback, and record what
 * happened. A step never throws to the pipeline: a failure becomes a
 * logged "failed" (or "fallback") entry and the pipeline decides.
 */
import type { StepLog } from '@/firm/types';

export interface StepOptions<T> {
   retries?: number; // extra attempts after the first
   baseDelayMs?: number;
   fallback?: () => T | Promise<T>; // used when every attempt fails
   sleep?: (ms: number) => Promise<void>;
}

export interface StepResult<T> {
   value: T | null;
   log: StepLog;
}

const DEFAULT_BASE_DELAY_MS = 250;

/**
 * Purpose: wait for a number of milliseconds.
 */
export function wait(ms: number): Promise<void> {
   return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Purpose: run work with retries; log status, attempts and time.
 */
export async function runStep<T>(
   name: string,
   work: () => T | Promise<T>,
   options: StepOptions<T> = {},
): Promise<StepResult<T>> {
   const retries = options.retries ?? 0;
   const base = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
   const sleep = options.sleep ?? wait;
   const started = performance.now();
   let lastError = '';
   for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
      try {
         const value = await work();
         return done(name, 'ok', attempt, started, value, noteOf(value));
      } catch (error) {
         lastError = error instanceof Error ? error.message : String(error);
         if (attempt <= retries) await sleep(base * 2 ** (attempt - 1));
      }
   }
   if (options.fallback) {
      const value = await options.fallback();
      return done(
         name,
         'fallback',
         retries + 1,
         started,
         value,
         `Used fallback: ${lastError}`,
      );
   }
   return done<T>(name, 'failed', retries + 1, started, null, lastError);
}

/**
 * Purpose: a short note for common result shapes (list length).
 */
function noteOf(value: unknown): string {
   return Array.isArray(value) ? `${value.length} item(s)` : '';
}

/**
 * Purpose: package a step result with its log entry.
 */
function done<T>(
   name: string,
   status: StepLog['status'],
   attempts: number,
   started: number,
   value: T | null,
   note: string,
): StepResult<T> {
   const ms = Math.round(performance.now() - started);
   return { value, log: { name, status, attempts, ms, note } };
}
