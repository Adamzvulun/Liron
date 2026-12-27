import * as z from 'zod/mini';
import page from '../../../content/core/first-page.json' with { type: 'json' };
import { Button, ButtonLink } from '../ui/Button.tsx';
import type { CompassLine } from './compass.ts';
import { rememberFirstPageClosed } from './firstPage.ts';
import { useDialogFocus } from './useDialogFocus.ts';
import '../ui/panel.css';
import './firstPage.css';

const Words = z.object({
  title: z.string().check(z.minLength(1)),
  paragraphs: z.array(z.string().check(z.minLength(1))).check(z.minLength(1)),
  later: z.string().check(z.minLength(1)),
});
const words = Words.parse(page.items[0]?.data);

/**
 * The first page (docs/game/the-road.md §8): what this city is, shown over the square to a
 * player with no step done on any road, with one button per guild that goes straight to its
 * first step. The words are content; the buttons come from the guilds' own compass lines.
 */
export function FirstPage({
  userId,
  guilds,
  onClose,
}: {
  userId: string;
  guilds: readonly CompassLine[];
  onClose: () => void;
}) {
  const first = useDialogFocus<HTMLAnchorElement>();
  const close = () => {
    rememberFirstPageClosed(userId);
    onClose();
  };
  const [main, ...others] = guilds;
  if (!main) return null;
  return (
    <div className="firstpage" role="presentation" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <div
        className="firstpage__card wood-board"
        role="dialog"
        aria-modal="true"
        aria-labelledby="firstpage-title"
      >
        <h1 id="firstpage-title" className="firstpage__title">
          {words.title}
        </h1>
        {words.paragraphs.map((p) => (
          <p key={p} className="firstpage__text">
            {p}
          </p>
        ))}
        <div className="firstpage__foot">
          <ButtonLink ref={first} className="firstpage__way" href={main.href} onClick={close}>
            {main.welcome ?? main.giver}
            <small className="firstpage__teaches">{main.teaches}</small>
          </ButtonLink>
        </div>
        <div className="firstpage__ways">
          {others.map((g) => (
            <ButtonLink
              key={g.subject}
              kind="plain"
              className="firstpage__way"
              href={g.href}
              onClick={close}
            >
              Or {lowerFirst(g.welcome ?? g.giver)}
              <small className="firstpage__teaches">{g.teaches}</small>
            </ButtonLink>
          ))}
          <Button kind="quiet" onClick={close}>
            {words.later}
          </Button>
        </div>
      </div>
    </div>
  );
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
