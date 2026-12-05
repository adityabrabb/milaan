/**
 * Request-scoped firm view.
 *
 * Purpose: read the signed-in client's firm once per request, however
 * many server components ask for it (the layout and the page both do).
 * Anyone not signed in is sent to the welcome page.
 */
import { cache } from 'react';
import { requireClient } from '@/server/clients';
import { readFirm } from '@/server/firm';

export const getFirm = cache(async () => readFirm(await requireClient()));
