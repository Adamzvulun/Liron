// The square's Next bar (#1010): the one thing to do now, and on a computer the whole Quests
// list behind a button. A phone has the dock's Quests, which leads to the Notice Board.
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import type { SubjectInfo } from '../subject.ts';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { NextBar } from '../ui/NextBar.tsx';
import type { CompassLine } from './compass.ts';
import { QuestTracker } from './Hud.tsx';
import type { PlayerState } from './player.ts';
import { questRows } from './quests.ts';

/** The badge's picture, by the building the guild is in. */
const ICONS: Record<string, string> = {
  tower: 'M3 10h4v4H3zM10 10h11v4H10z',
  caravanserai:
    'M4 8h12v1h2a3.5 3.5 0 010 7h-2.6A6 6 0 014 14zm12 3v3h2a1.5 1.5 0 000-3zM3 20h14v2H3z',
};
const FLAG = 'M5 2h2.4v20H5zM7.4 4l12 4.5-12 5z';

export function SquareNext({
  today,
  subjects,
  compass,
  contracts,
}: {
  today: PlayerState['today'];
  subjects: readonly SubjectInfo[];
  compass: readonly CompassLine[];
  contracts: PlayerState['contracts'];
}) {
  // An errand is never the step: with no road loaded there is nowhere to Go.
  const main = compass[0]?.subject.startsWith('errand:') ? undefined : compass[0];
  const building = subjects.find((s) => s.id === main?.subject)?.building;
  return (
    <NextBar
      className={`square-next${main ? ' is-in' : ''}`}
      // Named only once there is a step to say; the same element throughout, so focus stays.
      {...(main && { role: 'navigation', 'aria-label': 'Next on your road' })}
      style={{ '--hall-color': main?.color } as CSSProperties}
      icon={
        main && (
          <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd">
            <path d={(building && ICONS[building]) || FLAG} />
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
      line={main?.text}
    >
      {today && (
        <Quests today={today} subjects={subjects} compass={compass} contracts={contracts} />
      )}
      {main && (
        <ButtonLink className="hall-next__go" href={main.href}>
          Go
        </ButtonLink>
      )}
    </NextBar>
  );
}

/** “n quests” and its panel. Escape, the button and a press outside close it. */
function Quests(props: {
  today: NonNullable<PlayerState['today']>;
  subjects: readonly SubjectInfo[];
  compass: readonly CompassLine[];
  contracts: PlayerState['contracts'];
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
  ).length;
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
    <div className="square-quests" ref={box}>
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
