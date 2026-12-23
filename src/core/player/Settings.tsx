import { lazy, Suspense, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { PlaceBoundary } from '../ErrorBoundary.tsx';
import { Link } from '../Link.tsx';
import { BackLink } from '../ui/BackLink.tsx';
import { GUIDEBOOK_PATH } from '../guide/context.ts';
import { MAX_NAME_LENGTH } from '../progress/store.ts';
import type { PlayerState } from './player.ts';
import { serviceLines, type ServicesSource } from '../services.ts';
import { MIN_PASSWORD, passwordProblem } from '../auth/password.ts';
import { PasswordField } from '../auth/PasswordField.tsx';
import { InviteError, inviteLink, type InviteSource } from '../auth/invites.ts';
import type { Switcher } from '../auth/accounts.ts';
import type { AccountSource } from '../account/DangerZone.tsx';
import { setSound, useSoundSettings } from '../sound/sound.ts';
import './settings.css';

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

export interface SettingsActions {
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

/** Settings, a page of its own (not an overlay on the square, which a phone can't hold): who you are, and signing out. */
export function SettingsPage({ state, ...actions }: { state: PlayerState } & SettingsActions) {
  // A new screen takes focus, as the place screens do; the gear that opened it is gone.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <main className="place-screen" data-ground="cobble">
      <BackLink href="/">← Back to the square</BackLink>
      <h1 className="place-screen__title" tabIndex={-1} ref={title}>
        Settings
      </h1>
      <div className="hud__panel hud__page" role="group" aria-label="Settings">
        <SettingsPanel state={state} {...actions} />
      </div>
    </main>
  );
}

function SettingsPanel({
  state,
  onNameChange,
  onSignOut,
  services,
  onPasswordChange,
  sharing,
  invites,
  account,
  switching,
}: { state: PlayerState } & SettingsActions) {
  // Sign out pressed during a switch would be ignored (useAuth), so it waits, as the rest does.
  const held = useSyncExternalStore(switching?.watch ?? noWatch, switching?.held ?? (() => false));
  return (
    <>
      <section className="hud__section" aria-label="Profile">
        <NameField name={state.profile?.displayName ?? ''} onNameChange={onNameChange} />
      </section>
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
        {onPasswordChange && <PasswordRows onPasswordChange={onPasswordChange} held={held} />}
        {switching && <SwitchRows switching={switching} held={held} />}
        <button type="button" className="hud__signout" disabled={held} onClick={onSignOut}>
          Sign out
        </button>
      </section>
      {account && (
        <PlaceBoundary what="This part">
          <Suspense fallback={null}>
            <DangerZone source={account} held={held} />
          </Suspense>
        </PlaceBoundary>
      )}
    </>
  );
}

const noWatch = () => () => {};

/** Settings' "Switch to …" (#925): the other account kept here, or a way to keep this one and sign in to another. */
function SwitchRows({ switching, held }: { switching: Switcher; held: boolean }) {
  // Read as it is now: another tab can change what is kept while this screen is open.
  const other = useSyncExternalStore(switching.watch, () => switching.other()?.name ?? null);
  const kept = other !== null;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = (run: () => Promise<string | null>) => {
    if (busy || held) return;
    setBusy(true);
    setNote('');
    void run().then((m) => {
      if (m === null) return; // the page is reloading: the button stays off
      setBusy(false);
      setNote(m);
    });
  };
  return (
    <div className="hud__switch-account">
      <button
        type="button"
        className="hud__switchbutton"
        // Not `disabled`, which would drop the focus of whoever just pressed it.
        aria-disabled={busy || held}
        onClick={() => go(kept ? switching.switchTo : switching.addAnother)}
      >
        {kept ? `Switch to ${other || 'the other account'}` : 'Sign in to another account'}
      </button>
      <p className="hud__switchnote" role="status">
        {held
          ? 'Switching…'
          : note ||
            (kept
              ? 'This account stays signed in here until you sign out of it.'
              : 'This account stays signed in on this device. Sign in to the other one, then switch between them here.')}
      </p>
      {kept && (
        <button
          type="button"
          className="hud__textbutton"
          disabled={held}
          onClick={() => {
            switching.forget();
            setNote('');
          }}
        >
          Forget {other || 'this account'}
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
  held,
}: {
  held: boolean;
  onPasswordChange: NonNullable<SettingsActions['onPasswordChange']>;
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
          disabled={held}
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
        <button type="submit" className="hud__textbutton" disabled={busy || held}>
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
  onNameChange: SettingsActions['onNameChange'];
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
