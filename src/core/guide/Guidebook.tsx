import { useTitle } from '../useTitle.ts';
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Avatar } from '../avatar/Avatar.tsx';
import { BackLink } from '../ui/BackLink.tsx';
import { Button, ButtonLink } from '../ui/Button.tsx';
import { PLACE_PATHS } from '../city/layout.ts';
import type { GuideChapter, SubjectInfo } from '../subject.ts';
import { NOUR_LOOK } from './nour.ts';
import { fill } from './numbers.ts';
import { GUIDEBOOK } from './words.ts';
import './guidebook.css';

interface Page {
  id: string;
  group: (typeof GROUPS)[number];
  /** A guild's own color. */
  hue?: string;
  title: string;
  lede: string;
  parts?: readonly { title: string; text: string }[] | undefined;
  facts?: readonly string[] | undefined;
  href?: string;
}

const PLACE_HREF = { ...PLACE_PATHS, arena: '/arena' } as const;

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
function pagesOf(guilds: readonly { subject: SubjectInfo; chapter: GuideChapter }[]): Page[] {
  const own = GUIDEBOOK.chapters.map((c) => ({
    id: c.id,
    group: c.group,
    title: c.title,
    lede: fill(c.lede),
    parts: c.parts?.map((p) => ({ title: fill(p.title), text: fill(p.text) })),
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
    ...(subject.building && { href: PLACE_PATHS[subject.building] }),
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
  const [guilds, setGuilds] = useState<{ subject: SubjectInfo; chapter: GuideChapter }[] | null>(
    null,
  );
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
      if (live) setGuilds(found.filter((g) => g !== null));
    });
    return () => {
      live = false;
    };
  }, [subjects]);
  const pages = pagesOf(guilds ?? []);
  // What the player chose, and where the focus goes for it. Nothing chosen takes no focus.
  const [view, setView] = useState<{ id: string | null; focus?: string }>({ id: null });
  const wide = useSyncExternalStore(watchWide, isWide);
  // Wide, the right-hand page is never blank; on a phone, the contents come first.
  const current = view.id ?? (wide ? pages[0]?.id : undefined);
  const at = pages.findIndex((p) => p.id === current);
  const page = pages[at];
  useTitle(GUIDEBOOK.title);
  // A new object every time, so the same page asked for again takes the focus again.
  useEffect(() => {
    if (view.focus) document.getElementById(view.focus)?.focus();
  }, [view]);
  const open = (id: string) => setView({ id, focus: 'guidebook-page-title' });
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
  return (
    <main className="place-screen place-screen--wide guidebook" data-ground="wood">
      <BackLink href="/">← Back to the square</BackLink>
      <div className="guidebook__book" data-open={page ? 'page' : 'list'}>
        <div className="guidebook__leaf guidebook__cover">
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
                            {p.title}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              );
            })}
            <Button className="guidebook__tour" onClick={onTour}>
              {GUIDEBOOK.tour}
            </Button>
          </nav>
        </div>
        {page && (
          <article
            className="guidebook__leaf guidebook__page"
            aria-labelledby="guidebook-page-title"
          >
            <Button
              kind="quiet"
              className="guidebook__all"
              onClick={() => setView({ id: null, focus: `guidebook-entry-${page.id}` })}
            >
              ← All pages
            </Button>
            <h2 id="guidebook-page-title" tabIndex={-1}>
              {page.title}
            </h2>
            <p>{page.lede}</p>
            {page.parts && page.parts.length > 0 && (
              <dl className="guidebook__parts">
                {page.parts.map((p) => (
                  <div key={p.title}>
                    <dt>{p.title}</dt>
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
              {turn(pages[at - 1], 'Before')}
              {turn(pages[at + 1], 'After')}
            </nav>
          </article>
        )}
      </div>
    </main>
  );
}
