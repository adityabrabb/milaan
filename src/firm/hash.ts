/**
 * Stable hashing.
 *
 * Purpose: short content hashes for run ids and idempotency keys, so
 * the same inputs always give the same id.
 */
import { createHash } from 'node:crypto';

const SHORT_HASH_LENGTH = 12;

/**
 * Purpose: hex SHA-256 of a value's JSON, cut to a short id.
 */
export function shortHash(value: unknown): string {
   return createHash('sha256')
      .update(JSON.stringify(value))
      .digest('hex')
      .slice(0, SHORT_HASH_LENGTH);
}
