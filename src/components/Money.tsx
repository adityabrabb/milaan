/**
 * Money and small text parts.
 *
 * Purpose: rupee figures in tabular digits (a grey dash for "none",
 * a printed grey zero for a real zero), and the status pill.
 */
import { formatRupees } from '@/domain/gst/format';
import type { Tone } from '@/lib/labels';

/**
 * Purpose: a rupee amount; null prints a dash.
 */
export function Money({
   value,
   ink,
}: {
   value: number | null;
   ink?: 'blue' | 'red';
}) {
   if (value === null) return <span className="dash">–</span>;
   const tone = value === 0 ? 'zero' : (ink ?? '');
   return <span className={`num ${tone}`}>{formatRupees(value)}</span>;
}

/**
 * Purpose: a pale status pill.
 */
export function Pill({ tone, children }: { tone: Tone; children: string }) {
   return <span className={`pill ${tone}`}>{children}</span>;
}
