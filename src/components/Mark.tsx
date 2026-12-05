/**
 * Milaan mark.
 *
 * Purpose: the product's mark, drawn for it: two ledger columns (your
 * books, the portal's 2B) joined by a red tick, the moment they match.
 */
export function Mark({ size = 28 }: { size?: number }) {
   return (
      <svg
         width={size}
         height={size}
         viewBox="0 0 28 28"
         aria-hidden="true"
         focusable="false"
      >
         <rect width="28" height="28" rx="6" fill="#141414" />
         <path
            d="M8 7v14M14 7v14"
            stroke="#fff"
            strokeWidth="2"
            strokeLinecap="round"
         />
         <path
            d="M6 15.5l5 4.5L22.5 7.5"
            fill="none"
            stroke="#e0353b"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
         />
      </svg>
   );
}

/**
 * Purpose: the hand-drawn tick that sits on the red cloth binding, the
 * same stroke as the deck's cover: a bill matched, written in by hand.
 */
export function Tick() {
   return (
      <svg
         className="binding-tick"
         viewBox="0 0 28 28"
         aria-hidden="true"
         focusable="false"
      >
         <path
            d="M5.4 15.2c1.6 1.3 3.4 3 5.1 4.9 2.6-4.3 6.8-9.6 12.3-13"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
         />
      </svg>
   );
}
