import { LookContext } from './avatar/lookContext.ts';
import { DEFAULT_LOOK } from './avatar/looks.ts';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { subjects } from '../subjects/index.ts';
import { GOODBYE_KEY } from './account/goodbye.ts';
import { isPageAccount, ownSession, pageOwner } from './auth/pageAccount.ts';
import { forgetLinkError } from './auth/linkError.ts';
import { PageNotice } from './auth/PageNotice.tsx';
import { inviteCode, supabaseInvites } from './auth/invites.ts';
import { PlacePicture } from './places/PlacePicture.tsx';
import { missingConfig, supabase, waitingLink } from './auth/supabase.ts';
import { useAuth } from './auth/useAuth.ts';
import { passwordRefused } from './auth/password.ts';
import { City } from './city/City.tsx';
import { fetchPicturesWhenIdle } from './places/pictures.ts';
import { placeAt, residentsOf, type PlaceId } from './city/layout.ts';
import type { Rounds } from './fellowship/Arena.tsx';
import { PlaceScreen } from './city/PlaceScreen.tsx';
import { onScreen } from './messages/lastPlace.ts';
import { MessageForm } from './messages/MessageForm.tsx';
import { MessageIcon } from './messages/MessageIcon.tsx';
import { ErrorBoundary, PlaceBoundary, QuietBoundary } from './ErrorBoundary.tsx';
import { Link } from './Link.tsx';
import { lazyAgain } from './lazyAgain.tsx';
import { loadAgain } from './loadAgain.ts';
import { navigate, useHistoryState, usePath } from './router.ts';
import { chestShelf } from './player/chests.ts';
import { GoalReached } from './player/GoalReached.tsx';
import { Announcement } from './city/Announcement.tsx';
import { Hud, QuestTracker } from './player/Hud.tsx';
import { SquareNext } from './player/SquareNext.tsx';
import { isOff, roadsOn, roundsOff, useStoriesOn } from './player/stories.ts';
import { FollowContext } from './hall/follow.ts';
import { DiceContext, type DiceApi } from './dice/api.ts';
import { NumberTellers } from './numbers.ts';
import { LevelUp } from './player/LevelUp.tsx';
import { createPlayer, usePlayer, type Player } from './player/player.ts';
import {
  cityErrands,
  nextBuilding,
  useCompass,
  type CompassLine,
  type CompassSources,
} from './player/compass.ts';
import {
  milestoneDue,
  offersCheck,
  milestoneErrand,
  offeredOn,
  rememberOffered,
} from './milestone/milestone.ts';
import { loadLedger, type LedgerSources } from './player/ledger.ts';
import { firstPageClosed, firstPageDue } from './player/firstPage.ts';
import { ADMIN_PATH } from './admin/path.ts';
import { guardButtons } from './player/useDialogFocus.ts';
import { levelOf, openRoom } from './admin/room.ts';
import { SETTINGS_PATH } from './player/path.ts';
import { NEWS_PATH } from './news/path.ts';
import { adminPart } from './admin/adminPart.ts';
import { KeeperSheet } from './admin/KeeperSheet.tsx';
import { useAdminListed } from './admin/keeper.ts';
import { GUIDEBOOK_PATH, GuideContext } from './guide/context.ts';
import { isForRoom, isInside, nextIntroduction } from './guide/introductions.ts';
import { GUIDE_IDS, guideSeen } from './guide/seen.ts';
import { useSpokenThisVisit, whoSpeaks } from './guide/voice.ts';
import { localDay } from './road/road.ts';
import { eventOn } from './events.ts';
import { stepWatcher } from './player/stepsDone.ts';
import { subjectApi } from './progress/subjectApi.ts';
import { roundWaits } from './progress/unsavedStore.ts';
import { supabaseStore } from './progress/supabaseStore.ts';
import { savesFirst } from './home/savesFirst.ts';
import { savePassword, signedInId, signOutHere, switcher } from './auth/accounts.ts';
import { browserPackStore, cachedContent } from './content/packCache.ts';
import { privatePackVersion, supabaseContent } from './content/privateContent.ts';
import { functionPartner } from './partner.ts';
import { useTitle } from './useTitle.ts';
import { supabaseFellowship, type FriendCard } from './fellowship/fellowship.ts';
import { lazySampleStore, samplesFor, watchSamples } from './fellowship/samples.ts';
import { supabaseChallenges } from './fellowship/challenges.ts';
import { giftProblem, supabaseTogether } from './fellowship/together.ts';
import { laterLive, laterWire } from './fellowship/liveLinks.ts';
import type { Giving } from './fellowship/GiftOffer.tsx';
import type { Layout, RoomId } from './home/layout.ts';
import { functionServices } from './services.ts';
import { fetchPlaceCodeWhenQuiet, views } from './placeCode.ts';
import { ASSUMED_FACTS, readFacts, RoadFactsContext, type RoadFacts } from './road/facts.ts';
import { functionSpeech, supabaseSendChoice } from './speech.ts';
import { armSound, cue, setAmbient } from './sound/sound.ts';
import { PlaceWait } from './ui/PlaceWait.tsx';
import { Reload } from './ui/Reload.tsx';
import './App.css';

// Signed out, or choosing a password: most visits need none of these screens (#991).
type GateScreens = typeof import('./auth/AuthScreens.tsx');
let gateScreens: GateScreens | null = null;
let gateLoad: Promise<GateScreens> | null = null;
// Asked for once: a second import() would pass over styles the first one failed to fetch.
const loadGateScreens = () =>
  (gateLoad ??= import('./auth/AuthScreens.tsx').then((loaded) => (gateScreens = loaded)));
/** public/first.js found nobody signed in, and is fetching them already: have them ready for the form. */
const nobodyIn = document.querySelector('link[data-sign-in]') !== null;
if (nobodyIn) loadGateScreens().catch(() => {});

const Welcome = lazy(() => import('./guide/Welcome.tsx').then((m) => ({ default: m.Welcome })));
const PlaceCard = lazy(() => import('./guide/Welcome.tsx').then((m) => ({ default: m.PlaceCard })));
// The pages behind an ErrorBoundary: asked for again after a lost connection (#1414).
const guidebookPart = loadAgain(() => import('./guide/Guidebook.tsx'), true);
const Guidebook = lazyAgain(() => guidebookPart().then((m) => m.Guidebook));
// With what its last rows call (#500): your data as a file, and deleting the account.
const settingsPart = loadAgain(() => import('./player/Settings.tsx'), true);
const accountPart = loadAgain(() => import('./account/account.ts'));
const SettingsPage = lazyAgain(() =>
  Promise.all([settingsPart(), accountPart()]).then(([m, a]) => {
    const account = supabase ? a.supabaseAccount(supabase) : undefined;
    return (props: Parameters<typeof m.SettingsPage>[0]) => (
      <m.SettingsPage account={account} {...props} />
    );
  }),
);
const newsPart = loadAgain(() => import('./news/WhatsNew.tsx'), true);
const WhatsNew = lazyAgain(() => newsPart().then((m) => m.WhatsNew));
const Admin = lazyAgain(() => adminPart().then((m) => m.Admin));
const Introduce = lazy(() => import('./guide/Welcome.tsx').then((m) => ({ default: m.Introduce })));
const FirstPage = lazy(() =>
  import('./player/FirstPage.tsx').then((m) => ({ default: m.FirstPage })),
);
const Wardrobe = lazy(() => views().then((m) => ({ default: m.Wardrobe })));
const AchievementWall = lazy(() => views().then((m) => ({ default: m.AchievementWall })));
const Market = lazy(() => views().then((m) => ({ default: m.Market })));
const Ledger = lazy(() => views().then((m) => ({ default: m.Ledger })));
const MilestoneCheck = lazy(() => views().then((m) => ({ default: m.MilestoneCheck })));
const Fellowship = lazy(() => views().then((m) => ({ default: m.Fellowship })));
const FriendHouse = lazy(() => views().then((m) => ({ default: m.FriendHouse })));
const PartyFeed = lazy(() => views().then((m) => ({ default: m.PartyFeed })));
const BetCard = lazy(() => views().then((m) => ({ default: m.BetCard })));
const ChestShelf = lazy(() => views().then((m) => ({ default: m.ChestShelf })));
const CornerHouse = lazy(() => views().then((m) => ({ default: m.CornerHouse })));
const MarketBackdrop = lazy(() => views().then((m) => ({ default: m.MarketBackdrop })));
const BoardBackdrop = lazy(() => views().then((m) => ({ default: m.BoardBackdrop })));
const TogetherQuest = lazy(() => views().then((m) => ({ default: m.TogetherQuest })));
const WeeklyLeague = lazy(() => views().then((m) => ({ default: m.WeeklyLeague })));
const Arena = lazy(() => views().then((m) => ({ default: m.Arena })));
const ArenaBackdrop = lazy(() => views().then((m) => ({ default: m.ArenaBackdrop })));

// The signed-in player. Subjects' APIs report awards to it (ADR 0019, 0020).
const store = supabase ? supabaseStore(supabase) : null;

/** Private content from Supabase, kept in the browser between visits (#124). */
const contentOf = (client: NonNullable<typeof supabase>) =>
  cachedContent(
    supabaseContent(client),
    (subject, source) => privatePackVersion(client, subject, source),
    browserPackStore,
  );

/** The current learner's access token, for our own functions; null for another account's. */
const accessToken = (client: NonNullable<typeof supabase>) => async () =>
  (await ownSession(client))?.access_token ?? null;

/** The "understood" check (ADR 0014), signed in as the current learner. */
const speechOf = (client: NonNullable<typeof supabase>) => functionSpeech(accessToken(client));

/** May recordings go to Groq (#1791): read and saved for Say it and for Settings. */
const sendChoice = supabase ? supabaseSendChoice(supabase) : undefined;

/** The AI partner (E15, ADR 0036), signed in as the current learner. */
const partnerOf = (client: NonNullable<typeof supabase>) =>
  functionPartner(accessToken(client), undefined, async () => (await services?.())?.voice === true);

/** What's switched on (#316), asked as the current learner, once per page. */
const services = supabase ? functionServices(accessToken(supabase)) : undefined;
/** Invite links, for an inviter's Settings (ADR 0052). */
const invites = supabase ? supabaseInvites(supabase) : undefined;
/**
 * What a road depends on (road/facts.ts): the database says whether this account may read the
 * deck (ADR 0050), and the site whether Sit and talk is switched on (#316). Asked once a page.
 */
const factsOf = (client: NonNullable<typeof supabase>) =>
  readFacts({
    licensee: async () => {
      const { data, error } = await client.rpc('is_content_licensee');
      if (error) throw error;
      return data === true;
    },
    talk: async () => (await services?.())?.talk ?? null,
  });
const roadFacts = supabase ? factsOf(supabase) : undefined;
/** The keeper's sample friends (#1216): each source is wrapped; for everyone else it's unchanged. */
const samples = samplesFor(supabase);
/** The player's own records, with the keeper's samples when they are on (#1216, #1249). */
const mine = store ? lazySampleStore(store, samples.on) : null;
const player: Player | null = mine ? createPlayer(mine) : null;
/** Friends (task 3.1): through the database's Fellowship functions only. */
const fellowship = supabase ? samples.fellowship(supabaseFellowship(supabase)) : null;
/** Settings' sharing switch (task 3.3). */
/** Challenges between friends (task 3.4): scores come from saved sessions only. */
const challenges =
  supabase && fellowship
    ? samples.challenges(
        supabaseChallenges(supabase, () =>
          fellowship
            .cards()
            .then((cards) => cards.filter((c) => !c.me).map((c) => ({ id: c.id, name: c.name }))),
        ),
      )
    : null;

/** The wire (task 3.6): live Morse between two friends, over a private Realtime channel. */
const wire =
  supabase && fellowship
    ? samples.wire(
        laterWire(supabase, () =>
          fellowship
            .cards()
            .then((cards) => cards.filter((c) => !c.me).map((c) => ({ id: c.id, name: c.name }))),
        ),
      )
    : null;

/** Visiting together, live (task 9.1): friends in one house see each other walk. */
const live = supabase && fellowship ? samples.live(laterLive(supabase)) : undefined;
/** You and your friends, for whoever comes by your house. */
const company = fellowship ? () => fellowship.cards() : undefined;

/** Fellowship quests and gifts (task 3.5): counted, paid and given by the database. */
const together = supabase && fellowship ? samples.together(supabaseTogether(supabase)) : null;
const readGifts = together ? () => together.gifts() : undefined;
const rooms = savesFirst();
/**
 * Your House's saved rooms; null, as for a player who never decorated (and a roof never opened),
 * without a store.
 */
const readHome = (where: RoomId) => rooms.read(() => mine?.home(where) ?? null);
const readHeld = () => store?.homeHeld() ?? Promise.resolve([]);
/** What may be placed in a room: what is owned, and the keeper's samples when they are on. */
const forRooms = ({ owned, sample }: { owned: string[]; sample?: { home: string[] } }) =>
  sample ? [...owned, ...sample.home] : owned;
/** Which of those are samples, to mark: one a chest has since given is owned. */
const marksFor = ({ owned, sample }: { owned: string[]; sample?: { home: string[] } }) =>
  sample?.home.filter((id) => !owned.includes(id));
const readNotes = fellowship ? () => fellowship.notes() : undefined;
// No store, no player, no house.
const saveHome = mine
  ? (layout: Layout, where: RoomId) => rooms.save(() => mine.saveHome(layout, where))
  : undefined;

const sharing = fellowship
  ? {
      load: () =>
        Promise.all([fellowship.cards(), fellowship.sharing()]).then(
          ([cards, on]) => ({ friends: cards.some((c) => !c.me), on }),
          () => null,
        ),
      set: (on: boolean) =>
        fellowship.setSharing(on).then(
          () => true,
          () => false,
        ),
    }
  : undefined;
/** Each guild's building, for the party feed's lines: `morse` → "the Signal Tower". */
const PLACES = new Map(subjects.map((s) => [s.id, `the ${s.place}`]));
/** A friend's house: /house/visit/<their id> (task 3.2). */
const VISIT = /^\/house\/visit\/([0-9a-f-]{36})\/?$/i;
/** The Arena beyond the square (task 3.4): challenges between friends. */
const ARENA = /^\/arena\/?$/;
/** Every guild's challenge rounds: whether each is open to the player, and if not why (#1170). */
const challengeRounds = async (): Promise<Rounds> => {
  const each = await Promise.all(
    subjects.map(async (s) =>
      Object.entries((await s.challenges?.(await apis.get(s.id)?.peek())) ?? {}).map(
        ([kind, locked]) => [kind, { locked, place: s.place }] as const,
      ),
    ),
  );
  return Object.fromEntries(each.flat());
};

/** Settings' Password row (#324): null when saved, else what to tell the player. */
const changePassword = async (password: string): Promise<string | null> => {
  if (!supabase) return passwordRefused(undefined);
  try {
    const { error } = await savePassword(supabase, password);
    return error ? passwordRefused(error.code) : null;
  } catch {
    return passwordRefused(undefined);
  }
};

/** Each subject's API, bound to its id and reporting awards to the player. */
const apis = new Map(
  store && player
    ? subjects.map(
        (s) =>
          [
            s.id,
            subjectApi(
              s,
              store,
              player.applyAward,
              supabase ? contentOf(supabase) : null,
              supabase ? speechOf(supabase) : null,
              supabase ? partnerOf(supabase) : null,
              challenges ?? undefined,
              wire ?? undefined,
              sendChoice,
              player.tellContracts,
              player.finishPairs,
            ),
          ] as const,
      )
    : [],
);

/** The dice table’s way to the game (#1964): the purse follows only when the screen says. */
const diceApi: DiceApi | null =
  store && player
    ? {
        async open() {
          const [table, wallet] = await Promise.all([store.myDice(), store.wallet()]);
          this.known = true;
          return { table, gold: wallet.gold };
        },
        throw: store.throwDice,
        show: (gold) => player.purse()(gold),
      }
    : null;

/** The subjects that say numbers, for the screens that hear them (#1964). */
const tellers = subjects.flatMap((s) => {
  const { numbers } = s;
  const api = apis.get(s.id);
  return numbers && api ? [{ id: s.id, name: s.teaches, load: () => numbers(api) }] : [];
});

/** The guilds whose road moved since the square was last shown (task 4.6). */
const stepsDone = stepWatcher();

/** Where the ledger in Your House reads from (docs/game/ledger.md). */
const ledgerSources: LedgerSources = {
  loadState: (id) => compassSources.loadState(id),
  due: (id) => compassSources.due(id),
  cards: (id) => store?.cardSummary(id) ?? Promise.resolve([]),
  reviewsSince: (id, since) => store?.reviewsSince(id, since) ?? Promise.resolve([]),
  activity: () => store?.activity() ?? Promise.resolve([]),
  milestones: () => store?.milestoneChecks() ?? Promise.resolve([]),
};

/** The same list while the roads are still being read, so no effect runs again for it. */
const NO_LINES: readonly CompassLine[] = [];

/** What the compass asks about each subject (docs/game/the-road.md §6). */
const compassSources: CompassSources = {
  loadState: (id) => apis.get(id)?.peek() ?? Promise.resolve(null),
  due: async (id) => (await apis.get(id)?.dueItems())?.length ?? 0,
  practiced: () => store?.practiced() ?? Promise.resolve([]),
  ...(roadFacts && { facts: roadFacts }),
};

export function App() {
  if (!supabase)
    return (
      <AtTheGate>
        {({ NotConfiguredScreen }) => <NotConfiguredScreen missing={missingConfig} />}
      </AtTheGate>
    );
  return waitingLink ? <LinkGate /> : <AuthGate />;
}

/** An emailed link for another account, not taken in until it is known to lose nothing (#1431). */
function LinkGate() {
  const [open, setOpen] = useState(false);
  const onOpen = useCallback(() => setOpen(true), []);
  if (open) return <AuthGate />;
  return (
    <AtTheGate>
      {({ WaitingLinkScreen }) => (
        <WaitingLinkScreen link={waitingLink} wait={<LoadingScene />} onOpen={onOpen} />
      )}
    </AtTheGate>
  );
}

/** An invite link's code, read once as the page opens (ADR 0052). */
const invite = inviteCode(window.location.pathname, window.location.hash);
/** Set when an account was just deleted (#500): read once, so an invite link or a reload wins. */
const goodbye = (() => {
  try {
    const seen = sessionStorage.getItem(GOODBYE_KEY) !== null;
    sessionStorage.removeItem(GOODBYE_KEY);
    return seen;
  } catch {
    return false; // storage blocked: no goodbye page, but the app still opens
  }
})();
// Signed in already, the link leads to the square.
const leaveJoin = () => {
  if (/^\/(join|login)\/?$/.test(window.location.pathname))
    window.history.replaceState(null, '', '/');
};

/**
 * Signed out and arriving at the bare address: the landing page is the front door (ADR 0060).
 * A hash on `/` is Supabase's answer to a reset link (an expired one says `#error=…`): it needs the gate.
 * `public/first.js` mirrors this rule (and the goodbye check) to redirect before the bundle (#748).
 */
const toLanding = () =>
  !invite && !goodbye && window.location.pathname === '/' && !window.location.hash;

function LoadingScene() {
  return (
    // Words only: a kept login is read at once, so a picture here would load and hardly ever show.
    <div className="app__loading">
      <p className="wood-board app__loading-words" role="status">
        Opening the gates…
      </p>
    </div>
  );
}

/**
 * The sign-in screens, once their code is here. Not `lazy`: React keeps a Suspense fallback up for
 * 300 ms at least, and the form would come that much later (measured in #991).
 */
function AtTheGate({ children }: { children: (screens: GateScreens) => ReactNode }) {
  const [screens, setScreens] = useState(gateScreens);
  useEffect(() => {
    if (screens) return;
    loadGateScreens().then(setScreens, (e: unknown) =>
      setScreens(() => {
        throw e; // while drawing, so the error page shows
      }),
    );
  }, [screens]);
  return screens ? children(screens) : <LoadingScene />;
}

/** How long a page that is leaving waits for the trip to `/`, before it offers sign-in itself. */
const LEAVING_MS = 10_000;

function AuthGate() {
  const [auth, passwordChosen] = useAuth();
  // 'in': this page has had an account, so signed out it is on its way to `/`, where loading the
  // sign-in screens would be dropped and reload the page over the trip (#1445). 'stayed': the
  // trip didn't happen, so it offers sign-in here, also at `/`.
  const [account, setAccount] = useState<'none' | 'in' | 'stayed'>('none');
  if (account !== 'in' && (auth.status === 'signedIn' || auth.status === 'setPassword'))
    setAccount('in');
  // Leaving an account, however it happens (the button, an expired login, another tab), starts
  // the page afresh: the subjects' unsaved progress and in-memory deck and the player's purse
  // are per account and mustn't reach the next one to sign in here. Signed out, the kept deck
  // is wiped too, also on a fresh page, so a write that landed after a wipe goes as well
  // (review, 2026-11-15; #124, ADR 0023).
  const was = useRef(auth.status);
  useEffect(() => {
    const before = was.current;
    was.current = auth.status;
    if (auth.status !== 'signedOut') return;
    forgetLinkError(); // nobody was signed in: the sign-in page is what this link opened
    const wiped = browserPackStore.clear().catch(() => {});
    if (before === 'signedIn' || before === 'setPassword') {
      void wiped.then(() => window.location.assign('/'));
      // Offline or stopped, the trip may never happen.
      const stayed = setTimeout(() => setAccount('stayed'), LEAVING_MS);
      return () => clearTimeout(stayed);
    } else if (toLanding()) {
      // After the wipe: leaving the page would cut the clearing short.
      void wiped.then(() => window.location.replace('/welcome/'));
    }
  }, [auth.status]);
  switch (auth.status) {
    case 'loading':
      // Usually gone before it shows; on a slow line, a word instead of an empty screen.
      return <LoadingScene />;
    case 'signedOut':
      if (account === 'in' || (account === 'none' && toLanding())) return <LoadingScene />;
      return (
        <AtTheGate>
          {({ GoodbyeScreen, JoinScreen, LoginScreen }) => {
            if (invite && window.location.pathname !== '/') return <JoinScreen code={invite} />;
            return goodbye ? (
              <GoodbyeScreen onDone={() => window.location.assign('/')} />
            ) : (
              <LoginScreen />
            );
          }}
        </AtTheGate>
      );
    case 'setPassword':
      return (
        <AtTheGate>
          {({ SetPasswordScreen }) => (
            <SetPasswordScreen email={auth.session.user.email} onDone={passwordChosen} />
          )}
        </AtTheGate>
      );
    case 'signedIn':
      leaveJoin();
      return (
        player && (
          <>
            <PageNotice />
            <Lobby player={player} userId={auth.session.user.id} />
            {/* Last, so it is the dialog on top (useDialogFocus). */}
            <MessageForm />
          </>
        )
      );
  }
}

// The city square (E4) with the HUD on top, or the screen of the place you entered (#25).
function Lobby({ player, userId }: { player: Player; userId: string }) {
  const state = usePlayer(player);
  const myName = state.profile?.displayName ?? '';
  const switching = useMemo(
    () =>
      supabase
        ? switcher(
            supabase,
            userId,
            () => myName,
            () => browserPackStore.clear(),
            (to) => window.location.assign(to),
          )
        : undefined,
    [userId, myName],
  );
  const path = usePath();
  // Asked once a session (ADR 0067); /admin opens the sheet for a listed account only.
  const listed = useAdminListed(supabase);
  const keeperOpen = levelOf(useHistoryState(), path) > 0 && listed === true;
  const [facts, setFacts] = useState<RoadFacts>(ASSUMED_FACTS);
  // Again on each move: a kept answer comes back at once, and one the site couldn't give is
  // asked once more (road/facts.ts).
  useEffect(() => {
    let live = true;
    void roadFacts?.().then((f) => live && setFacts(f));
    return () => {
      live = false;
    };
  }, [path]);
  // A new reader when the samples are switched, so a room left open is read again (#1249).
  const sampled = !!state.profile?.sample;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `sampled` only asks for a new read
  const readRoom = useCallback((where: RoomId) => readHome(where), [sampled]);
  // Both at once (#137): the player keeps the contracts' purse, which is never older. Again when
  // you come back to the tab on a new day, so the top bar doesn't show yesterday's goal and
  // contracts after midnight (review, 2026-11-15).
  useEffect(() => {
    const load = () => void Promise.all([player.load(), player.loadContracts()]);
    let day = new Date().toDateString();
    load();
    const unwatch = watchSamples(() => {
      load();
      if (player.getSnapshot().achievements) void player.loadAchievements();
    });
    const back = () => {
      if (document.visibilityState !== 'visible' || new Date().toDateString() === day) return;
      day = new Date().toDateString();
      load();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      unwatch();
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, [player]);
  // The bet is read only where it is shown: as the board opens, and there after each save or day
  // that `today` brings. A win is told by the save itself (`betPaid`).
  const atBoard = path === '/notice-board';
  const loaded = state.today;
  useEffect(() => {
    if (atBoard && loaded) void player.loadBet();
  }, [player, loaded, atBoard]);
  // Forgotten on the way out, so that a return reads it like a first visit.
  useEffect(() => (atBoard ? () => player.leaveBet() : undefined), [player, atBoard]);
  const moved = useRef(false);
  useEffect(() => {
    // Again on every move: a session in a hall may have finished one.
    if (moved.current) void player.loadContracts();
    moved.current = true;
  }, [player, path]);
  const today = state.today?.day;
  // The subjects whose story is on (#1487): what asks for the player reads this, what was earned
  // (names, hall signs, the chest shelf, the Arena's locks) the full list.
  const off = state.profile?.subjectsOff;
  const on = useStoriesOn(subjects, off);
  // Bumped when a milestone check is saved, so the ledger reads its new point.
  const [checked, setChecked] = useState(0);
  const readLedger = useCallback(
    () => loadLedger(subjects, ledgerSources, today ?? localDay()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `checked` only asks for a new read
    [today, checked],
  );
  const saveCheck = useCallback(
    async (subject: string, answers: number[], probe: number | null) => {
      await store?.saveMilestoneCheck(subject, answers, probe);
      setChecked((n) => n + 1);
      void player.loadContracts(); // the first check gives a chest: bring the shelf up to date
    },
    [player],
  );
  // The compass offers the check once (then not for 7 days), 28 days after the last one.
  const [offerCheck, setOfferCheck] = useState(false);
  useEffect(() => {
    if (!today || !store) return;
    void Promise.all([store.milestoneChecks(), store.activity()]).then(
      ([done, days]) => {
        const anchor = done.at(-1)?.day ?? days[0]?.day ?? null;
        if (!milestoneDue({ today, anchor, offeredOn: offeredOn() })) return;
        setOfferCheck(true);
      },
      () => undefined,
    );
  }, [today]);
  const place = placeAt(path);
  // The world event on the player's day, if any (task 4.4).
  const event = eventOn(today);
  // The city's sounds (task 4.6): armed once, and the bed follows the player; halls have none.
  useEffect(() => armSound(), []);
  const resident = place ? residentsOf(subjects).get(place) : undefined;
  useEffect(() => {
    const bed = place === 'tower' || place === 'caravanserai' || resident ? null : place;
    setAmbient(place ? (bed ?? null) : path === '/' ? 'square' : null);
  }, [place, resident, path]);
  const openChest = useCallback(
    async (id: string) => {
      const c = await player.openChest(id);
      if (c) cue('reward');
      return c;
    },
    [player],
  );
  const buy = useCallback(
    async (id: string) => {
      const why = await player.buy(id);
      if (why === null) cue('reward');
      return why;
    },
    [player],
  );
  const buyChest = useCallback(
    async (kind: string) => {
      const got = await player.buyChest(kind);
      // Only for a chest added: another press of the same try may have had the answer.
      if (got && typeof got !== 'string') cue('reward');
      return got;
    },
    [player],
  );
  const openRoof = useCallback(async () => {
    const why = await player.openRoof();
    if (why === null) cue('reward');
    return why;
  }, [player]);
  // Read again on every move, so coming back from a hall shows the step just done.
  const unpaid = state.contracts?.contracts.flatMap((c) => (c.paid || !c.subject ? [] : c.subject));
  const read = useCompass(subjects, compassSources, state.today?.day, unpaid ?? [], path, on);
  const roads = useMemo(() => (read ? roadsOn(read, on) : NO_LINES), [read, on]);
  const roadsFailed =
    read !== null && roads.length === 0 && !!on?.some((s) => s.road && s.building);
  // Once it shows, not again for 7 days.
  const offering = offersCheck(offerCheck, roads);
  useEffect(() => {
    if (offering && today) rememberOffered(today);
  }, [offering, today]);
  // Unopened chests, once the wallet and profile are read.
  const chests = state.wallet && state.profile ? state.chests.length : null;
  // The guilds' lines, then the city's own errands (the-road.md §7).
  const compass = [
    ...roads,
    ...(chests === null ? [] : cityErrands({ chests })),
    ...(offering ? [milestoneErrand()] : []),
  ];
  // On the square with the roads read, the code of the place the road points to is asked for once
  // all is quiet (#137).
  const pointed = path === '/' && read ? compass[0]?.href : undefined;
  useEffect(() => (pointed ? fetchPlaceCodeWhenQuiet(pointed, subjects) : undefined), [pointed]);
  // Back on the square after a step: that guild's building lights up, with a bell (task 4.6).
  const [lit, setLit] = useState<PlaceId[]>([]);
  useEffect(() => {
    if (path !== '/') {
      // Out of the square the lamps go out, so they can light again on the way back.
      const out = setTimeout(() => setLit([]), 0);
      return () => clearTimeout(out);
    }
    const moved = stepsDone(roads).flatMap((id) => {
      const building = subjects.find((s) => s.id === id)?.building;
      return building ? [building] : [];
    });
    if (moved.length === 0) return;
    cue('step');
    // After the square's first paint, so the lamps visibly light. Not cancelled when the roads are
    // read again: the step is told only once. Leaving sets its own timer later, so it wins.
    setTimeout(() => setLit(moved), 0);
  }, [path, roads]);
  // Lit for 2 s, however often the roads are read meanwhile.
  useEffect(() => {
    if (lit.length === 0) return;
    const off = setTimeout(() => setLit([]), 2000);
    return () => clearTimeout(off);
  }, [lit]);
  // Away from the square, its picture is asked for once the page is idle, so the way back is
  // quick (the speed budget's "back from a hall").
  const away = path !== '/';
  useEffect(() => (away ? fetchPicturesWhenIdle(['square']) : undefined), [away]);
  // Friends in the square (task 3.3): read once the square is up, so they never slow its first
  // paint (task 1.7's budget), and again on each return to the square.
  const [friends, setFriends] = useState<FriendCard[]>([]);
  useEffect(() => {
    if (path !== '/' || !fellowship) return;
    let live = true;
    const later = setTimeout(() => {
      fellowship.cards().then(
        (cards) => live && setFriends(cards.filter((c) => !c.me)),
        () => undefined,
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(later);
    };
  }, [path]);
  // Gifts in the Market (task 3.5): the friends to give to, read on arrival there.
  const [giftFriends, setGiftFriends] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (place !== 'market' || !fellowship) return;
    let live = true;
    fellowship.cards().then(
      (cards) =>
        live && setGiftFriends(cards.filter((c) => !c.me).map((c) => ({ id: c.id, name: c.name }))),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [place]);
  const giving: Giving | null = together && {
    friends: giftFriends,
    give: (friend, item) => {
      const show = player.purse();
      return together.give(friend.id, item).then(
        (gold) => {
          show(gold);
          return null;
        },
        async (e: unknown) => {
          // Show the purse and the stall as they are before another try (#1305, #1418).
          return giftProblem(e, friend.name, !!(await player.reread()));
        },
      );
    },
  };
  // The first page (§8): for a player with no step done anywhere, until closed on this device.
  const [closed, setClosed] = useState(() => firstPageClosed(userId));
  const welcome = firstPageDue(closed, off, roads);
  // Nour's welcome (the-guide.md §3.2, #409): after the first step, or after "Look around the
  // square first", once, on any device (guide_seen on the account).
  const profile = state.profile;
  const seen = useMemo(
    () =>
      profile &&
      guideSeen({ saved: profile.guideSeen, owned: profile.owned, avatar: profile.avatar }),
    [profile],
  );
  // First-visit cards in places and halls read it from here (§3.4, #411).
  const memory = useMemo(
    () => seen && { userId, seen, mark: (id: string) => void player.markGuideSeen([id]) },
    [userId, seen, player],
  );
  // While the records are unread Nour waits to be asked: what she points at isn’t there.
  const unread = state.error !== null;
  const welcomeDue = Boolean(
    !unread && seen && !seen.has(GUIDE_IDS.welcome) && (closed || roads.some((r) => r.started)),
  );
  // One voice at a time (the-guide.md R9, #408): a celebration, then the first page, then the
  // guide, which speaks only on the square and waits a visit once something else has spoken.
  const onSquare = path === '/';
  // Then one place at a time (§3.3, #410): the first whose moment has come wears the new mark,
  // and Nour says one line about it, at most once a visit (Got it, or the welcome, hushes Nour
  // until the player leaves the square).
  const intro =
    !unread && seen && state.wallet && state.profile
      ? nextIntroduction(
          {
            gold: state.wallet.gold,
            owned: state.profile.owned.length,
            forRoom: state.profile.owned.filter(isForRoom).length,
            friends: friends.length,
            rounds: !roundsOff(subjects, on),
            roads: roads.map((r) => ({
              hall: placeAt(r.href.split('?')[0] ?? ''),
              done: r.done ?? 0,
            })),
          },
          seen,
        )
      : null;
  const [hushed, setHushed] = useState(false);
  // Tapping Nour (#406): their line again, or, with nothing new to say, the Guidebook (#412),
  // whose "Show me around again" brings the welcome back.
  const [asked, setAsked] = useState<'line' | 'welcome' | null>(null);
  if (!onSquare && (hushed || asked)) {
    setHushed(false);
    setAsked(null);
  }
  // Going in introduces the place (R8): the one pending as the player arrived, so a place isn't
  // counted for the next introduction that comes due while they're inside.
  // A page opened straight into a place counts once the player's records have loaded.
  const known = Boolean(seen && state.wallet && state.profile);
  const [arrival, setArrival] = useState({ path, intro, known });
  if (arrival.path !== path || (known && !arrival.known)) setArrival({ path, intro, known });
  const entered = arrival.intro && isInside(arrival.intro, path) ? arrival.intro.id : null;
  useEffect(() => {
    if (entered) void player.markGuideSeen([entered]);
  }, [entered, player]);
  const wanting = {
    celebration: Boolean(state.levelUp ?? state.goalReached),
    firstPage: welcome,
    guide: welcomeDue || asked !== null || (intro !== null && !hushed),
    onSquare,
    asked: asked !== null,
  };
  const spokenThisVisit = useSpokenThisVisit(
    onSquare,
    whoSpeaks({ ...wanting, spokenThisVisit: false }),
  );
  const voice = whoSpeaks({ ...wanting, spokenThisVisit });
  // One at a time: the level-up first, then the daily goal. Every page that shows it returns
  // `<>{page}{celebrations}</>`, so it stays mounted when the page changes under it: a copy
  // mounted anew loses a press already begun.
  const celebrations = state.levelUp ? (
    <LevelUp award={state.levelUp} onDone={player.dismissLevelUp} />
  ) : (
    state.goalReached && <GoalReached day={state.goalReached} onDone={player.dismissGoal} />
  );
  const visiting = VISIT.exec(path)?.[1];
  if (visiting && fellowship) {
    return (
      <>
        {/* A friend's house and the Arena load their code too (review, 2026-11-19). */}
        <PlaceBoundary key={visiting} back>
          <Suspense
            fallback={
              <PlaceWait of="code" className="place__loading">
                Knocking at the door…
              </PlaceWait>
            }
          >
            <FriendHouse
              id={visiting}
              source={fellowship}
              look={state.profile?.avatar}
              live={live}
            />
          </Suspense>
        </PlaceBoundary>
        {celebrations}
      </>
    );
  }
  if (ARENA.test(path) && challenges) {
    return (
      <>
        <PlaceScreen place="arena" wide>
          <GuideContext.Provider value={memory}>
            <QuietBoundary>
              <Suspense fallback={null}>
                <PlaceCard place="arena" />
              </Suspense>
            </QuietBoundary>
          </GuideContext.Provider>
          <PlaceBoundary key="arena">
            <Suspense
              fallback={
                <PlaceWait of="code" className="place__loading">
                  Opening the gates…
                </PlaceWait>
              }
            >
              <ArenaBackdrop />
              {/* Not before the choice is read: an empty board would send to an off hall. */}
              {on || state.error ? (
                <Arena
                  source={challenges}
                  today={today ?? localDay()}
                  rounds={challengeRounds}
                  off={roundsOff(subjects, on)}
                />
              ) : (
                <PlaceWait of="answer" className="place__loading">
                  Opening the gates…
                </PlaceWait>
              )}
            </Suspense>
          </PlaceBoundary>
        </PlaceScreen>
        {celebrations}
      </>
    );
  }
  /** What opens over a room of Your House. */
  const housePanels = (profile: NonNullable<typeof state.profile>) => ({
    wardrobe: (
      <Wardrobe
        look={profile.avatar}
        owned={profile.owned}
        samples={profile.sample?.gear}
        name={profile.displayName}
        onSave={player.setAvatar}
      />
    ),
    ledger: today && (
      <Ledger
        onLoad={readLedger}
        // Every road: the ledger keeps what was earned in a story that is off.
        roads={read ?? NO_LINES}
        check={
          <Suspense fallback={null}>
            <MilestoneCheck
              subjects={subjects.flatMap((info) => {
                const api = apis.get(info.id);
                const started = roads.find((r) => r.subject === info.id)?.started;
                return info.milestone && api && started ? [{ info, api }] : [];
              })}
              onSave={saveCheck}
            />
          </Suspense>
        }
      />
    ),
    trophies: (
      <AchievementWall
        mine={state.achievements}
        title={profile.title}
        onLoad={player.loadAchievements}
        onWear={player.setTitle}
      />
    ),
    fellowship: fellowship && (
      <Fellowship
        source={fellowship}
        gifts={readGifts}
        today={today}
        named={profile.displayName.trim() !== ''}
      />
    ),
  });
  const unreadRecords = (className: string) => (
    <p className={className} role="alert">
      Your records couldn’t be read. Check your connection. <Reload />
    </p>
  );
  // Your House, seen from the corner (#1015). Until the records are in, and if they can't be read
  // at all, the place screen below stands: it has the heading and the way back.
  if (place === 'house' && state.profile) {
    return (
      <>
        <PlaceBoundary key="house" back>
          <Suspense
            fallback={
              <PlaceWait of="code" className="place__loading">
                Opening the doors…
              </PlaceWait>
            }
          >
            <GuideContext.Provider value={memory}>
              <CornerHouse
                onSave={saveHome}
                notice={
                  <>
                    {state.error && unreadRecords('place__loading corner__failed')}
                    <QuietBoundary>
                      <Suspense fallback={null}>
                        <PlaceCard place="house" />
                      </Suspense>
                    </QuietBoundary>
                  </>
                }
                gems={state.wallet?.gems ?? null}
                onOpenRoof={store ? openRoof : undefined}
                live={live}
                company={company}
                onLoad={readRoom}
                look={state.profile.avatar}
                panels={housePanels(state.profile)}
                owned={forRooms(state.profile)}
                samples={marksFor(state.profile)}
                onHeld={readHeld}
                onNotes={readNotes}
                onTrophies={player.loadAchievements}
                trophies={state.achievements?.achievements.some((a) => a.earnedAt !== null)}
              />
            </GuideContext.Provider>
          </Suspense>
        </PlaceBoundary>
        {celebrations}
      </>
    );
  }
  if (place) {
    const Hall = resident?.Hall;
    const api = resident && apis.get(resident.id);
    return (
      <>
        <PlaceScreen
          place={place}
          resident={resident}
          wide={place === 'house' || place === 'market' || !!Hall}
        >
          <GuideContext.Provider value={memory}>
            {(place === 'board' || place === 'market' || place === 'house') && (
              <QuietBoundary key={`card-${place}`}>
                <Suspense fallback={null}>
                  <PlaceCard place={place} />
                </Suspense>
              </QuietBoundary>
            )}
            <PlaceBoundary key={place}>
              {/* The house, market and board stand on the player's own records: if those couldn't
                load, say so, rather than leave an empty room (review, 2026-11-17). */}
              {(place === 'house' || place === 'market' || place === 'board') &&
                state.error &&
                unreadRecords('place__loading')}
              {Hall && api && (
                <Suspense fallback={<p className="place__loading">Opening the doors…</p>}>
                  <RoadFactsContext.Provider value={facts}>
                    <LookContext.Provider value={state.profile?.avatar ?? DEFAULT_LOOK}>
                      <FollowContext
                        value={
                          !on && !state.error
                            ? 'unread'
                            : isOff(on, resident.id)
                              ? () => player.setSubject(resident.id, true)
                              : null
                        }
                      >
                        <DiceContext value={diceApi}>
                          <NumberTellers value={tellers}>
                            <Hall api={api} />
                          </NumberTellers>
                        </DiceContext>
                      </FollowContext>
                    </LookContext.Provider>
                  </RoadFactsContext.Provider>
                </Suspense>
              )}
              {place === 'board' && (
                <Suspense fallback={null}>
                  <BoardBackdrop />
                </Suspense>
              )}
              {place === 'board' && !state.today && !state.error && (
                <PlaceWait of="answer" className="place__loading" quiet>
                  Reading the notices…
                </PlaceWait>
              )}
              {place === 'board' && state.today && (
                <div className="hud notice-board">
                  {event && (
                    <p className="notice-board__event" role="note">
                      {event.line}
                    </p>
                  )}
                  <QuestTracker
                    today={state.today}
                    subjects={subjects}
                    on={on ?? []}
                    compass={read === null ? undefined : compass}
                    contracts={state.contracts}
                    full
                  />
                  {/* Its own: its first drawing mustn’t blank the cards below. */}
                  <Suspense fallback={null}>
                    {state.bet && (
                      <BetCard
                        data={state.bet}
                        gold={state.wallet?.gold ?? null}
                        pending={state.betTry !== null}
                        busy={state.betting}
                        waiting={roundWaits(pageOwner())}
                        onPlace={player.placeBet}
                      />
                    )}
                  </Suspense>
                  <Suspense
                    fallback={
                      <PlaceWait of="code" className="place__loading" quiet>
                        Reading the notices…
                      </PlaceWait>
                    }
                  >
                    <ChestShelf
                      shelf={chestShelf(state.chests, state.contracts, subjects, event?.chest)}
                      onOpen={openChest}
                    />
                    {together && <TogetherQuest source={together} onPurse={player.purse} />}
                    {together && <WeeklyLeague source={together} onPurse={player.purse} />}
                    {fellowship && (
                      <PartyFeed source={fellowship} places={PLACES} today={state.today.day} />
                    )}
                  </Suspense>
                </div>
              )}
              {place === 'market' && (
                <Suspense fallback={null}>
                  <MarketBackdrop />
                </Suspense>
              )}
              {(place === 'market' || place === 'house') && !state.profile && !state.error && (
                <PlaceWait of="answer" className="place__loading" quiet>
                  {place === 'market' ? 'Setting out the wares…' : 'Opening the doors…'}
                </PlaceWait>
              )}
              {place === 'market' && state.profile && (
                <Suspense
                  fallback={
                    <PlaceWait of="code" className="place__loading">
                      Setting out the wares…
                    </PlaceWait>
                  }
                >
                  <Market
                    stall={state.market}
                    look={state.profile.avatar}
                    gold={state.wallet?.gold ?? null}
                    onLoad={player.loadMarket}
                    onBuy={buy}
                    onRoom={readRoom}
                    giving={giving}
                    gems={state.wallet?.gems ?? null}
                    chests={{
                      tries: state.chestTries,
                      buying: state.chestBuying,
                      bought: state.bought[0],
                      covered: wanting.celebration,
                      onBuy: buyChest,
                      onCollect: player.collectChest,
                    }}
                  />
                </Suspense>
              )}
            </PlaceBoundary>
          </GuideContext.Provider>
        </PlaceScreen>
        {celebrations}
      </>
    );
  }
  // Each has its own key: Back from a crashed one mustn't find the next one already failed.
  if (path === GUIDEBOOK_PATH) {
    return (
      <>
        <ErrorBoundary key="guidebook" inApp>
          <Guidebook
            subjects={subjects}
            onTour={() => {
              navigate('/');
              setAsked('welcome');
            }}
          />
        </ErrorBoundary>
        {celebrations}
      </>
    );
  }
  const settingsActions = {
    onNameChange: player.setDisplayName,
    onSubjectChange: player.setSubject,
    onPasswordChange: changePassword,
    sharing,
    recordings: sendChoice,
    invites,
    switching,
    onSignOut: () => {
      // AuthGate wipes the kept deck (#124) and starts the page afresh.
      // Another tab may have put someone else on the device: then this page starts afresh (#1142).
      const here = signedInId();
      if (here && !isPageAccount(here)) return;
      if (supabase)
        void signOutHere(supabase, userId).catch((e: unknown) =>
          console.error('Waymark: signing out failed', e),
        );
    },
  };
  if (path === SETTINGS_PATH) {
    return (
      <>
        <ErrorBoundary key="settings" inApp>
          <SettingsPage state={state} subjects={subjects} {...settingsActions} />
        </ErrorBoundary>
        {celebrations}
      </>
    );
  }
  if (path === NEWS_PATH) {
    return (
      <>
        <ErrorBoundary key="whats-new" inApp>
          <WhatsNew player={player} />
        </ErrorBoundary>
        {celebrations}
      </>
    );
  }
  if (path === ADMIN_PATH && listed === null) return null;
  if (path === ADMIN_PATH && !listed) {
    return (
      <ErrorBoundary key="admin" inApp>
        {/* The room without its sheet: the same guard against a double tap. */}
        <div style={{ display: 'contents' }} onClickCapture={guardButtons}>
          <Admin client={supabase ?? null} lost={<Lost />} services={services} />
        </div>
      </ErrorBoundary>
    );
  }
  if (path !== '/' && path !== ADMIN_PATH) return <Lost />;
  const square = (
    <City
      bar={
        // Progress that can’t load is said here too, once, with no step or quests to go stale.
        // `today` stays: the emptied quests keep their room, so Reload doesn’t come up in it.
        <SquareNext
          today={state.today}
          subjects={subjects}
          on={on ?? []}
          compass={unread ? NO_LINES : compass}
          contracts={unread ? null : state.contracts}
          failed={unread || roadsFailed}
          loading={!unread && read === null}
        />
      }
      subjects={subjects}
      look={state.profile?.avatar}
      lit={lit}
      event={event}
      friends={friends}
      fresh={intro?.spot}
      chests={chests ?? 0}
      next={nextBuilding(compass, subjects)}
      onNour={
        seen
          ? () => {
              setHushed(false);
              if (welcomeDue) setAsked('welcome');
              else if (intro) setAsked('line');
              else navigate(GUIDEBOOK_PATH);
            }
          : undefined
      }
    >
      <div className="lobby__top">
        <Hud
          keeper={
            listed
              ? {
                  open: keeperOpen,
                  onOpen: openRoom,
                  sheet: (
                    <KeeperSheet client={supabase ?? null} lost={<Lost />} services={services} />
                  ),
                }
              : undefined
          }
          state={state}
          onGoalChange={player.setDailyGoal}
        />
      </div>
      {/* Beside the top, not in it: it lies over the square and moves nothing (#1130). */}
      <Announcement client={supabase ?? null} />
      {voice === 'guide' && (
        <QuietBoundary>
          <Suspense fallback={null}>
            {welcomeDue || asked === 'welcome' ? (
              <Welcome
                onDone={(ids) => {
                  setHushed(true);
                  setAsked(null);
                  // Not on a replay: that would mark a release the player hasn’t read.
                  if (!seen?.has(GUIDE_IDS.welcome)) void player.markGuideSeen(ids);
                }}
              />
            ) : (
              intro && (
                <Introduce
                  id={intro.id}
                  onDone={() => {
                    setHushed(true);
                    setAsked(null);
                  }}
                />
              )
            )}
          </Suspense>
        </QuietBoundary>
      )}
      {/* After the keeper's sheet, which would cover it while it held the focus. */}
      {voice === 'first-page' && !keeperOpen && (
        <Suspense fallback={null}>
          <FirstPage userId={userId} guilds={roads} onClose={() => setClosed(true)} />
        </Suspense>
      )}
    </City>
  );
  return (
    <>
      {square}
      {celebrations}
    </>
  );
}

/** An address that isn't a place in Waymark. */
function Lost() {
  useTitle('Lost?');
  useEffect(() => onScreen('a page that doesn’t exist'), []);
  return (
    <main className="place-screen behind-window" data-ground="cobble">
      <PlacePicture place="gate" />
      <MessageIcon />
      <h1 className="place-screen__title wood-board">Lost?</h1>
      <p className="place-screen__soon wood-board">
        There’s no such place in Waymark. <Link href="/">Back to the square</Link>
      </p>
    </main>
  );
}
