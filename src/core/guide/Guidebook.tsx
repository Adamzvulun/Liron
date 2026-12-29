import { useTitle } from '../useTitle.ts';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { BackLink } from '../ui/BackLink.tsx';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { PlaceWait } from '../ui/PlaceWait.tsx';
import { PLACE_PATHS } from '../city/layout.ts';
import { cameFrom, navigate, useSearch } from '../router.ts';
import { guardButtons, guardTap } from '../player/useDialogFocus.ts';
import { isLost, moveFocus } from '../ui/screenFocus.ts';
import type { GuideChapter, SubjectInfo } from '../subject.ts';
import { NOUR_LOOK } from './nour.ts';
import { GUIDEBOOK_PATH } from './context.ts';
import { PAGE_ICONS } from './icons.tsx';
import { fill } from './numbers.ts';
import { blank, partPicture, pictureOf } from './pictures.ts';
import { GUIDEBOOK } from './words.ts';
import { onScreen } from '../messages/lastPlace.ts';
import { MessageIcon } from '../messages/MessageIcon.tsx';
import './guidebook.css';

interface Page {
  id: string;
  group: (typeof GROUPS)[number];
  /** A guild's own color. */
  hue?: string;
  title: string;
  lede: string;
  picture?: ReturnType<typeof pictureOf>;
  parts?: readonly { title: string; text: string; picture?: string | undefined }[] | undefined;
  facts?: readonly string[] | undefined;
  href?: string;
}

type Guilds = { subject: SubjectInfo; chapter: GuideChapter }[];

// The chapters as last read: coming back, the contents are at full height at once, so the
// browser can restore the scroll.
const read = new WeakMap<readonly SubjectInfo[], Guilds>();

const PLACE_HREF = {
  ...PLACE_PATHS,
  arena: '/arena',
  'house#fellowship': `${PLACE_PATHS.house}#fellowship`,
} as const;

/** The contents' groups, in the order the book is read. */
const GROUPS = ['city', 'guilds', 'earn', 'know'] as const;

/** Where the book is two pages side by side (guidebook.css says the same). */
const WIDE = '(min-width: 720px)';
function watchWide(changed: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
}
const isWide = () => window.matchMedia(WIDE).matches;

/** The platform's pages and each guild's, under their groups, in reading order. */
function pagesOf(guilds: Readonly<Guilds>): Page[] {
  const own = GUIDEBOOK.chapters.map((c) => ({
    id: c.id,
    group: c.group,
    title: c.title,
    lede: fill(c.lede),
    picture: pictureOf(c.id),
    parts: c.parts?.map((p) => ({ ...p, title: fill(p.title), text: fill(p.text) })),
    facts: c.facts?.map(fill),
    ...(c.place && { href: PLACE_HREF[c.place] }),
  }));
  const halls = guilds.map(({ subject, chapter }) => ({
    id: `guild-${subject.id}`,
    group: 'guilds' as const,
    hue: `var(--guild-${subject.id})`,
    title: chapter.title,
    lede: chapter.text,
    parts: chapter.stations,
    ...(subject.building && {
      href: PLACE_PATHS[subject.building],
      picture: pictureOf(subject.building),
    }),
  }));
  const all: Page[] = [...own, ...halls];
  return GROUPS.flatMap((group) => all.filter((p) => p.group === group));
}

/**
 * The Guidebook (the-guide.md §3.5, R14–R17; #412): a page for every place, number and system,
 * opened from Settings or by tapping Nour. A book (#975): on a phone, the contents and then one
 * page at a time; wider, the two side by side.
 */
export function Guidebook({
  subjects,
  onTour,
}: {
  subjects: readonly SubjectInfo[];
  /** "Show me around again": back to the square, and the welcome once more. */
  onTour: () => void;
}) {
  useEffect(() => onScreen('Guidebook'), []);
  const [guilds, setGuilds] = useState<Guilds | null>(() => read.get(subjects) ?? null);
  useEffect(() => {
    let live = true;
    void Promise.all(
      subjects.flatMap((subject) =>
        subject.guidebook
          ? [
              subject.guidebook().then(
                (chapter) => ({ subject, chapter }),
                () => null,
              ),
            ]
          : [],
      ),
    ).then((found) => {
      const chapters = found.filter((g) => g !== null);
      read.set(subjects, chapters);
      if (live) setGuilds(chapters);
    });
    return () => {
      live = false;
    };
  }, [subjects]);
  const pages = pagesOf(guilds ?? []);
  const wide = useSyncExternalStore(watchWide, isWide);
  // The open page is in the address (#1202): /guidebook?page=<id>. No such page: the contents.
  const asked = new URLSearchParams(useSearch()).get('page');
  const found = pages.some((p) => p.id === asked);
  // A guild's page may still be on its way: until then nothing stands in for it.
  const reading = asked && (found || !guilds) ? asked : null;
  // Wide, the right-hand page is never blank; on a phone, the contents come first.
  const current = found ? asked : wide && !reading ? pages[0]?.id : undefined;
  const at = pages.findIndex((p) => p.id === current);
  const page = pages[at];
  useTitle(found && page ? `${page.title} – ${GUIDEBOOK.title}` : GUIDEBOOK.title);
  const focus = (id: string) => {
    const el = document.getElementById(id);
    el?.focus();
    // Safari's tapped link takes no focus, so the title may keep it: focus() alone scrolls
    // nowhere then (#1419, #981).
    el?.scrollIntoView({ block: 'nearest' });
  };
  // Opened from another screen, its own title takes the focus that went with that one.
  useEffect(() => {
    // On a phone an open page hides the book’s title.
    if (cameFrom && isLost(document.activeElement))
      moveFocus(
        document.querySelector(
          new URLSearchParams(window.location.search).has('page') && !isWide()
            ? '#guidebook-page-title'
            : '.guidebook__front h1',
        ),
      );
  }, []);
  // Focus follows a change of page, the browser's Back and Forward too; arriving takes none.
  const was = useRef(reading);
  const last = useRef(reading);
  useEffect(() => {
    if (was.current === reading) return;
    was.current = reading;
    if (reading) {
      last.current = reading;
      focus('guidebook-page-title');
      return;
    }
    // A frame later: on Back the browser restores the old scroll after React has drawn, which
    // would push the entry off the screen again.
    const frame = requestAnimationFrame(() => focus(`guidebook-entry-${last.current}`));
    return () => cancelAnimationFrame(frame);
  }, [reading]);
  // A guild's page opened by its link, its chapter still on the way. What arrives shows its top,
  // wherever the reader had scrolled to meanwhile. A phone then hides the contents and the wait:
  // focus that was there goes to the page's title (a layout effect, while it can still be seen).
  const waiting = !!reading && !found;
  const waited = useRef(false);
  const article = useRef<HTMLElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (waiting) waited.current = true;
    else if (waited.current) {
      waited.current = false;
      // "Try again" has handed its focus to the book's title, which is in the cover too.
      if (found && !isWide() && cover.current?.contains(document.activeElement))
        focus('guidebook-page-title');
      if ((article.current?.getBoundingClientRect().top ?? 0) < 0)
        article.current?.scrollIntoView();
    }
  }, [waiting, found]);
  // One step of history from the contents to a page, however many pages are turned there.
  const open = (id: string) => {
    if (id === current) return focus('guidebook-page-title');
    const to = `${GUIDEBOOK_PATH}?page=${id}`;
    const state = window.history.state as { fromContents?: boolean } | null;
    if (found || state?.fromContents) return navigate(to, { replace: true, state });
    // What the player saw was the contents, so they take this entry and the page is a new one.
    if (asked) navigate(GUIDEBOOK_PATH, { replace: true });
    navigate(to, { state: { fromContents: true } });
  };
  // Back to the contents, leaving no page behind for Back: a step back if the contents are
  // there, and if the page was opened by its link, the contents take its place.
  const stepping = useRef(false);
  const toContents = (then?: () => void) => {
    if (!(window.history.state as { fromContents?: boolean } | null)?.fromContents) {
      navigate(GUIDEBOOK_PATH, { replace: true });
      then?.();
      return;
    }
    if (stepping.current) return;
    stepping.current = true;
    window.addEventListener(
      'popstate',
      () => {
        stepping.current = false;
        then?.();
      },
      { once: true },
    );
    window.history.back();
  };
  const toSquare = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    toContents(() => navigate('/'));
    guardTap();
  };
  // Until the guilds are in, the unseen links take their names from the guilds' places, so the
  // room they keep is the room the real ones need.
  const around = guilds
    ? pages
    : pagesOf(
        subjects.flatMap((subject) =>
          subject.guidebook
            ? [{ subject, chapter: { title: `The ${subject.place}`, text: '', stations: [] } }]
            : [],
        ),
      );
  const here = around.findIndex((p) => p.id === current);
  const turn = (to: Page | undefined, way: 'Before' | 'After') =>
    to && (
      <Button
        kind="quiet"
        className={way === 'After' ? 'guidebook__after' : undefined}
        aria-label={`${way}: ${to.title}`}
        onClick={() => open(to.id)}
      >
        {way === 'Before' ? `← ${to.title}` : `${to.title} →`}
      </Button>
    );
  // In the markup where the eye meets it: above a phone's contents, on a wide screen's right page.
  // Keyed, so turning the device moves it and doesn't start the wait again.
  const wait = waiting && (
    <div key="wait" className="guidebook__leaf guidebook__page guidebook__waiting">
      <PlaceWait of="code" className="guidebook__coming">
        Opening the doors…
      </PlaceWait>
    </div>
  );
  return (
    <main className="place-screen place-screen--wide guidebook" data-ground="wood">
      <BackLink href="/" onClick={toSquare}>
        ← Back to the square
      </BackLink>
      <MessageIcon />
      <div className="guidebook__book" data-open={page ? 'page' : 'list'}>
        {!wide && wait}
        <div ref={cover} className="guidebook__leaf guidebook__cover">
          <header className="guidebook__front">
            <Avatar look={NOUR_LOOK} view="portrait" className="guidebook__face" />
            <div>
              <h1 tabIndex={-1}>{GUIDEBOOK.title}</h1>
              <p>{GUIDEBOOK.kept}</p>
            </div>
          </header>
          <nav className="guidebook__contents" aria-label="Pages">
            {GROUPS.map((group) => {
              const listed = pages.filter((p) => p.group === group);
              const heading = `guidebook-${group}`;
              return (
                listed.length > 0 && (
                  <div key={group}>
                    <h2 id={heading} className="guidebook__heading">
                      {GUIDEBOOK.groups[group]}
                    </h2>
                    <ul
                      aria-labelledby={heading}
                      className={
                        group === 'city' || group === 'guilds'
                          ? 'guidebook__tiles'
                          : 'guidebook__rows'
                      }
                    >
                      {listed.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            id={`guidebook-entry-${p.id}`}
                            className="guidebook__entry"
                            style={p.hue ? ({ '--hue': p.hue } as CSSProperties) : undefined}
                            aria-current={current === p.id ? 'page' : undefined}
                            onClick={() => open(p.id)}
                          >
                            {p.picture ? (
                              <img
                                src={p.picture.tile}
                                alt=""
                                width="360"
                                height="216"
                                loading="lazy"
                                onError={blank}
                              />
                            ) : (
                              PAGE_ICONS[p.id]
                            )}
                            <span>{p.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              );
            })}
            <Button
              className="guidebook__tour"
              onClick={() => {
                // The square comes under the finger: a double tap’s second presses nothing (#1457).
                guardTap();
                toContents(onTour);
              }}
            >
              {GUIDEBOOK.tour}
            </Button>
          </nav>
        </div>
        {wide && wait}
        {page && (
          <article
            ref={article}
            className="guidebook__leaf guidebook__page"
            aria-labelledby="guidebook-page-title"
            // Its links change the page under the finger: a double tap turns one (#1458).
            onClickCapture={guardButtons}
          >
            <Button kind="quiet" className="guidebook__all" onClick={() => toContents()}>
              ← All pages
            </Button>
            <h2 id="guidebook-page-title" tabIndex={-1}>
              {page.title}
            </h2>
            {page.picture && (
              // Keyed: the page before's picture never stands in while this one loads.
              <img
                key={page.id}
                className="guidebook__picture"
                src={page.picture.large}
                alt=""
                width="720"
                height="432"
                onError={blank}
              />
            )}
            <p>{page.lede}</p>
            {page.parts && page.parts.length > 0 && (
              <dl className="guidebook__parts">
                {page.parts.map((p) => (
                  <div key={p.title} data-pictured={p.picture ? true : undefined}>
                    <dt>
                      {/* In the term: a list’s group may hold only terms and their words. */}
                      {p.picture && (
                        <img
                          src={partPicture(p.picture)}
                          alt=""
                          width="48"
                          height="48"
                          loading="lazy"
                          onError={blank}
                        />
                      )}
                      {p.title}
                    </dt>
                    <dd>{p.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {page.facts && (
              <>
                <h3 id="guidebook-facts" className="guidebook__heading">
                  {GUIDEBOOK.facts}
                </h3>
                <ul className="guidebook__facts" aria-labelledby="guidebook-facts">
                  {page.facts.map((f) => (
                    <li key={f}>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {page.href && (
              <ButtonLink className="guidebook__go" href={page.href}>
                {GUIDEBOOK.go}
              </ButtonLink>
            )}
            {/* Until the guilds' pages are in, the neighbors aren't known: the room waits. */}
            <nav
              className="guidebook__turn"
              aria-label="Before and after"
              data-loading={!guilds || undefined}
            >
              {turn(around[here - 1], 'Before')}
              {turn(around[here + 1], 'After')}
            </nav>
          </article>
        )}
      </div>
    </main>
  );
}
