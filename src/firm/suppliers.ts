/**
 * Supplier verification.
 *
 * Purpose: build what the firm knows about a supplier. The local check
 * (GSTIN checksum, state, PAN entity type) always runs; an optional
 * outside source (company data, web contact finder) adds a website and
 * a contact when it is configured and answers.
 */
import { cleanGstin, isValidGstin } from '@/domain/gst/gstin';
import type { SupplierProfile } from '@/firm/types';

// ----- Fourth letter of a PAN (sixth of a GSTIN) names the holder type.
const PAN_ENTITY_TYPES: Record<string, string> = {
   P: 'Individual',
   C: 'Company',
   H: 'Hindu Undivided Family',
   F: 'Firm / LLP',
   A: 'Association of Persons',
   T: 'Trust',
   B: 'Body of Individuals',
   L: 'Local authority',
   J: 'Artificial juridical person',
   G: 'Government',
};

const ENTITY_TYPE_INDEX = 5;
const STATE_CODE_LENGTH = 2;

// ----- An outside source of supplier facts. Each field is optional;
// a source returns only what it actually found.
export interface SupplierIntel {
   name: string;
   lookup(
      gstin: string,
      supplierName: string,
   ): Promise<
      Partial<
         Pick<SupplierProfile, 'website' | 'email' | 'phone' | 'contactSource'>
      >
   >;
}

/**
 * Purpose: the profile every supplier gets without any outside call.
 */
export function localProfile(
   rawGstin: string,
   name: string,
   checkedAt: string,
): SupplierProfile {
   const gstin = cleanGstin(rawGstin);
   const typeLetter = gstin.charAt(ENTITY_TYPE_INDEX);
   return {
      gstin,
      name,
      gstinValid: isValidGstin(gstin),
      entityType: PAN_ENTITY_TYPES[typeLetter] ?? 'Unknown',
      stateCode: gstin.slice(0, STATE_CODE_LENGTH),
      verifiedBy: 'checksum',
      website: null,
      email: null,
      phone: null,
      contactSource: null,
      checkedAt,
   };
}

/**
 * Purpose: the local profile plus whatever the outside source found.
 * Throws if the source fails, so the caller's retry policy applies.
 */
export async function enrichedProfile(
   intel: SupplierIntel,
   base: SupplierProfile,
): Promise<SupplierProfile> {
   const found = await intel.lookup(base.gstin, base.name);
   return {
      ...base,
      ...found,
      verifiedBy: found.website || found.email ? intel.name : base.verifiedBy,
   };
}
