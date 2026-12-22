import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from 'react';
import { useTitle } from '../useTitle.ts';
import { Avatar } from '../avatar/Avatar.tsx';
import { DEFAULT_LOOK, type Look } from '../avatar/looks.ts';
import { PlaceBoundary } from '../ErrorBoundary.tsx';
import { Link } from '../Link.tsx';
import { BackLink } from '../ui/BackLink.tsx';
import { GUIDEBOOK_PATH } from '../guide/context.ts';
import { SETTINGS_PATH } from './path.ts';
import { DAILY_GOAL_CHOICES, levelProgress, titleForLevel } from '../progress/economy.ts';
import { MAX_NAME_LENGTH } from '../progress/store.ts';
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
import { serviceLines, type ServicesSource } from '../services.ts';
import { MIN_PASSWORD, passwordProblem } from '../auth/password.ts';
import { PasswordField } from '../auth/PasswordField.tsx';
import { InviteError, inviteLink, type InviteSource } from '../auth/invites.ts';
import type { Switcher } from '../auth/accounts.ts';
import type { AccountSource } from '../account/DangerZone.tsx';
import { setSound, useSoundSettings } from '../sound/sound.ts';
import { useCountUp } from './useCountUp.ts';
import './player.css';

const DangerZone = lazy(() =>
  import('../account/DangerZone.tsx').then((m) => ({ default: m.DangerZone })),
);

/** Settings' sharing switch: shown only to a player with a friend (fellowship-build.md §6, 9). */
export interface SharingSource {
  /** Whether the player has a friend, and whether they share; null if it couldn't be read. */
  load: () => Promise<{ friends: boolean; on: boolean } | null>;
  /** Resolves false if it couldn't be saved. */
  set: (on: boolean) => Promise<boolean>;
}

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
  /** Saves the player's name; resolves false if it couldn't be saved. */
  onNameChange: (name: string) => Promise<boolean>;
  onSignOut: () => void;
  /** Changes the password; resolves to null when saved, or what to tell the player. */
  onPasswordChange?: (password: string) => Promise<string | null>;
  /** Sharing your milestones with friends (task 3.3); absent with no database. */
  sharing?: SharingSource;
  /** Which AI services this site has switched on (#316); absent where there is no server. */
  services?: ServicesSource;
  /** Invite links (ADR 0052); shown only to a player who may make them. */
  invites?: InviteSource;
  /** Downloading your data and deleting the account (#500); absent with no database. */
  account?: AccountSource;
  /** Switching to the other account kept on this device (#925); absent with no database. */
  switching?: Switcher;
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
        look={profile?.avatar ?? DEFAULT_LOOK}
        loaded={Boolean(wallet)}
      />
      <div className="hud__banner" aria-hidden="true">
        Waymark
      </div>
      <Purse state={state} {...actions} />
      {compass && compass.length > 0 && <Compass lines={compass} />}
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
  look,
  loaded,
}: {
  xp?: number;
  name: string;
  /** The title worn (#177); '' shows the level's title. */
  title: string;
  look: Look;
  loaded: boolean;
}) {
  const { level, into, needed } = levelProgress(xp ?? 0);
  const pct = Math.round((into / needed) * 100);
  return (
    <div className="hud__player">
      <Portrait look={look} />
      <div className="hud__plate">
        <div className="hud__who">
          {name && <span className="hud__name">{name}</span>}
          <span className="hud__title">{title || titleForLevel(level)}</span>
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

/** Settings, a page of its own (not an overlay on the square, which a phone can't hold): who you are, your daily goal, and signing out. */
export function SettingsPage({ state, ...actions }: { state: PlayerState } & HudActions) {
  const [goalOpen, setGoalOpen] = useState(false);
  // A new screen takes focus, as the place screens do; the gear that opened it is gone.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  useTitle('Settings');
  return (
    <main className="place-screen" data-ground="cobble">
      <BackLink href="/">← Back to the square</BackLink>
      <h1 className="place-screen__title" tabIndex={-1} ref={title}>
        Settings
      </h1>
      <div className="hud__panel hud__page" role="group" aria-label="Settings">
        <SettingsPanel state={state} {...actions} onEditGoal={() => setGoalOpen((o) => !o)} />
        {goalOpen && state.today && (
          <section className="hud__section" role="group" aria-label="Daily goal editor">
            <GoalPanel today={state.today} onGoalChange={actions.onGoalChange} />
          </section>
        )}
      </div>
    </main>
  );
}

function SettingsPanel({
  state,
  onNameChange,
  onSignOut,
  onEditGoal,
  services,
  onPasswordChange,
  sharing,
  invites,
  account,
  switching,
}: { state: PlayerState; onEditGoal: () => void } & HudActions) {
  return (
    <>
      <section className="hud__section" aria-label="Profile">
        <NameField name={state.profile?.displayName ?? ''} onNameChange={onNameChange} />
      </section>
      {state.today && (
        <section className="hud__section hud__goalrow" aria-label="Daily goal">
          <span className="hud__rowlabel">Daily goal</span>
          <span className="hud__rowvalue">{state.today.goalMinutes} minutes a day</span>
          <button type="button" className="hud__textbutton" onClick={onEditGoal}>
            Change
          </button>
        </section>
      )}
      <section className="hud__section hud__goalrow" aria-label="Guidebook">
        <span className="hud__rowlabel">Guidebook</span>
        <span className="hud__rowvalue">What everything in the city is for</span>
        <Link className="hud__textbutton hud__guidebook" href={GUIDEBOOK_PATH}>
          Open
        </Link>
      </section>
      <SoundRows />
      {sharing && <SharingRow source={sharing} />}
      {invites && <InviteRows source={invites} />}
      {services && <ServicesRows source={services} />}
      <CreditsRows />
      <section className="hud__section" aria-label="Account">
        {onPasswordChange && <PasswordRows onPasswordChange={onPasswordChange} />}
        {switching && <SwitchRows switching={switching} />}
        <button type="button" className="hud__signout" onClick={onSignOut}>
          Sign out
        </button>
      </section>
      {account && (
        <PlaceBoundary what="This part">
          <Suspense fallback={null}>
            <DangerZone source={account} />
          </Suspense>
        </PlaceBoundary>
      )}
    </>
  );
}

/** Settings' "Switch to …" (#925): the other account kept here, or a way to keep this one and sign in to another. */
function SwitchRows({ switching }: { switching: Switcher }) {
  const [other, setOther] = useState(switching.other());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = (run: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setNote('');
    void run().then((m) => {
      if (m === null) return; // the page is reloading: the button stays off
      setBusy(false);
      setNote(m);
      setOther(switching.other());
    });
  };
  return (
    <div className="hud__switch-account">
      <button
        type="button"
        className="hud__switchbutton"
        disabled={busy}
        onClick={() => go(other ? switching.switchTo : switching.addAnother)}
      >
        {other ? `Switch to ${other.name || 'the other account'}` : 'Sign in to another account'}
      </button>
      <p className="hud__switchnote" role="status">
        {note ||
          (other
            ? 'This account stays signed in here until you sign out of it.'
            : 'This account stays signed in on this device. Sign in to the other one, then switch between them here.')}
      </p>
      {other && (
        <button
          type="button"
          className="hud__textbutton"
          onClick={() => {
            switching.forget();
            setOther(null);
            setNote('');
          }}
        >
          Forget {other.name || 'this account'}
        </button>
      )}
    </div>
  );
}

/** Settings' credits (#780): Maknuune's CC BY-SA 4.0 asks for the source, the license and the changes. */
function CreditsRows() {
  return (
    <section className="hud__section" aria-labelledby="hud-credits">
      <h2 id="hud-credits" className="hud__rowlabel hud__serviceshead">
        Credits
      </h2>
      <p className="hud__service">
        The Arabic word path after chapter 113 uses{' '}
        <a
          href="https://sites.google.com/nyu.edu/palestine-lexicon"
          target="_blank"
          rel="noopener noreferrer"
        >
          Maknuune
        </a>
        , an open dictionary of Palestinian Arabic by Dibas, Khairallah, Habash, Sadi, Sairafy,
        Sarabta and Ardah (WANLP 2022), under{' '}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY-SA 4.0
        </a>
        : filtered, ranked and reformatted (the ranking counts words in the Levanti dataset), and
        read by a made voice.
      </p>
      <p className="hud__service">
        The fonts are Rakkas, Cinzel, Alegreya Sans, Noto Naskh Arabic and Noto Sans Hebrew, under
        the SIL Open Font License.
      </p>
    </section>
  );
}

/** The city's sound switches (task 4.6), kept on this device. Lessons keep their own sound. */
function SoundRows() {
  const sound = useSoundSettings();
  return (
    <section className="hud__section" aria-labelledby="hud-sound">
      <h2 id="hud-sound" className="hud__rowlabel hud__serviceshead">
        Sound
      </h2>
      <label className="hud__switch">
        <input
          type="checkbox"
          role="switch"
          checked={sound.effects}
          onChange={(e) => setSound({ effects: e.target.checked })}
        />
        Clicks and chimes
      </label>
      <label className="hud__switch">
        <input
          type="checkbox"
          role="switch"
          checked={sound.ambient}
          onChange={(e) => setSound({ ambient: e.target.checked })}
        />
        Sounds of each place
      </label>
      <p className="hud__switchnote">Lessons play their own sound either way.</p>
    </section>
  );
}

/** "Share my milestones with friends" (task 3.3): only for a player who has a friend. */
function SharingRow({ source }: { source: SharingSource }) {
  const [state, setState] = useState<{ friends: boolean; on: boolean } | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => {
    let live = true;
    void source.load().then((s) => live && setState(s));
    return () => {
      live = false;
    };
  }, [source]);
  if (!state?.friends) return null;
  return (
    <section className="hud__section" aria-labelledby="hud-sharing">
      <h2 id="hud-sharing" className="hud__rowlabel hud__serviceshead">
        Fellowship
      </h2>
      <label className="hud__switch">
        <input
          type="checkbox"
          role="switch"
          checked={state.on}
          onChange={(e) => {
            const on = e.target.checked;
            setState({ ...state, on });
            setNote('');
            void source.set(on).then((ok) => {
              if (ok) return;
              setState({ ...state, on: !on });
              setNote('Couldn’t save that. Try again.');
            });
          }}
        />
        Share my milestones with friends
      </label>
      <p className="hud__switchnote" role="status">
        {note ||
          'Ranks, trials, achievements and long streaks, on the Notice Board. Switching off removes what you already shared.'}
      </p>
    </section>
  );
}

/**
 * Which of the site's AI services are switched on (#316), so a player knows before walking to
 * a station that can't answer. Asked when Settings opens.
 */
function ServicesRows({ source }: { source: ServicesSource }) {
  const [lines, setLines] = useState<ReturnType<typeof serviceLines> | null | 'failed'>(null);
  useEffect(() => {
    let live = true;
    void source().then((s) => live && setLines(s ? serviceLines(s) : 'failed'));
    return () => {
      live = false;
    };
  }, [source]);
  return (
    <section className="hud__section" aria-labelledby="hud-services">
      <h2 id="hud-services" className="hud__rowlabel hud__serviceshead">
        Services
      </h2>
      {lines === null && <p className="hud__service">Checking…</p>}
      {lines === 'failed' && <p className="hud__service">Couldn’t check right now.</p>}
      {Array.isArray(lines) && (
        <ul className="hud__services">
          {lines.map((l) => (
            <li key={l.name} className="hud__service">
              {l.name}:{' '}
              <strong className={l.ready ? 'is-ready' : undefined}>
                {l.ready ? 'ready' : 'not set up on this site'}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * "Invite a friend" (ADR 0052): a link that makes one account, shown only to an inviter. Share
 * opens the phone's own share sheet (WhatsApp, Messages…); Copy link works everywhere.
 */
function InviteRows({ source }: { source: InviteSource }) {
  const [allowed, setAllowed] = useState(false);
  const [ready, setReady] = useState(true);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    void source
      .canInvite()
      .then((yes) => live && setAllowed(yes))
      .catch(() => {});
    void source
      .ready()
      .then((yes) => live && setReady(yes))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [source]);
  if (!allowed) return null;
  const create = async () => {
    setBusy(true);
    setStatus('');
    try {
      setLink(inviteLink(window.location.origin, await source.make()));
    } catch (e) {
      setStatus(
        e instanceof InviteError && e.reason === 'full'
          ? 'You have 20 open invite links. Wait for some to be used or to expire.'
          : 'Couldn’t create a link. Try again.',
      );
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Link copied.');
    } catch {
      setStatus('Couldn’t copy. Select the link and copy it.');
    }
  };
  const share = async () => {
    if (!link) return;
    try {
      // Many apps (WhatsApp among them) drop the title, so the words go in the text too.
      await navigator.share({ title: 'Join me on Waymark', text: 'Join me on Waymark', url: link });
    } catch (e) {
      // Closing the share sheet is not a problem; anything else is worth a word.
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setStatus('Couldn’t share. Use Copy link.');
    }
  };
  return (
    <section className="hud__section" aria-labelledby="hud-invite">
      <h2 id="hud-invite" className="hud__rowlabel">
        Invite a friend
      </h2>
      {!ready && (
        <p className="hud__fieldhint">
          Invite links aren’t set up on this site yet: its server needs the Supabase secret key
          (docs/process/FRIENDS.md).
        </p>
      )}
      {ready && (
        <p className="hud__fieldhint">
          Each link creates one account and works for 7 days. Whoever joins with it becomes your
          friend.
        </p>
      )}
      {link && (
        <input
          className="hud__invitelink"
          type="text"
          readOnly
          aria-label="Invite link"
          value={link}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="hud__passwordbuttons">
        {link && typeof navigator.share === 'function' && (
          <button type="button" className="hud__textbutton" onClick={() => void share()}>
            Share
          </button>
        )}
        {link && (
          <button type="button" className="hud__textbutton" onClick={() => void copy()}>
            Copy link
          </button>
        )}
        {ready && (
          <button
            type="button"
            className="hud__textbutton"
            disabled={busy}
            onClick={() => void create()}
          >
            {busy ? 'Creating…' : link ? 'Create another link' : 'Create invite link'}
          </button>
        )}
      </div>
      {status && (
        <p className="hud__fieldstatus" role="status">
          {status}
        </p>
      )}
    </section>
  );
}

/** "Change password" (#324): closed until asked for, so the panel stays short. */
function PasswordRows({
  onPasswordChange,
}: {
  onPasswordChange: NonNullable<HudActions['onPasswordChange']>;
}) {
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  if (!open) {
    return (
      <>
        <button
          type="button"
          className="hud__textbutton hud__password"
          onClick={() => setOpen(true)}
        >
          Change password
        </button>
        {status && (
          <p className="hud__fieldstatus" role="status">
            {status}
          </p>
        )}
      </>
    );
  }
  const save = async () => {
    const problem = passwordProblem(password, again);
    if (problem) {
      setStatus(problem);
      return;
    }
    setBusy(true);
    setStatus('');
    const refused = await onPasswordChange(password);
    setBusy(false);
    if (refused) {
      setStatus(refused);
      return;
    }
    setPassword('');
    setAgain('');
    setOpen(false);
    setStatus('Password changed. Use it next time you sign in.');
  };
  return (
    <form
      className="hud__field hud__passwordform"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <PasswordField
        label="New password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        describedBy={hintId}
        value={password}
        onChange={setPassword}
        className=""
        inputClassName=""
      />
      <span id={hintId} className="hud__fieldhint">
        At least {MIN_PASSWORD} characters.
      </span>
      <PasswordField
        label="Confirm password"
        autoComplete="new-password"
        value={again}
        onChange={setAgain}
        className=""
        inputClassName=""
      />
      <div className="hud__passwordbuttons">
        <button type="submit" className="hud__textbutton" disabled={busy}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
        <button
          type="button"
          className="hud__textbutton"
          onClick={() => {
            setOpen(false);
            setStatus('');
          }}
        >
          Cancel
        </button>
      </div>
      <span className="hud__fieldstatus" role="status">
        {status}
      </span>
    </form>
  );
}

function NameField({
  name,
  onNameChange,
}: {
  name: string;
  onNameChange: HudActions['onNameChange'];
}) {
  const [draft, setDraft] = useState(name);
  const [status, setStatus] = useState('');
  // Settings can open before the profile loads: until the player types, the field follows the
  // name, and leaving it untouched saves nothing (it saved '' over the name, review 2026-11-19).
  const [typed, setTyped] = useState(false);
  const [shown, setShown] = useState(name);
  if (name !== shown) {
    setShown(name);
    if (!typed) setDraft(name);
  }
  const save = async () => {
    if (!typed || draft.trim() === name) return;
    setStatus((await onNameChange(draft)) ? 'Saved' : 'Couldn’t save your name. Try again.');
  };
  return (
    <form
      className="hud__field"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>
        Your name
        <input
          value={draft}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          onChange={(e) => {
            setDraft(e.target.value);
            setTyped(true);
            setStatus('');
          }}
          onBlur={() => void save()}
        />
      </label>
      <span className="hud__fieldhint">Shown beside your portrait.</span>
      <span className="hud__fieldstatus" role="status">
        {status}
      </span>
    </form>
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
