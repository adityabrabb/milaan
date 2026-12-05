/**
 * Navigation icons.
 *
 * Purpose: one set of 16px outline icons at a 1.5px stroke, so the
 * sidebar never mixes styles.
 */
const PATHS = {
   overview:
      'M2.5 2.5h4.5v5h-4.5zM9 2.5h4.5v3H9zM9 7.5h4.5v6H9zM2.5 9.5h4.5v4h-4.5z',
   actions: 'M3 8.5l3 3 7-7M3 3.5h5',
   bills: 'M4 1.5h8v13l-2-1.2-2 1.2-2-1.2-2 1.2zM6 5h4M6 8h4',
   suppliers:
      'M2.5 13.5v-1a3 3 0 013-3h1a3 3 0 013 3v1M6 7a2 2 0 100-4 2 2 0 000 4zM11 6.5a1.8 1.8 0 100-3.6M12 9.5a2.5 2.5 0 012 2.5v1.5',
   return: 'M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5.5 8.5h5M5.5 11h3',
   sales: 'M2.5 13.5h11M4 11l3-3.5 2.5 2L13 5M10.5 5H13v2.5',
   runs: 'M2 8h2.5l2-4.5 3 9 2-4.5H14',
   evidence: 'M2.5 13.5h11M4 11V8M7 11V4.5M10 11V6.5M13 11V3',
   upload: 'M8 10.5V2.5M5 5.5l3-3 3 3M2.5 10v3.5h11V10',
   menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
   close: 'M4 4l8 8M12 4l-8 8',
} as const;

export type IconName = keyof typeof PATHS;

/**
 * Purpose: one icon by name.
 */
export function Icon({ name }: { name: IconName }) {
   return (
      <svg
         viewBox="0 0 16 16"
         width="16"
         height="16"
         fill="none"
         stroke="currentColor"
         strokeWidth="1.5"
         strokeLinecap="round"
         strokeLinejoin="round"
         aria-hidden="true"
         focusable="false"
      >
         <path d={PATHS[name]} />
      </svg>
   );
}
