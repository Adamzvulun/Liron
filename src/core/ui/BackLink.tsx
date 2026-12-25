import type { ComponentProps } from 'react';
import { Button, ButtonLink } from './Button.tsx';

/**
 * The one way back (#996): top left, one step up. A link when the step is a screen with an
 * address, a button when it is not. Its words start with "← ".
 */
export function BackLink({
  className,
  ...rest
}: ({ href: string } & ComponentProps<typeof ButtonLink>) | ComponentProps<typeof Button>) {
  const look = `back${className ? ` ${className}` : ''}`;
  return 'href' in rest ? (
    <ButtonLink {...rest} kind="plain" className={look} />
  ) : (
    <Button {...rest} kind="plain" className={look} />
  );
}
