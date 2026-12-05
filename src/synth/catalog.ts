/**
 * Synthetic catalogue.
 *
 * Purpose: the fixed word lists and rates the generator draws from.
 * All names are invented; none refers to a real business.
 */

export const NAME_PREFIXES = [
   'Shree',
   'Sai',
   'Om',
   'Laxmi',
   'Balaji',
   'Ganesh',
   'Mahalaxmi',
   'Navkar',
   'Royal',
   'Annapurna',
   'Krishna',
   'Bharat',
   'Sunrise',
   'Kaveri',
   'Ujjwal',
   'Vardhman',
   'Siddhi',
   'Patel',
   'Jyoti',
   'Amrut',
] as const;

export const NAME_CORES = [
   'Traders',
   'Enterprises',
   'Distributors',
   'Agencies',
   'Packaging',
   'Foods',
   'Wholesale',
   'Suppliers',
   'Marketing',
   'Dairy',
   'Spices',
   'Plastics',
   'Beverages',
   'Stationers',
] as const;

// ----- Two-digit state codes suppliers are drawn from (MH, GJ, KA, DL,
// TN, TG, UP, RJ, MP, WB). The demo business sits in MH (27).
export const SUPPLIER_STATES = [
   '27',
   '27',
   '27',
   '24',
   '29',
   '07',
   '33',
   '36',
   '09',
   '08',
   '23',
   '19',
] as const;

export const BUSINESS_STATE = '27';

// ----- GST rates on goods a small shop buys, weighted toward 5/12/18.
export const GST_RATES = [0.05, 0.05, 0.12, 0.12, 0.18, 0.18, 0.18, 0.28];

// ----- Fourth PAN character: C company, F firm, P person, H HUF.
export const PAN_ENTITY_CODES = ['C', 'F', 'P', 'H'] as const;

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ----- Taxable value range of one bill, in rupees.
export const TAXABLE_MIN = 500;
export const TAXABLE_MAX = 150_000;

// ----- Share of 28% bills that also carry compensation cess, and its rate.
export const CESS_SHARE = 0.3;
export const CESS_RATE = 0.12;
