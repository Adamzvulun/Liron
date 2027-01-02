import { useEffect, useId, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { guardPage, guardTap } from './useDialogFocus.ts';
import { poppedFrom } from '../router.ts';
import type { SendChoice } from '../speech.ts';
import { DeleteDialog, type AccountSource } from '../account/DeleteDialog.tsx';
import type { Switcher } from '../auth/accounts.ts';
import { setMovement, useLively, useMovement } from '../city/movement.ts';
import { InviteError, inviteLink, type InviteSource } from '../auth/invites.ts';
import { MIN_PASSWORD, passwordProblem } from '../auth/password.ts';
import { PasswordField } from '../auth/PasswordField.tsx';
import { GUIDEBOOK_PATH } from '../guide/context.ts';
import { NEWS_PATH } from '../news/path.ts';
import { Report } from '../messages/Report.tsx';
import { MAX_NAME_LENGTH } from '../progress/store.ts';
import { sample, setVolume, useVolumes, volumeLocked, type Volume } from '../sound/sound.ts';
import { BackLink } from '../ui/BackLink.tsx';
import { useTitle } from '../useTitle.ts';
import type { SubjectInfo } from '../subject.ts';
import { storiesOn } from './stories.ts';
import { Button } from '../ui/Button.tsx';
import { Panel } from '../ui/Panel.tsx';
import { Anyway } from '../ui/Reload.tsx';
import { intoSight, useSaveFirstInEveryTab } from '../ui/useSaveFirst.ts';
import { wouldLose } from './wouldLose.ts';
import { inTime, type PlayerState } from './player.ts';
import {
  ActionRow,
  Group,
  LinkRow,
  OpenRow,
  PlainRow,
  SliderRow,
  SwitchRow,
} from './SettingsRows.tsx';
import { onScreen } from '../messages/lastPlace.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import './settings.css';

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
  /** May recordings go to Groq (#1791), for every player; absent with no database. */
  recordings?: SendChoice;
  /** Invite links (ADR 0052); shown only to a player who may make them. */
  invites?: InviteSource;
  /** Downloading your data and deleting the account (#500); absent with no database. */
  account?: AccountSource;
  /** Switching to the other account kept on this device (#925); absent with no database. */
  switching?: Switcher;
  /** Switches a subject's story (#1487); resolves false if it couldn't be saved. */
  onSubjectChange?: (subjectId: string, on: boolean) => Promise<boolean>;
}

/** The ways out of this account, which load the page afresh. */
type Way = 'out' | 'switch' | 'add';
/**
 * With something unsaved, in this tab or another (#1376), a way out leaves nothing yet (#1244): `warned` is the one pressed last,
 * whose row says so. A page left behind by another tab holds nothing unsent, so it isn't asked.
 */
function useWayOut(held: boolean) {
  const { unsaved, mayLeave } = useSaveFirstInEveryTab();
  const [asked, setAsked] = useState<Way | null>(null);
  // Looking at the other tabs takes a moment, in which a second tap must not go twice.
  const looking = useRef(false);
  return {
    warned: unsaved && !held ? asked : null,
    /** The sentence under the row pressed. */
    warning: (doing: string) => unsaved && wouldLose(doing, unsaved),
    leave: (way: Way, go: () => void) => {
      if (looking.current) return;
      looking.current = true;
      // Asked only when something would be lost: `unsaved` stays on up to 1 s after a save lands.
      void mayLeave(way === 'out').then((may) => {
        looking.current = false;
        setAsked(may ? null : way);
        if (may) go();
      });
    },
    /**
     * For what else leaves, forgets or deletes an account: nothing while a way out is looking, or
     * a quick second tap lands on the row below (#1425). Not disabled, which would flicker.
     */
    unlessLooking: (run: () => void) => () => {
      if (!looking.current) run();
    },
    /** Takes the warning away: before going on anyway, which may fail and warn again. */
    drop: () => setAsked(null),
  };
}

type WayOut = ReturnType<typeof useWayOut>;

/**
 * Settings, a page of its own (not an overlay on the square, which a phone can't hold): six
 * groups of rows, and a long part opens under its row (ADR 0068). A setting is set here or
 * somewhere else, never in two places.
 */
export function SettingsPage({
  state,
  onNameChange,
  onSignOut,
  onPasswordChange,
  sharing,
  recordings,
  invites,
  account,
  switching,
  subjects = [],
  onSubjectChange,
}: { state: PlayerState; subjects?: readonly SubjectInfo[] } & SettingsActions) {
  // A new screen takes focus, as the place screens do; the gear that opened it is gone.
  const title = useRef<HTMLHeadingElement>(null);
  const storiesHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => onScreen('Settings'), []);
  useEffect(() => {
    // Back from a screen a row here opened: that row again (#1678).
    const row =
      poppedFrom && document.querySelector<HTMLElement>(`.settings a[href="${poppedFrom}"]`);
    if (row) {
      // A frame later: the browser restores the old scroll after React has drawn.
      const frame = requestAnimationFrame(() => {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
        // The key that came back, held or doubled, doesn’t go in again.
        guardPage();
      });
      return () => cancelAnimationFrame(frame);
    }
    // The quests list's link lands on “Your stories” (#1487).
    const to = window.location.hash === '#stories' ? storiesHeading.current : null;
    to?.scrollIntoView();
    (to ?? title.current)?.focus({ preventScroll: !!to });
  }, []);
  useTitle('Settings');
  const name = state.profile?.displayName ?? '';
  // No account action during a switch: a sign-out would not be heard (useAuth), and the rest
  // would act on the account being left (#1111).
  const held = useSyncExternalStore(switching?.watch ?? noWatch, switching?.held ?? notHeld);
  const out = useWayOut(held);
  return (
    <main className="place-screen place-screen--wide" data-ground="wood">
      <BackLink href="/" />
      <MessageIcon />
      <Panel title="Settings" as="h1" titleRef={title} className="settings">
        <div className="settings__columns">
          <div>
            <Group title="You" icon="person">
              <NameRow
                note={state.profile && (name || 'Not set yet')}
                name={name}
                onNameChange={onNameChange}
              />
              {recordings && <RecordingsRow choice={recordings} />}
            </Group>
            {onSubjectChange && (
              <StoriesGroup
                heading={storiesHeading}
                stories={subjects.filter((s) => s.building)}
                off={state.profile?.subjectsOff}
                onSubjectChange={onSubjectChange}
              />
            )}
            <SoundGroup />
            <FriendsGroup sharing={sharing} invites={invites} />
          </div>
          <div>
            <Group title="Help" icon="help">
              <LinkRow
                title="Guidebook"
                note="What everything in the city is for"
                href={GUIDEBOOK_PATH}
              />
              <LinkRow
                title="What’s new"
                note="The latest changes, and what’s planned"
                href={NEWS_PATH}
              />
              <Report />
              <OpenRow title="Credits" note="Where our words come from">
                <Credits />
              </OpenRow>
            </Group>
            <Group title="Account" icon="lock">
              {onPasswordChange && <PasswordRow onPasswordChange={onPasswordChange} held={held} />}
              {switching && <SwitchRows switching={switching} held={held} out={out} />}
              <PlainRow
                title="What Adam, who runs Waymark, can see"
                note="Your name, email, progress, settings, activity and the messages you send Adam, never your notes, recordings or pasted lyrics. Adam can also change your name, your daily goal and the stories you follow, give you gold or gems, and put you back at the start of a subject. Adam can block you from signing in, let you back in, and delete your account."
              />
              {account && <DownloadRow source={account} />}
              <ActionRow
                title="Sign out"
                disabled={held}
                onClick={() => out.leave('out', onSignOut)}
                note={out.warned === 'out' && out.warning('signing out')}
                anyway={
                  out.warned === 'out'
                    ? {
                        label: 'Sign out anyway',
                        onPress: out.unlessLooking(() => {
                          out.drop();
                          onSignOut();
                        }),
                      }
                    : undefined
                }
              />
              {account && <DeleteRow source={account} held={held} out={out} />}
            </Group>
          </div>
        </div>
      </Panel>
    </main>
  );
}

const noWatch = () => () => {};
const notHeld = () => false;

/**
 * A save's failure is kept by its row, which outlives the part under it: closing the row doesn't
 * lose the news. Only the latest try speaks.
 */
function useSaveFailure() {
  const [failed, setFailed] = useState('');
  const latest = useRef(0);
  const attempt = async (save: () => Promise<string>) => {
    const mine = ++latest.current;
    setFailed('');
    const said = await save();
    if (mine === latest.current) setFailed(said);
    return said;
  };
  return { failed, attempt, clear: () => setFailed('') };
}

function NameRow({
  note,
  name,
  onNameChange,
}: {
  note: string | null;
  name: string;
  onNameChange: SettingsActions['onNameChange'];
}) {
  const { failed, attempt, clear } = useSaveFailure();
  const save = async (draft: string) =>
    !(await attempt(async () =>
      (await onNameChange(draft)) ? '' : 'Couldn’t save your name. Try again.',
    ));
  return (
    <OpenRow title="Name" note={note} closedNote={failed}>
      <NameField name={name} failed={failed} onEdit={clear} onNameChange={save} />
    </OpenRow>
  );
}

function PasswordRow({
  onPasswordChange,
  held,
}: {
  held: boolean;
  onPasswordChange: NonNullable<SettingsActions['onPasswordChange']>;
}) {
  const { failed, attempt } = useSaveFailure();
  // Kept here, not in the form, which closing the row throws away.
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const sending = useRef(false);
  const save = async (password: string) => {
    if (held || sending.current) return; // held: a switch is running, however the form was sent
    sending.current = true;
    setState('saving');
    const refused = await attempt(async () => (await onPasswordChange(password)) ?? '');
    sending.current = false;
    setState(refused ? 'idle' : 'saved');
  };
  return (
    <OpenRow
      title="Password"
      closedNote={failed || (state === 'saved' ? PASSWORD_SAVED : '')}
      // Closing a part that has said it starts it over.
      onToggle={(open) => !open && state === 'saved' && setState('idle')}
    >
      <PasswordForm
        held={held}
        failed={failed}
        busy={state === 'saving'}
        saved={state === 'saved'}
        onSave={(password) => void save(password)}
      />
    </OpenRow>
  );
}

const VOLUMES: [Volume, string][] = [
  ['voices', 'Voices'],
  ['tones', 'Morse'],
  ['clicks', 'Clicks and chimes'],
  ['places', 'Sounds of each place'],
];

const RECORDINGS = 'Feedback on what you say';
const RECORDINGS_NOTE =
  'Sends recordings of your words and phrases to Groq, in the US, by itself when you stop. The echo well, the inn and songs are separate, and say so themselves.';

/** The answer about recordings (#1791): on for yes, off for no or not asked. */
function RecordingsRow({ choice }: { choice: SendChoice }) {
  const [on, setOn] = useState<boolean | 'reading' | 'unread'>('reading');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const sending = useRef(false);
  useEffect(() => {
    let live = true;
    choice.read().then(
      (v) => live && setOn(v === true),
      (e: unknown) => {
        console.warn('recordings choice: not read', e);
        if (live) setOn('unread');
      },
    );
    return () => {
      live = false;
    };
  }, [choice]);
  // Not read is said, never shown as off.
  if (typeof on !== 'boolean')
    return (
      <PlainRow
        title={RECORDINGS}
        note={on === 'reading' ? RECORDINGS_NOTE : 'Couldn’t check this. Reload to try again.'}
      />
    );
  const save = async (next: boolean) => {
    try {
      await choice.save(next);
    } catch (e) {
      console.warn('recordings choice: not saved', e);
      // Only the answer may be lost: ask what is held before saying it didn’t save.
      try {
        const held = (await choice.read()) === true;
        setOn(held);
        if (held !== next) setProblem('Couldn’t save that. Try again.');
      } catch (again) {
        console.warn('recordings choice: not read back', again);
        // Never call it off while recordings may be going.
        setOn(true);
        setProblem('Couldn’t check whether that saved, so it may be on. Reload to see.');
      }
    }
  };
  return (
    <SwitchRow
      title={RECORDINGS}
      note={problem || RECORDINGS_NOTE}
      checked={on}
      busy={saving}
      onChange={(next) => {
        if (sending.current) return;
        sending.current = true;
        guardTap();
        setOn(next);
        setSaving(true);
        setProblem('');
        void save(next).then(() => {
          sending.current = false;
          setSaving(false);
        });
      }}
    />
  );
}

/** A switch per hall (#1487); the last one on stays on. */
export function StoriesGroup({
  heading,
  stories,
  off,
  onSubjectChange,
}: {
  heading?: Ref<HTMLHeadingElement>;
  stories: readonly SubjectInfo[];
  /** Undefined until the profile is read: no switch can say how it stands. */
  off: readonly string[] | undefined;
  onSubjectChange: NonNullable<SettingsActions['onSubjectChange']>;
}) {
  const [saving, setSaving] = useState<{ id: string; on: boolean } | null>(null);
  const [failed, setFailed] = useState<{ id: string; on: boolean } | null>(null);
  // One save at a time, so two switches can't both be the other's "last one".
  const sending = useRef(false);
  const followed = storiesOn(stories, off ?? []);
  return (
    <Group title="Your stories" icon="stories" heading={heading}>
      {stories.map((s) => {
        // The profile isn’t read: the halls are named, as the name’s row is, with nothing said.
        if (!off) return <PlainRow key={s.id} title={s.place} note={s.teaches} />;
        const isOn = !off.includes(s.id);
        const stays = isOn && followed.length === 1;
        // Gone by itself if the save lands after all.
        const couldnt = failed?.id === s.id && failed.on !== isOn;
        return (
          <SwitchRow
            key={s.id}
            title={s.place}
            under={s.teaches}
            note={
              couldnt ? 'Couldn’t save that. Try again.' : stays && 'At least one story stays on.'
            }
            checked={saving?.id === s.id ? saving.on : isOn}
            busy={saving?.id === s.id}
            stays={stays}
            held={saving !== null && saving.id !== s.id}
            onChange={(on) => {
              if (sending.current) return;
              sending.current = true;
              // The second of a double tap comes after a quick answer: it presses nothing.
              guardTap();
              setSaving({ id: s.id, on });
              setFailed(null);
              void onSubjectChange(s.id, on).then((ok) => {
                sending.current = false;
                setSaving(null);
                if (!ok) setFailed({ id: s.id, on });
              });
            }}
          />
        );
      })}
    </Group>
  );
}

/** The volumes (#1531) and the square's movement (#1042), kept on this device. */
function SoundGroup() {
  const volumes = useVolumes();
  const [locked] = useState(volumeLocked);
  const movement = useMovement();
  const lively = useLively();
  return (
    <Group title={lively ? 'Sound and movement' : 'Sound'} icon="sound">
      {VOLUMES.map(([kind, title]) =>
        kind === 'voices' && locked ? (
          <div key={kind} className="settings__row settings__note">
            Voices: use your phone’s volume buttons.
          </div>
        ) : (
          <SliderRow
            key={kind}
            title={title}
            note={
              !volumes[kind] && (kind === 'voices' || kind === 'tones') && 'Lessons will be silent.'
            }
            value={volumes[kind]}
            onChange={(v) => setVolume(kind, v)}
            onRelease={() => sample(kind)}
          />
        ),
      )}
      {/* Only where there is movement to stop: not on touch or with reduced motion. */}
      {lively && (
        <SwitchRow
          title="Movement on the square"
          note="Smoke and lamplight, on a computer."
          checked={movement}
          onChange={setMovement}
        />
      )}
    </Group>
  );
}

/** Sharing, for a player with a friend, and inviting, for one who may; with neither, nothing. */
function FriendsGroup({ sharing, invites }: Pick<SettingsActions, 'sharing' | 'invites'>) {
  const [share, setShare] = useState<{ friends: boolean; on: boolean } | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [mayInvite, setMayInvite] = useState(false);
  const writes = useRef({ taps: 0, open: 0, wanted: false, doubt: false });
  /** Shows what a read found. Not known is shown on: never call a player private who may not be. */
  const show = (read: { on: boolean } | null | 'late') => {
    const held = read && read !== 'late' ? read.on : null;
    setShare((s) => s && { ...s, on: held ?? true });
    if (held === null)
      setProblem('Couldn’t check whether that saved, so you may be sharing. Reload to see.');
    else setProblem(held === writes.current.wanted ? '' : 'Couldn’t save that. Try again.');
  };
  useEffect(() => {
    let live = true;
    void sharing?.load().then((s) => live && setShare(s));
    return () => {
      live = false;
    };
  }, [sharing]);
  useEffect(() => {
    let live = true;
    void invites
      ?.canInvite()
      .then((yes) => live && setMayInvite(yes))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [invites]);
  const shares = sharing && share?.friends;
  if (!shares && !mayInvite) return null;
  return (
    <Group title="Friends" icon="friends">
      {shares && (
        <SwitchRow
          title="Share my milestones"
          note={
            problem ||
            'Ranks, trials, achievements and long streaks, on the Notice Board. Off removes them all.'
          }
          checked={share.on}
          busy={saving}
          onChange={(on) => {
            const w = writes.current;
            w.taps++;
            w.wanted = on;
            if (w.open++) w.doubt = true;
            setShare({ ...share, on });
            setProblem('');
            setSaving(true);
            const write = sharing.set(on);
            // A write given up on can still land, even over a newer one: once all are in, ask again.
            void write.then(async () => {
              if (--w.open || !w.doubt) return;
              w.doubt = false;
              const tap = w.taps;
              const read = await inTime(sharing.load());
              if (tap === w.taps) show(read);
            });
            void inTime(write).then(async (ok) => {
              if (ok === 'late') w.doubt = true;
              // Only the answer may be lost: ask what is held before saying it didn't save.
              if (ok !== true) show(ok === 'late' ? ok : await inTime(sharing.load()));
              setSaving(false);
            });
          }}
        />
      )}
      {invites && mayInvite && (
        <OpenRow title="Invite a friend" note="A link that works once, for 7 days">
          <Invite source={invites} />
        </OpenRow>
      )}
    </Group>
  );
}

/**
 * Switching accounts (#925): the other account kept here, one tap away, or a way to keep this one
 * and sign in to another.
 */
function SwitchRows({ switching, held, out }: { switching: Switcher; held: boolean; out: WayOut }) {
  // Read as it is now: another tab can change what is kept while this screen is open.
  const other = useSyncExternalStore(switching.watch, () => switching.other()?.name ?? null);
  const kept = other !== null;
  // Held by the switcher, not here: it is still said when Settings is left and opened again.
  const note = useSyncExternalStore(switching.watch, switching.said);
  const [busy, setBusy] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [gone, setGone] = useState(0);
  // The row that was pressed is gone: the keyboard goes on from the one in its place.
  useEffect(() => {
    if (gone) rows.current?.querySelector('button')?.focus();
  }, [gone]);
  const go = (run: () => Promise<string | null>) => {
    if (busy || held) return;
    setBusy(true);
    void run().then((m) => {
      if (m === null) return; // the page is reloading: the button stays off
      setBusy(false);
      if (kept && !switching.other()) setGone((n) => n + 1);
    });
  };
  const switchNow = () => go(switching.switchTo);
  const addNow = () => go(switching.addAnother);
  // A failure may stand below the fold of a phone, so bring it into sight.
  // A frame later: a word already waiting as the page opens must come after the title takes the
  // focus, which scrolls back up to it.
  useEffect(() => {
    if (!note) return;
    const frame = requestAnimationFrame(() => rows.current?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [note]);
  return (
    <div ref={rows}>
      {kept ? (
        <>
          <ActionRow
            title={`Switch to ${other || 'the other account'}`}
            note={
              busy || held
                ? 'Switching…'
                : (out.warned === 'switch' && out.warning('switching')) ||
                  note ||
                  'This account stays signed in here until you sign out of it'
            }
            busy={busy || held}
            onClick={() => out.leave('switch', switchNow)}
            anyway={
              out.warned === 'switch'
                ? {
                    label: 'Switch anyway',
                    onPress: out.unlessLooking(() => {
                      out.drop();
                      switchNow();
                    }),
                  }
                : undefined
            }
          />
          <ActionRow
            title={`Forget ${other || 'the other account'}`}
            note="Takes it off this device"
            disabled={held}
            onClick={out.unlessLooking(() => {
              out.drop();
              switching.forget();
              setGone((n) => n + 1);
            })}
          />
        </>
      ) : (
        <OpenRow
          title="Another account"
          note={held ? 'Switching…' : note || 'Sign in to a second one on this device'}
        >
          <p className="panel__note">This account stays signed in. Switch between the two here.</p>
          <Button
            kind="plain"
            ref={addButton}
            busy={busy || held}
            onClick={() => out.leave('add', addNow)}
          >
            Sign in to another account
          </Button>
          {/* There before its words, so they are read out as they come. */}
          <p className="panel__note" role="status">
            {out.warned === 'add' && out.warning('switching')}
          </p>
          {out.warned === 'add' && (
            <div className="settings__anyway" ref={intoSight}>
              <Anyway
                back={addButton}
                onPress={out.unlessLooking(() => {
                  out.drop();
                  addNow();
                })}
              >
                Go on anyway
              </Anyway>
            </div>
          )}
        </OpenRow>
      )}
    </div>
  );
}

/** Your data to keep (#500). */
function DownloadRow({ source }: { source: AccountSource }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setNote('Saving…');
    setBusy(true);
    const ok = await source.download();
    setBusy(false);
    setNote(ok ? 'Saved to your downloads.' : 'Couldn’t save it. Try again.');
  };
  return (
    <ActionRow
      title="Download my data"
      note={note || 'One file with your progress, reviews, room, notes and messages, yours to keep'}
      busy={busy}
      onClick={() => void download()}
    />
  );
}

/** Deleting the account (#500), which is final: the dialog asks for the password and a word. */
function DeleteRow({ source, held, out }: { source: AccountSource; held: boolean; out: WayOut }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <ActionRow
        title="Delete my account"
        danger
        disabled={held}
        onClick={out.unlessLooking(() => setAsking(true))}
      />
      {asking && <DeleteDialog source={source} onClose={() => setAsking(false)} />}
    </>
  );
}

/** Settings' credits (#780): Maknuune's CC BY-SA 4.0 asks for the source, the license and the changes. */
function Credits() {
  return (
    <>
      <p className="panel__note">
        The Arabic word path after chapter 114 uses{' '}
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
      <p className="panel__note">
        The fonts are Rakkas, Alegreya Sans, Noto Naskh Arabic and Noto Sans Hebrew, under the SIL
        Open Font License.
      </p>
    </>
  );
}

/**
 * "Invite a friend" (ADR 0052): a link that makes one account, shown only to an inviter. Share
 * opens the phone's own share sheet (WhatsApp, Messages…); Copy link works everywhere.
 */
function Invite({ source }: { source: InviteSource }) {
  const [ready, setReady] = useState(true);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    void source
      .ready()
      .then((yes) => live && setReady(yes))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [source]);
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
    <>
      {!ready && (
        <p className="panel__note">
          Invite links aren’t set up on this site yet: its server needs the Supabase secret key
          (docs/process/FRIENDS.md).
        </p>
      )}
      {ready && <p className="panel__note">Whoever joins with it becomes your friend.</p>}
      {link && (
        <input
          className="panel__input settings__link"
          type="text"
          readOnly
          aria-label="Invite link"
          value={link}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="settings__buttons">
        {link && typeof navigator.share === 'function' && (
          <Button kind="plain" onClick={() => void share()}>
            Share
          </Button>
        )}
        {link && (
          <Button kind="plain" onClick={() => void copy()}>
            Copy link
          </Button>
        )}
        {ready && (
          <Button
            kind="plain"
            busy={busy}
            // One link a press (#1458): a held Enter repeats after the answer is in, and so may a
            // double tap’s second.
            onKeyDown={(e) => e.repeat && e.key === 'Enter' && e.preventDefault()}
            onClick={() => {
              guardTap();
              void create();
            }}
          >
            {busy ? 'Creating…' : link ? 'Create another link' : 'Create invite link'}
          </Button>
        )}
      </div>
      {status && (
        <p className="panel__note" role="status">
          {status}
        </p>
      )}
    </>
  );
}

/** For what stands where the button just pressed was: the keyboard goes on from there. */
const takeFocus = (e: HTMLElement | null) => e?.focus();

const PASSWORD_SAVED = 'Password changed. Use it next time you sign in.';

/** Changing the password (#324). Opening the row again starts over. */
function PasswordForm({
  failed,
  held,
  busy,
  saved,
  onSave,
}: {
  held: boolean;
  failed: string;
  busy: boolean;
  saved: boolean;
  onSave: (password: string) => void;
}) {
  const hintId = useId();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [status, setStatus] = useState('');
  if (saved) {
    return (
      <p className="panel__note settings__done" tabIndex={-1} ref={takeFocus}>
        {PASSWORD_SAVED}
      </p>
    );
  }
  const save = () => {
    if (busy) return;
    const problem = passwordProblem(password, again);
    setStatus(problem ?? '');
    if (!problem) onSave(password);
  };
  return (
    <form
      className="settings__form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <PasswordField
        label="New password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        describedBy={hintId}
        value={password}
        onChange={setPassword}
        className="settings__field"
      />
      <span id={hintId} className="panel__note">
        At least {MIN_PASSWORD} characters.
      </span>
      <PasswordField
        label="Confirm password"
        autoComplete="new-password"
        value={again}
        onChange={setAgain}
        className="settings__field"
      />
      <Button type="submit" kind="plain" busy={busy || held}>
        {busy ? 'Saving…' : 'Save new password'}
      </Button>
      <span className="panel__note" role="status">
        {status || failed}
      </span>
    </form>
  );
}

function NameField({
  name,
  failed,
  onEdit,
  onNameChange,
}: {
  name: string;
  failed: string;
  onEdit: () => void;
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
    setStatus((await onNameChange(draft)) ? 'Saved' : '');
  };
  return (
    <form
      className="settings__form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label className="settings__field">
        Your name
        <input
          className="panel__input"
          value={draft}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="nickname"
          onChange={(e) => {
            setDraft(e.target.value);
            setTyped(true);
            setStatus('');
            onEdit();
          }}
          onBlur={() => void save()}
        />
      </label>
      <span className="panel__note">Shown beside your portrait.</span>
      <span className="panel__note" role="status">
        {failed || status}
      </span>
    </form>
  );
}
