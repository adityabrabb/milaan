/**
 * Text helpers.
 *
 * Purpose: counted nouns ("1 bill", "3 bills"), shared by the firm's
 * proposal titles and every screen.
 */

/**
 * Purpose: a count with its noun in the right number.
 */
export function plural(count: number, one: string, many = `${one}s`): string {
   return `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;
}
