import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { Link } from '../Link.tsx';
import { SETTINGS_PATH } from './path.ts';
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
import { contractQuests, shieldNote, todaysQuests } from './quests.ts';
import { useCountUp } from './useCountUp.ts';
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
 * The HUD from the city concept (#26): portrait, name, title, level and XP on the left; the
 * Waymark banner; gold, gems, streak and settings on the right; today's quests below them.
 */
export function Hud({
  state,
  subjects,
  compass,
  ...actions
}: {
  state: PlayerState;
  subjects: readonly SubjectInfo[];
  compass?: readonly CompassLine[];
} & HudActions) {
  if (state.error) {
    return (
      <p className="hud__error" role="status">
        Couldn’t load your progress. Try reloading the page.
      </p>
    );
  }
  const { wallet, today, profile } = state;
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
      <div className="hud__banner" aria-hidden="true">
        Waymark
      </div>
      <Purse state={state} {...actions} />
      {compass && compass.length > 0 ? (
        <Compass lines={compass} />
      ) : (
        // Its room is kept while the guilds' roads load, so the phone's square doesn't move.
        <div className="hud__compass" />
      )}
      {today && (
        <QuestTracker
          today={today}
          subjects={subjects}
          compass={compass}
          contracts={state.contracts}
        />
      )}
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
  const plate = useFittedPlate();
  return (
    <div className="hud__player">
      <Portrait look={look} />
      <div className="hud__plate" ref={plate}>
        <div className="hud__who">
          {name && <span className="hud__name">{name}</span>}
          <span className="hud__title">
            {sample ? `${title} (Sample)` : title || titleForLevel(level)}
          </span>
          <span className="hud__level">Lv {loaded ? level : '…'}</span>
        </div>
        <div className="hud__xp">
          <div
            className="hud__bar"
            role="progressbar"
            aria-label={`Level ${level} progress`}
            aria-valuemin={0}
            aria-valuemax={needed}
            aria-valuenow={into}
          >
            <div className="hud__fill" style={{ width: `${pct}%` }} />
          </div>
          <span className="hud__xptext">{loaded ? `${into} / ${needed} XP` : '… XP'}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Gives the plate `hud__plate--stacked` when its one line doesn't fit (only a phone's styles use
 * it). Measured, because it depends on the name, the title, the XP and the player's text size.
 */
function useFittedPlate() {
  const ref = useRef<HTMLDivElement>(null);
  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('hud__plate--stacked');
    el.classList.toggle('hud__plate--stacked', el.scrollWidth > el.clientWidth);
  };
  useLayoutEffect(fit);
  useEffect(() => {
    // A turned phone, larger text or a font arriving late: nothing renders again for these.
    // Fitted in the next frame: changing the observed plate's height inside the callback makes the
    // browser raise a window error, which the app would log as a crash. After an unmount the ref
    // is empty and `fit` does nothing.
    const watch = new ResizeObserver(() => requestAnimationFrame(fit));
    if (ref.current) watch.observe(ref.current);
    void document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, []);
  return ref;
}

/**
 * The compass on a phone, where the Quests panel is behind the dock: one line under the top bar
 * saying the one thing to do now, and a small count that opens the other guilds' lines.
 */
function Compass({ lines }: { lines: readonly CompassLine[] }) {
  const [all, setAll] = useState(false);
  const listId = useId();
  const [main, ...others] = lines;
  if (!main) return null;
  const row = (c: CompassLine) => (
    <Link
      className={`hud__compassline${c.quiet ? ' is-quiet' : ''}`}
      href={c.href}
      style={{ borderLeftColor: c.color }}
    >
      <span className="hud__compassgiver">{c.giver}: </span>
      {c.text}
    </Link>
  );
  return (
    <nav className="hud__compass" aria-label="Next on your road">
      <div className="hud__compassrow">
        {row(main)}
        {others.length > 0 && (
          <button
            type="button"
            className="hud__compassmore"
            aria-expanded={all}
            aria-controls={listId}
            // The count it shows is part of its name (WCAG 2.5.3, label in name).
            aria-label={`${all ? 'Hide' : 'Show'} the other ${others.length} ${others.length === 1 ? 'line' : 'lines'}`}
            onClick={() => setAll((a) => !a)}
          >
            {others.length}
          </button>
        )}
      </div>
      {all && (
        <ul id={listId} className="hud__compassrest">
          {others.map((c) => (
            <li key={c.subject}>{row(c)}</li>
          ))}
        </ul>
      )}
    </nav>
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

function Purse({ state, ...actions }: { state: PlayerState } & HudActions) {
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
  const keeperButton = useRef<HTMLButtonElement>(null);
  const keeperWas = useRef(false);
  const keeperOpen = actions.keeper?.open ?? false;
  useEffect(() => {
    if (keeperWas.current && !keeperOpen) keeperButton.current?.focus();
    keeperWas.current = keeperOpen;
  }, [keeperOpen]);
  const close = (focusBack: boolean) => {
    if (focusBack) goalButton.current?.focus();
    setOpen(false);
  };
  return (
    <div className="hud__purse" ref={purse}>
      <span className="hud__chip" aria-label={`Gold: ${wallet?.gold ?? '…'}`}>
        <CoinIcon />
        {gold?.toLocaleString('en-US') ?? '…'}
      </span>
      <span className="hud__chip" aria-label={`Gems: ${wallet?.gems ?? '…'}`}>
        <GemIcon />
        {gems?.toLocaleString('en-US') ?? '…'}
      </span>
      <span className="hud__chip" aria-label={today ? `Streak: ${days}${held}` : 'Streak: …'}>
        <FlameIcon lit={Boolean(today?.goalReached)} />
        {today ? (
          <>
            {streak}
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
              : `Daily goal: ${today.minutes}/${today.goalMinutes} min`
          }
          aria-expanded={open}
          aria-controls={goalId}
          onClick={() => setOpen((o) => !o)}
        >
          <HourglassIcon filled={today.minutes / today.goalMinutes} />
          {today.goalReached ? (
            'Goal done'
          ) : (
            <>
              {today.minutes}/{today.goalMinutes}
              <span className="hud__unit"> min</span>
            </>
          )}
        </button>
      )}
      <div className="hud__tools">
        {actions.keeper && (
          <>
            <button
              ref={keeperButton}
              type="button"
              className="hud__gear hud__key"
              aria-label="Keeper’s room"
              aria-haspopup="dialog"
              aria-expanded={actions.keeper.open}
              onClick={actions.keeper.onOpen}
            >
              <KeyIcon />
            </button>
            {actions.keeper.open && actions.keeper.sheet}
          </>
        )}
        <Link className="hud__gear" href={SETTINGS_PATH} aria-label="Settings">
          <GearIcon />
        </Link>
      </div>
      {open && today && (
        <Popover id={goalId} title="Daily goal" within={purse} onClose={close}>
          <GoalPanel today={today} onGoalChange={actions.onGoalChange} />
        </Popover>
      )}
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

/** Today's quests and the daily goal bar, in the HUD and on the Notice Board. */
export function QuestTracker({
  today,
  subjects,
  compass,
  contracts = null,
  full = false,
}: {
  today: NonNullable<PlayerState['today']>;
  subjects: readonly SubjectInfo[];
  /** Each guild's compass line, shown in place of its plain line (the-road.md §6). */
  compass?: readonly CompassLine[];
  /** Today's contracts (#46). */
  contracts?: PlayerState['contracts'];
  /** On the Notice Board: every contract, not just how many are done. */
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
        <span className="hud__goalnums">
          {today.goalReached
            ? `Daily goal done! ${today.minutes} min`
            : `Daily goal ${today.minutes} / ${today.goalMinutes} min`}
        </span>
      </div>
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
      {note && (
        <p className="hud__shieldnote">
          <ShieldIcon />
          {note}
        </p>
      )}
      <ul className="hud__questlist">
        {[
          ...todaysQuests(subjects, today.goalMinutes, compass),
          ...contractQuests(subjects, contracts, full),
        ].map((q) => (
          <li key={q.key ?? q.giver}>
            <Link
              className={`hud__quest${q.done ? ' is-done' : ''}${q.quiet ? ' is-quiet' : ''}`}
              href={q.href}
              style={{ borderLeftColor: q.color }}
            >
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
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
