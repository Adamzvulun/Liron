import type { ComponentProps, MouseEvent } from 'react';
import { guardPage, guardTap } from '../player/useDialogFocus.ts';
import { SETTINGS_PATH } from '../player/path.ts';
import { fromOf, goUp, useHistoryState } from '../router.ts';
import { Button, ButtonLink } from './Button.tsx';

/** The screens a sign without words of its own can lead back to, as it names them. */
const NAMES: Partial<Record<string, string>> = { '/': 'the square', [SETTINGS_PATH]: 'Settings' };

type LinkProps = { href: string; takesPlace?: boolean } & ComponentProps<typeof ButtonLink>;

/**
 * The one way back (#996): top left, one step back. A link when the step is a screen with an
 * address, a button when it is not. Its words start with "← ".
 *
 * `href` is the level above. Pressed, it is a step back in history when that is where the player
 * came from (`goUp`, #1678). With no words, it leads to whichever screen in `NAMES` the player
 * came from, `href` without one, and names it. Such a sign, or one that says `takesPlace`, leaves
 * nothing for Back when nothing of ours was behind: `href` takes the screen’s place.
 */
export function BackLink({ className, ...rest }: LinkProps | ComponentProps<typeof Button>) {
  const look = `back${className ? ` ${className}` : ''}`;
  return 'href' in rest ? (
    <Sign {...rest} className={look} />
  ) : (
    <Button {...rest} kind="plain" className={look} />
  );
}

function Sign({ href, takesPlace, onClick, children, ...rest }: LinkProps) {
  const from = fromOf(useHistoryState());
  const name = children ? undefined : NAMES[from?.split(/[?#]/)[0] ?? ''];
  const to = name && from ? from : href;
  return (
    <ButtonLink
      {...rest}
      kind="plain"
      href={to}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        // A new tab or window leaves this one’s history alone.
        if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
          return;
        }
        e.preventDefault();
        goUp(to, takesPlace ?? !children);
        // Neither a double tap’s second nor a held Enter presses what comes under it.
        guardTap();
        guardPage();
      }}
    >
      {children ?? `← Back to ${name ?? NAMES[href]}`}
    </ButtonLink>
  );
}
