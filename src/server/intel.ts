/**
 * Outside sources wiring.
 *
 * Purpose: build the supplier source and the due-date watcher from the
 * environment. Each key is optional: Crustdata is tried first for a
 * company record, Olostep reads the web for a published contact, and
 * with no keys the firm runs on the local GSTIN check alone.
 */
import type { SupplierIntel } from '@/firm/suppliers';
import { crustdataLookup } from '@/integrations/crustdata';
import {
   checkDueDate,
   findContact,
   type DueDateNotice,
} from '@/integrations/olostep';

/**
 * Purpose: the configured supplier source, or null.
 */
export function supplierIntel(): SupplierIntel | null {
   const crustKey = process.env.CRUSTDATA_API_KEY;
   const oloKey = process.env.OLOSTEP_API_KEY;
   if (!crustKey && !oloKey) return null;
   return {
      name: [crustKey && 'Crustdata', oloKey && 'Olostep']
         .filter(Boolean)
         .join(' + '),
      async lookup(gstin, supplierName) {
         const company = crustKey
            ? await crustdataLookup(crustKey, supplierName)
            : null;
         if (company?.email || company?.phone || !oloKey) {
            return company
               ? {
                    website: company.website,
                    email: company.email,
                    phone: company.phone,
                    contactSource: company.source,
                 }
               : {};
         }
         const found = await findContact(oloKey, supplierName, gstin);
         return {
            website: found.website ?? company?.website ?? null,
            email: found.email,
            phone: found.phone,
            contactSource: found.source ?? 'Olostep web answer',
         };
      },
   };
}

/**
 * Purpose: the due-date watcher, or null without an Olostep key.
 */
export function dueDateWatcher():
   | ((label: string, normalDue: string) => Promise<DueDateNotice>)
   | null {
   const key = process.env.OLOSTEP_API_KEY;
   return key ? (label, due) => checkDueDate(key, label, due) : null;
}
