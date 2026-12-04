/**
 * Request-scoped firm view.
 *
 * Purpose: read the firm once per request, however many server
 * components ask for it (the layout and the page both do).
 */
import { cache } from 'react';
import { readFirm } from '@/server/firm';

export const getFirm = cache(readFirm);
