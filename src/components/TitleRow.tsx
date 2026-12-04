/**
 * Title row.
 *
 * Purpose: a screen's noun title, its one-line finding and its real
 * actions, the same on every screen.
 */
import type { ReactNode } from 'react';

export function TitleRow({
   title,
   sub,
   children,
}: {
   title: string;
   sub?: ReactNode;
   children?: ReactNode;
}) {
   return (
      <div className="title-row">
         <div>
            <h1>{title}</h1>
            {sub ? <p className="sub">{sub}</p> : null}
         </div>
         {children ? <div className="title-actions">{children}</div> : null}
      </div>
   );
}
