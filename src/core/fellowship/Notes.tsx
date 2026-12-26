import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { NOTES, noteById, type Note } from '../home/notes.ts';
import { dayLabel, type FellowshipSource, type LetterNote } from './fellowship.ts';
import { isSample } from './samples.ts';
import { noteSaid } from './sampleWords.ts';
import './fellowship.css';

/** A note's words: the Arabic with its reading and meaning, the Morse letters and theirs. */
export function NoteText({ note }: { note: Note }) {
  if (note.kind === 'plain') return <span className="notes__english">{note.english}</span>;
  return (
    <>
      {note.kind === 'arabic' ? (
        <bdi lang="ar" dir="rtl" className="notes__arabic">
          {note.text}
        </bdi>
      ) : (
        <span className="notes__morse">{note.text}</span>
      )}
      {note.latin && <span className="notes__latin">{note.latin}</span>}
      <span className="notes__english">{note.english}</span>
    </>
  );
}

const SENDING = 'Sending…';
const FAILED = 'Couldn’t reach the letterbox just now. Try again in a moment.';
// Trying again is safe: `leave_note` keeps one note a day, and a new one replaces it.
const SILENT = 'Your note may not have been sent. Check your connection and try again.';
const NO_ANSWER_MS = 10_000;

interface Shown {
  left: string | null;
  said: string;
  busy: boolean;
  /** The phrase the answer stands under: a new one at every press, the same phrase or not. */
  at: { id: string } | null;
  /** The “Today you left…” line as it stood at the first press: its room stays. */
  held: string;
  // Each pressed phrase keeps its line’s room, so nothing shrinks and no phrase shifts. With it,
  // the older tries then unanswered: one that lands late is told there too.
  lined: ReadonlyMap<string, string[]>;
}

const UNPRESSED = { said: '', at: null, held: '', lined: new Map<string, string[]>() };

/** One friend’s letterbox. It outlives the screen (as lostLook.ts does), so a send does too. */
function newPost() {
  let shown: Shown = { left: null, busy: false, ...UNPRESSED };
  const showing = new Set<() => void>();
  return {
    /** The tries the database hasn’t answered, and the newest it has. */
    unanswered: new Map<number, string>(),
    settled: 0,
    latest: 0,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    get: () => shown,
    set(next: Partial<Shown>) {
      shown = { ...shown, ...next };
      showing.forEach((look) => look());
    },
    /** Opened again with nothing on its way: unpressed, and claiming no note until asked (the day
     * may be over). Called before anyone watches. */
    rest() {
      if (!shown.busy) shown = { ...shown, left: null, ...UNPRESSED };
    },
    watch(look: () => void) {
      showing.add(look);
      return () => void showing.delete(look);
    },
  };
}

const posts = new WeakMap<FellowshipSource, Map<string, ReturnType<typeof newPost>>>();

function postOf(source: FellowshipSource, friend: string) {
  const mine = posts.get(source) ?? new Map<string, ReturnType<typeof newPost>>();
  posts.set(source, mine);
  const post = mine.get(friend) ?? newPost();
  mine.set(friend, post);
  return post;
}

/**
 * The letterbox in a friend's room (task 8.1, #469; the-home.md §13): pick one note from the set
 * to leave them. One a day; picking again today replaces it. Only they and you read it.
 */
export function LeaveNote({
  friend,
  name,
  source,
}: {
  friend: string;
  name: string;
  source: FellowshipSource;
}) {
  const post = postOf(source, friend);
  // Once, as it opens.
  useState(() => postOf(source, friend).rest());
  const { left, said, busy, at, held, lined } = useSyncExternalStore(
    post.watch,
    post.get,
    post.get,
  );
  const line = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let live = true;
    const before = post.settled;
    source.noteFor(friend).then(
      // A note left meanwhile is newer than what this read.
      (n) => live && post.set({ left: post.settled === before ? n : (post.get().left ?? n) }),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [friend, source, post]);
  // The line is brought into sight. The list gap is its scroll margin (fellowship.css), so what
  // comes after it stays below the window: a second tap can’t land on another phrase.
  // Braces: Chromium’s scrollIntoView returns a promise, which is no cleanup.
  useLayoutEffect(() => {
    void line.current?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const sent = noteSaid(friend, name, `Your note is in ${name}’s letterbox.`);
  const todays = (id: string | null) => {
    const note = id ? noteById(id) : undefined;
    return note ? noteSaid(friend, name, `Today you left ${name} a note: ${note.english}`) : '';
  };

  const leave = (n: Note) => {
    // Asked for again: what outlives the screen is not this render’s to change (the lint rule).
    const kept = postOf(source, friend);
    const now = kept.get();
    if (now.busy) return;
    const mine = ++kept.latest;
    const answer = (words: string) => {
      clearTimeout(kept.timer);
      kept.set({ said: words, busy: false });
    };
    const older = [...kept.unanswered.values()];
    kept.set({
      busy: true,
      said: SENDING,
      at: { id: n.id },
      held: now.at ? now.held : todays(now.left),
      lined: new Map(now.lined).set(n.id, [...new Set([...(now.lined.get(n.id) ?? []), ...older])]),
    });
    kept.unanswered.set(mine, n.id);
    kept.timer = setTimeout(() => answer(SILENT), NO_ANSWER_MS);
    source.leaveNote(friend, n.id).then(
      () => {
        kept.unanswered.delete(mine);
        if (mine === kept.latest) {
          kept.settled = mine;
          kept.set({ left: n.id });
          answer(sent);
          return;
        }
        // An earlier try landed after all, maybe over a later one: ask which note is there.
        // shortcut: answers out of the database’s order can say “sent” over an older note; re-read then.
        const before = kept.settled;
        source.noteFor(friend).then(
          (there) => {
            // A newer try answered while this was read: it is older news.
            if (kept.settled !== before) return;
            kept.set({ left: there });
            // A newer try still on its way keeps its own words.
            if (kept.settled === kept.latest) kept.set({ said: todays(there) });
          },
          () => undefined,
        );
      },
      () => {
        kept.unanswered.delete(mine);
        if (mine !== kept.latest) return;
        kept.settled = mine;
        answer(FAILED);
      },
    );
  };

  const words = at ? said : todays(left);

  return (
    <div className="notes">
      <p className="notes__intro">
        {isSample(friend)
          ? `${name} is only a sample, so nothing you leave here is sent. Pick a note to try it.`
          : `Leave ${name} a note. They’ll find it in their letterbox. You can leave one a day; a new one today takes the place of the last.`}
      </p>
      <ul className="notes__list">
        {NOTES.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              className="notes__pick"
              aria-pressed={left === n.id}
              // Not `disabled`: the pressed phrase keeps the focus.
              aria-disabled={busy}
              // The second tap of a double tap is no second choice: what is under it may have moved.
              onClick={(e) => e.detail < 2 && leave(n)}
            >
              <NoteText note={n} />
            </button>
            {lined.has(n.id) && (
              // For the eye; the status below says it to a screen reader.
              <p
                ref={at?.id === n.id ? line : undefined}
                className="notes__answer"
                aria-hidden="true"
              >
                {/* Unseen, each answer holds its room, so none that comes moves the list. */}
                {[sent, FAILED, SILENT, ...(lined.get(n.id) ?? []).map(todays)].map((words) => (
                  <span key={words} className="notes__room">
                    {words}
                  </span>
                ))}
                {at?.id === n.id && <span>{said}</span>}
              </p>
            )}
          </li>
        ))}
      </ul>
      {/* Seen until the first press, and never `display: none`: a screen reader must have it
          before it changes. */}
      <p className={at || !words ? 'notes__said notes__said--unseen' : 'notes__said'} role="status">
        {words}
      </p>
      {/* The room of the line that was in sight, so nothing slides under a second tap. */}
      {at && held && (
        <p className="notes__said notes__room" aria-hidden="true">
          {held}
        </p>
      )}
    </div>
  );
}

/** The notes at your own letterbox (task 8.1), at the top of the Fellowship. */
export function LetterNotes({ notes, today }: { notes: LetterNote[]; today?: string }) {
  if (notes.length === 0) return null;
  return (
    <>
      <h3 className="fellowship__subheading">Notes in your letterbox</h3>
      <ul className="notes__received">
        {notes.map((n) => {
          const note = noteById(n.note);
          if (!note) return null;
          return (
            <li key={n.id} className="notes__slip">
              <span className="notes__from">
                {n.name}
                {today && n.day ? ` · ${dayLabel(n.day, today)}` : ''}
              </span>
              <NoteText note={note} />
            </li>
          );
        })}
      </ul>
    </>
  );
}
