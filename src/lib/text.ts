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

/**
 * Purpose: the days to a due date in words; a date gone by is said to
 * be late, never "-1 days left".
 */
export function dueInWords(daysLeft: number): string {
   if (daysLeft === 0) return 'due today';
   return daysLeft < 0
      ? `${plural(-daysLeft, 'day')} late`
      : `${plural(daysLeft, 'day')} left`;
}

/**
 * Purpose: the same in Hindi.
 */
export function dueInHindi(daysLeft: number): string {
   if (daysLeft === 0) return 'आज आख़िरी दिन';
   return daysLeft < 0 ? `${-daysLeft} दिन की देरी` : `${daysLeft} दिन बाकी`;
}
