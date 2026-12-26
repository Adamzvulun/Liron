import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { Link } from '../Link.tsx';
import { guardPage, guardTap } from './useDialogFocus.ts';
import { SETTINGS_PATH, STORIES_HREF } from './path.ts';
import { DAILY_GOAL_CHOICES, levelProgress, titleForLevel } from '../progress/economy.ts';
import {
  CoinIcon,
  FlameIcon,
  GearIcon,
  GemIcon,
  HourglassIcon,
  KeyIcon,
  ShieldIcon,
} from './icons.tsx';
import type { SubjectInfo } from '../subject.ts';
import type { PlayerState } from './player.ts';
import type { CompassLine } from './compass.ts';
import { questRows, shieldNote } from './quests.ts';
import { useCountUp } from './useCountUp.ts';
import { shortNumber } from './shortNumber.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import './player.css';

/** The keeper's room (ADR 0067): given only to a listed account, so only it gets the button. */
export interface KeeperRoom {
  open: boolean;
  onOpen: () => void;
  /** The sheet, drawn while open; closing it puts focus back on the button. */
  sheet: ReactNode;
}

export interface HudActions {
  keeper?: KeeperRoom;
  /** Sets the daily goal; resolves false if it couldn't be saved. */
  onGoalChange: (minutes: number) => Promise<boolean>;
}

/**
 * The square's top (docs/design/redrawn-v0/square-layout.md, rule 4): the player's plate, the
 * purse, and the gear with the keeper's key.
 */
export function Hud({ state, ...actions }: { state: PlayerState } & HudActions) {
  // A failed load keeps the gear: Settings is the way out. The bar at the foot says what happened.
  if (state.error) {
    return (
      <div className="hud">
        <Tools {...actions} />
      </div>
    );
  }
  const { wallet, profile } = state;
  return (
    <div className="hud" aria-busy={!wallet}>
      <PlayerPlate
        xp={wallet?.xp}
        name={profile?.displayName ?? ''}
        title={profile?.title ?? ''}
        sample={profile?.sample?.titles.includes(profile.title)}
        look={profile?.avatar ?? DEFAULT_LOOK}
        loaded={Boolean(wallet)}
      />
      <Purse state={state} onGoalChange={actions.onGoalChange} />
      <Tools {...actions} />
    </div>
  );
}

function PlayerPlate({
  xp,
  name,
  title,
  sample,
  look,
  loaded,
}: {
  xp?: number;
  name: string;
  /** The title worn (#177); '' shows the level's title. */
  title: string;
  /** The title is one of the keeper's samples (#1216): marked. */
  sample?: boolean;
  look: Look;
  loaded: boolean;
}) {
  const { level, into, needed } = levelProgress(xp ?? 0);
  const pct = Math.round((into / needed) * 100);
  return (
    <div className="hud__player wood-board">
      <Portrait look={look} />
      <div className="hud__plate">
        {/* One line: the name gives way to "…", then the title does. */}
        <div className="hud__who">
          {name && <span className="hud__name">{name}</span>}
          <span className="hud__title">
            {sample ? `${title} (Sample)` : title || titleForLevel(level)}
          </span>
        </div>
        <div className="hud__xp">
          <div
            className="hud__bar"
            role="progressbar"
            aria-label={`Level ${level} progress`}
            aria-valuemin={0}
            aria-valuemax={needed}
            aria-valuenow={into}
            aria-valuetext={loaded ? `${into} of ${needed} XP` : undefined}
          >
            <div className="hud__fill" style={{ width: `${pct}%` }} />
          </div>
          <span className="hud__level">Level {loaded ? level : '…'}</span>
        </div>
      </div>
    </div>
  );
}

/** A number in full, and short where there is no room (CSS picks). The label has it exact. */
function Amount({ value }: { value: number | undefined }) {
  if (value === undefined) return '…';
  const full = value.toLocaleString('en-US');
  const short = shortNumber(value);
  if (short === full) return full;
  return (
    <>
      <span className="hud__long">{full}</span>
      <span className="hud__short">{short}</span>
    </>
  );
}

/** Head and shoulders of the player's avatar (#28). */
function Portrait({ look }: { look: Look }) {
  return (
    <div className="hud__portrait" role="img" aria-label="Your portrait">
      <Avatar look={look} view="portrait" className="hud__face" />
    </div>
  );
}

function Purse({
  state,
  onGoalChange,
}: {
  state: PlayerState;
  onGoalChange: HudActions['onGoalChange'];
}) {
  const { wallet, today } = state;
  const gold = useCountUp(wallet?.gold);
  const gems = useCountUp(wallet?.gems);
  const [open, setOpen] = useState(false);
  const purse = useRef<HTMLDivElement>(null);
  const goalButton = useRef<HTMLButtonElement>(null);
  const goalId = useId();
  const streak = today?.streak ?? 0;
  const days = `${streak} ${streak === 1 ? 'day' : 'days'}`;
  const shields = today?.shields ?? 0;
  const held = shields ? `, ${shields} streak ${shields === 1 ? 'shield' : 'shields'}` : '';
  const close = (focusBack: boolean) => {
    if (focusBack) goalButton.current?.focus();
    setOpen(false);
  };
  return (
    <div className="hud__purse wood-board" ref={purse}>
      <span className="hud__chip" role="img" aria-label={`Gold: ${wallet?.gold ?? '…'}`}>
        <CoinIcon />
        <Amount value={gold} />
      </span>
      <span className="hud__chip" role="img" aria-label={`Gems: ${wallet?.gems ?? '…'}`}>
        <GemIcon />
        <Amount value={gems} />
      </span>
      <span
        className="hud__chip"
        role="img"
        aria-label={today ? `Streak: ${days}${held}` : 'Streak: …'}
      >
        <FlameIcon lit={Boolean(today?.goalReached)} />
        {today ? (
          <>
            <Amount value={streak} />
            <span className="hud__unit"> {streak === 1 ? 'day' : 'days'}</span>
          </>
        ) : (
          '…'
        )}
        {shields > 0 && (
          <span className="hud__shields">
            <ShieldIcon />
            {shields > 1 && shields}
          </span>
        )}
      </span>
      {today && (
        <button
          ref={goalButton}
          type="button"
          className="hud__chip hud__chip--goal"
          // What it shows is part of its name (WCAG 2.5.3, label in name).
          aria-label={
            today.goalReached
              ? `Daily goal done: ${today.minutes} of ${today.goalMinutes} minutes`
              : `Daily goal: ${today.minutes} of ${today.goalMinutes} min`
          }
          aria-expanded={open}
          aria-controls={goalId}
          onClick={() => setOpen((o) => !o)}
        >
          <HourglassIcon filled={today.minutes / today.goalMinutes} />
          {today.goalReached ? (
            <span>
              <span className="hud__unit">Goal </span>
              <span className="hud__long">done</span>
              <span className="hud__short">Done</span>
            </span>
          ) : (
            <span>
              {today.minutes} of {today.goalMinutes}
              <span className="hud__unit"> min</span>
            </span>
          )}
        </button>
      )}
      {open && today && (
        <Popover id={goalId} title="Daily goal" within={purse} onClose={close}>
          <GoalPanel today={today} onGoalChange={onGoalChange} />
        </Popover>
      )}
    </div>
  );
}

/** The gear, and the keeper's key before it for a listed account. */
function Tools({ keeper }: Pick<HudActions, 'keeper'>) {
  const keeperButton = useRef<HTMLButtonElement>(null);
  const keeperWas = useRef(false);
  const keeperOpen = keeper?.open ?? false;
  useEffect(() => {
    if (keeperWas.current && !keeperOpen) keeperButton.current?.focus();
    keeperWas.current = keeperOpen;
  }, [keeperOpen]);
  return (
    <div className="hud__tools">
      {/* None in the keeper’s room. */}
      {!keeper?.open && <MessageIcon className="hud__gear" />}
      {keeper && (
        <>
          <button
            ref={keeperButton}
            type="button"
            className="hud__gear hud__key"
            aria-label="Keeper’s room"
            aria-haspopup="dialog"
            aria-expanded={keeper.open}
            onClick={keeper.onOpen}
          >
            <KeyIcon />
          </button>
          {keeper.open && keeper.sheet}
        </>
      )}
      <Link className="hud__gear" href={SETTINGS_PATH} aria-label="Settings">
        <GearIcon />
      </Link>
    </div>
  );
}

/**
 * A panel that drops from the purse: a title and a close button over its content. Escape closes
 * it and puts focus back on the button that opened it; a press anywhere outside the purse closes
 * it too. It opens with focus on its `[data-autofocus]` element, else its close button.
 */
function Popover({
  id,
  title,
  within,
  onClose,
  children,
}: {
  id: string;
  title: string;
  within: React.RefObject<HTMLElement | null>;
  onClose: (focusBack: boolean) => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    // A text field never takes focus on its own: on a phone that opens the keyboard and shoves the page.
    const p = panel.current;
    (
      p?.querySelector<HTMLElement>('[data-autofocus]') ??
      p?.querySelector<HTMLElement>('.hud__close')
    )?.focus();
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current(true);
    };
    const press = (e: PointerEvent) => {
      if (!within.current?.contains(e.target as Node)) closeRef.current(false);
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press);
    };
  }, [within]);
  return (
    <div className="hud__panel" id={id} ref={panel} role="group" aria-labelledby={titleId}>
      <div className="hud__panelhead">
        <h2 id={titleId} className="hud__paneltitle">
          {title}
        </h2>
        <button
          type="button"
          className="hud__close"
          aria-label={`Close ${title.toLowerCase()}`}
          onClick={() => onClose(true)}
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
            <path
              d="M2 2 L12 12 M12 2 L2 12"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      {children}
    </div>
  );
}

/** What each daily goal feels like, to help pick one. */
const GOAL_WORDS: Record<number, string> = {
  5: 'A taste',
  10: 'Light',
  15: 'Steady',
  20: 'Serious',
  30: 'Keen',
  45: 'Devoted',
  60: 'All in',
};

/** The daily goal: today's minutes in the hourglass, and the goals to choose from. */
function GoalPanel({
  today,
  onGoalChange,
}: {
  today: NonNullable<PlayerState['today']>;
  onGoalChange: HudActions['onGoalChange'];
}) {
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState<number | null>(null);
  const goal = today.goalMinutes;
  const choices = DAILY_GOAL_CHOICES.includes(goal as never)
    ? DAILY_GOAL_CHOICES
    : [...DAILY_GOAL_CHOICES, goal].sort((a, b) => a - b);
  const choose = async (minutes: number) => {
    if (minutes === goal || saving !== null) return;
    setStatus('');
    setSaving(minutes);
    const saved = await onGoalChange(minutes);
    setSaving(null);
    setStatus(saved ? `Saved: ${minutes} minutes a day` : 'Couldn’t save your goal. Try again.');
  };
  const left = Math.max(0, goal - today.minutes);
  return (
    <>
      <div className="hud__goaltoday">
        <HourglassIcon filled={today.minutes / goal} size={56} />
        <p>
          <strong>
            {today.minutes} of {goal} min today
          </strong>
          <span>
            {today.goalReached
              ? 'Goal reached. The daily chest is yours.'
              : `${left} more ${left === 1 ? 'minute' : 'minutes'} to open the daily chest.`}
          </span>
        </p>
      </div>
      <div className="hud__goalchoices" role="group" aria-label="Minutes a day">
        {choices.map((m) => {
          const on = saving === null ? m === goal : m === saving;
          return (
            <button
              key={m}
              type="button"
              className="hud__goalchoice"
              aria-pressed={on}
              aria-label={`${m} minutes a day`}
              aria-busy={saving === m}
              data-autofocus={m === goal ? true : undefined}
              onClick={() => void choose(m)}
            >
              <span className="hud__goalmin">{m}</span>
              <span className="hud__goalword">{GOAL_WORDS[m] ?? 'Your own'}</span>
            </button>
          );
        })}
      </div>
      <div className="hud__goalfoot">
        <p className="hud__goalnote">
          Minutes from every subject count. Reach your goal each day to open the daily chest and
          keep your streak.
        </p>
        <span className="hud__fieldstatus" role="status">
          {status}
        </span>
      </div>
    </>
  );
}

/** Brings the Notice Board's chests into sight, at the first Open. */
function toChests(e: MouseEvent) {
  // A click for a new tab or window stays the browser's.
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const to = document.querySelector<HTMLElement>('.chests__open');
  // Still loading: the shelf isn't drawn yet.
  if (!to) return;
  to.scrollIntoView({ block: 'center' });
  to.focus({ preventScroll: true });
  // A held Enter or a double tap must not go on to open the chest it arrived at.
  guardPage();
  guardTap();
}

/** Today's quests: the square's panel, and in full, with the daily goal, on the Notice Board. */
export function QuestTracker({
  today,
  subjects,
  compass,
  contracts = null,
  full = false,
  on = subjects,
}: {
  today: NonNullable<PlayerState['today']>;
  subjects: readonly SubjectInfo[];
  /** The subjects whose story is on (#1487). */
  on?: readonly SubjectInfo[];
  /** Each guild's compass line, shown in place of its plain line (the-road.md §6). */
  compass?: readonly CompassLine[];
  /** Today's contracts (#46). */
  contracts?: PlayerState['contracts'];
  /** On the Notice Board: the daily goal, and every contract rather than how many are done. */
  full?: boolean;
}) {
  const shown = Math.min(today.minutes, today.goalMinutes);
  const note = shieldNote(today);
  return (
    <section className={`hud__quests${full ? ' wood-board' : ''}`} aria-labelledby="hud-quests">
      <div className="hud__questhead">
        <h2 id="hud-quests" className="hud__queststitle">
          Quests
        </h2>
        {full && (
          <span className="hud__goalnums">
            {today.goalReached
              ? `Daily goal done! ${today.minutes} min`
              : `Daily goal ${today.minutes} / ${today.goalMinutes} min`}
          </span>
        )}
      </div>
      {full && (
        <div
          className="hud__bar hud__bar--goal"
          role="progressbar"
          aria-label="Daily goal progress"
          aria-valuemin={0}
          aria-valuemax={today.goalMinutes}
          aria-valuenow={shown}
        >
          <div
            className={`hud__fill${today.goalReached ? ' hud__fill--done' : ''}`}
            style={{ width: `${Math.round((shown / today.goalMinutes) * 100)}%` }}
          />
        </div>
      )}
      {note && (
        <p className="hud__shieldnote">
          <ShieldIcon />
          {note}
        </p>
      )}
      <ul className="hud__questlist">
        {questRows(subjects, today.goalMinutes, compass, contracts, full, on).map((q) => {
          const line = {
            className: `hud__quest${q.done ? ' is-done' : ''}${q.quiet ? ' is-quiet' : ''}`,
            style: { borderLeftColor: q.color },
          };
          const words = (
            <>
              <span className="hud__questgiver" style={{ '--giver': q.color } as CSSProperties}>
                {q.giver}
              </span>
              <span className="hud__questtext">
                {q.text}
                {q.script && (
                  <>
                    {' '}
                    <span lang={q.script.lang} dir={q.script.dir} className="hud__questscript">
                      {q.script.text}
                    </span>
                  </>
                )}
              </span>
              {q.progress && <span className="hud__questprogress">{q.progress}</span>}
              {q.note && <span className="hud__questnote">{q.note}</span>}
              {q.reward && <span className="hud__questreward">{q.reward}</span>}
            </>
          );
          return (
            <li key={q.key ?? q.giver}>
              {q.giver === 'Daily goal' ? (
                // Only the board draws it, and its chest is paid by itself: nothing to press.
                <div {...line}>{words}</div>
              ) : full && q.key === 'errand:chest' ? (
                // On the board it would lead where the player already is.
                <a {...line} href="#chests" onClick={toChests}>
                  {words}
                </a>
              ) : (
                <Link {...line} href={q.href}>
                  {words}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <Link className="hud__stories" href={STORIES_HREF}>
        Choose your stories
      </Link>
    </section>
  );
}
