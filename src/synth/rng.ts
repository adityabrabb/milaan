/**
 * Seeded random numbers.
 *
 * Purpose: a small deterministic generator (mulberry32) so synthetic
 * months and evaluation results are reproducible from a seed.
 */

const UINT32_RANGE = 4_294_967_296;

export class Rng {
   private state: number;

   constructor(seed: number) {
      this.state = seed >>> 0;
   }

   /**
    * Purpose: next float in [0, 1). Advances the generator.
    */
   next(): number {
      this.state = (this.state + 0x6d2b79f5) >>> 0;
      let t = this.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE;
   }

   /**
    * Purpose: integer in [min, max], both inclusive. Advances.
    */
   int(min: number, max: number): number {
      return min + Math.floor(this.next() * (max - min + 1));
   }

   /**
    * Purpose: float in [min, max). Advances.
    */
   float(min: number, max: number): number {
      return min + this.next() * (max - min);
   }

   /**
    * Purpose: true with probability p. Advances.
    */
   chance(p: number): boolean {
      return this.next() < p;
   }

   /**
    * Purpose: one element of a non-empty list. Advances.
    */
   pick<T>(items: readonly T[]): T {
      const item = items[this.int(0, items.length - 1)];
      if (item === undefined) throw new Error('pick() on an empty list');
      return item;
   }

   /**
    * Purpose: a shuffled copy of a list (Fisher-Yates). Advances.
    */
   shuffle<T>(items: readonly T[]): T[] {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
         const j = this.int(0, i);
         [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
      }
      return copy;
   }
}
