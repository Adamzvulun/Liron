import type { HTMLAttributes, ReactNode } from 'react';
import './next-bar.css';

/** The wood bar with a place's badge, a small heading, the next step, and its buttons. */
export function NextBar({
  icon,
  heading,
  line,
  className,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { icon?: ReactNode; heading?: ReactNode; line?: ReactNode }) {
  return (
    <div {...rest} className={`hall-next wood-board${className ? ` ${className}` : ''}`}>
      {icon && (
        <span className="hall-sign__badge" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="hall-next__words">
        {heading}
        {line && <p className="hall-next__line">{line}</p>}
      </div>
      {children}
    </div>
  );
}
