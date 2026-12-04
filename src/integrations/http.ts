/**
 * HTTP for integrations.
 *
 * Purpose: one JSON POST with a time budget and a clear error, so each
 * outside service client stays a few lines and the pipeline's retry
 * policy sees every failure as a thrown Error.
 */

export type FetchFn = typeof fetch;

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Purpose: POST JSON and return the parsed reply; throws on a non-2xx
 * status or a timeout.
 */
export async function postJson(
   url: string,
   body: unknown,
   headers: Record<string, string>,
   options: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<unknown> {
   const fetchFn = options.fetchFn ?? fetch;
   const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
   });
   if (!response.ok) {
      const text = (await response.text()).slice(0, 200);
      throw new Error(
         `${new URL(url).host} answered ${response.status}: ${text}`,
      );
   }
   return response.json();
}

/**
 * Purpose: read a nested property path from unknown JSON safely.
 */
export function pick(value: unknown, path: (string | number)[]): unknown {
   let at: unknown = value;
   for (const key of path) {
      if (at === null || typeof at !== 'object') return undefined;
      at = (at as Record<string | number, unknown>)[key];
   }
   return at;
}

/**
 * Purpose: a non-empty trimmed string, or null.
 */
export function text(value: unknown): string | null {
   return typeof value === 'string' && value.trim() && value !== 'NOT_FOUND'
      ? value.trim()
      : null;
}
