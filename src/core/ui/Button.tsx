import type { ButtonHTMLAttributes, ComponentProps, Ref } from 'react';
import { Link } from '../Link.tsx';
import './button.css';

/**
 * main: gold, what to do next, one to a screen. plain: lighter wood, everything else.
 * quiet: only words. danger: light red words, on dark wood only.
 */
export type ButtonKind = 'main' | 'plain' | 'quiet' | 'danger';

const look = (kind: ButtonKind, className?: string) =>
  `btn btn--${kind}${className ? ` ${className}` : ''}`;

/** The one button (#994, docs/design/scale.md). `busy` refuses presses while something is on its way. */
export function Button({
  kind = 'main',
  busy = false,
  className,
  type = 'button',
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: ButtonKind;
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      {...rest}
      type={type}
      className={look(kind, className)}
      // Not `disabled`: that would drop the keyboard's place on the page while it waits.
      {...(busy && { 'aria-busy': true, 'aria-disabled': true })}
      onClick={busy ? (e) => e.preventDefault() : onClick}
    />
  );
}

/** A link to another screen that looks like a button. */
export function ButtonLink({
  kind = 'main',
  className,
  ...rest
}: ComponentProps<typeof Link> & { kind?: ButtonKind }) {
  return <Link {...rest} className={look(kind, className)} />;
}
