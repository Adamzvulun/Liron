import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const [left, setLeft] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  /** The phrase the answer stands under: a new one at every press, the same phrase or not. */
  const [at, setAt] = useState<{ id: string } | null>(null);
  // Each pressed phrase keeps its line’s room, so nothing shrinks and no phrase shifts. With it,
  // the older tries then unanswered: one that lands late is told there too.
  const [lined, setLined] = useState<ReadonlyMap<string, string[]>>(new Map());
  /** The tries the database hasn’t answered, and the newest it has. */
  const unanswered = useRef(new Map<number, string>());
  const settled = useRef(0);
  const line = useRef<HTMLParagraphElement>(null);
  const latest = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    let live = true;
    source.noteFor(friend).then(
      // A note left meanwhile is newer than what this read.
      (n) => live && setLeft((now) => now ?? n),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [friend, source]);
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
    if (busy) return;
    const mine = ++latest.current;
    const answer = (words: string) => {
      clearTimeout(timer.current);
      setSaid(words);
      setBusy(false);
    };
    setBusy(true);
    setSaid(SENDING);
    setAt({ id: n.id });
    const older = [...unanswered.current.values()];
    setLined((all) => new Map(all).set(n.id, [...new Set([...(all.get(n.id) ?? []), ...older])]));
    unanswered.current.set(mine, n.id);
    timer.current = setTimeout(() => answer(SILENT), NO_ANSWER_MS);
    source.leaveNote(friend, n.id).then(
      () => {
        unanswered.current.delete(mine);
        if (mine === latest.current) {
          settled.current = mine;
          setLeft(n.id);
          answer(sent);
          return;
        }
        // An earlier try landed after all, maybe over a later one: ask which note is there.
        // shortcut: answers out of the database’s order can say “sent” over an older note; re-read then.
        const before = settled.current;
        source.noteFor(friend).then(
          (now) => {
            // A newer try answered while this was read: it is older news.
            if (settled.current !== before) return;
            setLeft(now);
            // A newer try still on its way keeps its own words.
            if (settled.current === latest.current) setSaid(todays(now));
          },
          () => undefined,
        );
      },
      () => {
        unanswered.current.delete(mine);
        if (mine !== latest.current) return;
        settled.current = mine;
        answer(FAILED);
      },
    );
  };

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
              onClick={() => leave(n)}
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
      <p className={at ? 'notes__said notes__said--unseen' : 'notes__said'} role="status">
        {at ? said : todays(left)}
      </p>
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
