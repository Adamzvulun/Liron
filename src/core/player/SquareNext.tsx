// The square's Next bar (#1010): the one thing to do now, and on a computer the whole Quests
// list behind a button. A phone has the dock's Quests, which leads to the Notice Board.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { headingFor } from '../placeCode.ts';
import type { SubjectInfo } from '../subject.ts';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { PLACE_ICONS } from '../ui/icons.ts';
import { NextBar } from '../ui/NextBar.tsx';
import { Reload } from '../ui/Reload.tsx';
import { nextBuilding, type CompassLine } from './compass.ts';
import { QuestTracker } from './Hud.tsx';
import type { PlayerState } from './player.ts';
import { questRows } from './quests.ts';

/** The usual warning sends the player to the square, where this is: shorter, to stand beside the
 * buttons. */
const warningHere = (lesson: string) => (
  <>
    {/* Where it scrolls, the keyboard reaches it: Safari and older Chrome don't by themselves. */}
    <span className="square-next__unsaved" role="group" aria-label="Unsaved work" tabIndex={0}>
      Not everything is saved yet, and a reload would lose it. Finish {lesson} to save it.
    </span>{' '}
  </>
);

export function SquareNext({
  today,
  subjects,
  compass,
  contracts,
  failed,
  loading,
  on = subjects,
}: {
  /** The subjects whose story is on (#1487). */
  on?: readonly SubjectInfo[];
  /** The roads are still being read. */
  loading: boolean;
  /** No road could be read: said here, with a way to try again. */
  failed: boolean;
  today: PlayerState['today'];
  subjects: readonly SubjectInfo[];
  compass: readonly CompassLine[];
  contracts: PlayerState['contracts'];
}) {
  // An errand is never the step: with no road loaded there is nowhere to Go.
  const main = compass[0]?.subject.startsWith('errand:') ? undefined : compass[0];
  const building = nextBuilding(compass, subjects);
  return (
    <NextBar
      // Without words there is no board (next-bar.css): none while loading.
      className={`square-next${main || failed ? ' is-in' : ''}`}
      // Named only once there is a step to say; the same element throughout, so focus stays.
      {...(main && { role: 'navigation', 'aria-label': 'Next on your road' })}
      style={{ '--hall-color': main?.color } as CSSProperties}
      icon={
        main && (
          <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
            <path d={PLACE_ICONS[building ?? 'arena']} />
          </svg>
        )
      }
      heading={
        main && (
          <p className="hall-next__chapter hall-next__name">
            {main.giver}
            {main.chapter !== undefined && `, chapter ${main.chapter}`}
          </p>
        )
      }
      line={main?.text ?? (failed && 'Your records couldn’t be read. Check your connection.')}
    >
      {failed && !main && (
        // Read out as it comes, with what Reload says about unsaved work. Before the quests, so
        // it never comes up where their button was: a press meant for that must not reload.
        <div className="square-next__again" role="alert">
          <span className="visually-hidden">Your records couldn’t be read.</span>
          <Reload warning={warningHere} />
        </div>
      )}
      {today && (
        <Quests
          today={today}
          subjects={subjects}
          compass={loading ? undefined : compass}
          contracts={contracts}
          on={on}
        />
      )}
      {main && (
        <ButtonLink className="hall-next__go" href={main.href} {...headingFor(main.href, subjects)}>
          Go
        </ButtonLink>
      )}
      {!main && (loading || failed) && (
        // Go’s room, so the quests button doesn’t move from under a finger when Go comes.
        <span className="btn btn--main square-next__room" aria-hidden="true">
          Go
        </span>
      )}
    </NextBar>
  );
}

/** “n quests” and its panel. Escape, the button and a press outside close it. */
function Quests(props: {
  today: NonNullable<PlayerState['today']>;
  subjects: readonly SubjectInfo[];
  /** Undefined while the roads load. */
  compass: readonly CompassLine[] | undefined;
  contracts: PlayerState['contracts'];
  on: readonly SubjectInfo[];
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const n = questRows(
    props.subjects,
    props.today.goalMinutes,
    props.compass,
    props.contracts,
    false,
    props.on,
  ).length;
  // The list emptied (the roads failed) and its button is about to hide: close it, and hand
  // its focus on to Reload.
  const [shut, setShut] = useState(false);
  if (!n && open) {
    setOpen(false);
    setShut(true);
  }
  if (n && shut) setShut(false);
  useLayoutEffect(() => {
    if (n) return;
    const at = document.activeElement;
    // Focus that was inside the panel has fallen to the page by now.
    if (box.current?.contains(at) || (shut && at === document.body)) {
      box.current?.parentElement
        ?.querySelector<HTMLElement>('.square-next__again button, .hall-next__go')
        ?.focus();
    }
  }, [n, shut]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Focus the player has since put elsewhere stays there.
      const at = document.activeElement;
      if (!at || at === document.body || box.current?.contains(at)) button.current?.focus();
      setOpen(false);
    };
    // On the click, not the press: by then focus has gone where the player sent it, and only a
    // click on nothing leaves it to give back.
    const click = (e: MouseEvent) => {
      if (box.current?.contains(e.target as Node)) return;
      if (!document.activeElement || document.activeElement === document.body) {
        button.current?.focus();
      }
      setOpen(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('click', click);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('click', click);
    };
  }, [open]);
  return (
    // Nothing to list: no button. Its room stays, so Reload doesn’t come up where it was.
    <div className={`square-quests${n ? '' : ' square-quests--none'}`} ref={box}>
      <Button
        ref={button}
        kind="plain"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          // Safari leaves a clicked button unfocused.
          button.current?.focus();
          setOpen((o) => !o);
        }}
      >
        {/* A sideways phone shows the number beside this list; the words stay its name. */}
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M3 5h3v3H3zm5 0h13v3H8zM3 10.5h3v3H3zm5 0h13v3H8zM3 16h3v3H3zm5 0h13v3H8z" />
        </svg>
        {n} <span className="square-quests__word">{n === 1 ? 'quest' : 'quests'}</span>
      </Button>
      {open && (
        <div className="square-quests__panel" id={id}>
          <QuestTracker {...props} />
        </div>
      )}
    </div>
  );
}
