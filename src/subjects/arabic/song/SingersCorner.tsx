import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { ownSession } from '../../../core/auth/pageAccount.ts';
import { supabase } from '../../../core/auth/supabase.ts';
import { itemIdOf } from '../core/coreWords.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { useTries } from '../../../core/ui/retry.ts';
import { moveFocus } from '../../../core/ui/screenFocus.ts';
import { typesHebrew } from '../chat/innChat.ts';
import { parseProgress, songOpen, SONG_CHAPTER, type ArabicProgress } from '../progress.ts';
import { DECK, REVIEWS } from '../words.ts';
import { functionSong, PROBLEM_TEXT, type SongLine } from './api.ts';
import { Karaoke } from './Karaoke.tsx';
import { SongReview } from './SongReview.tsx';
import { videoId } from './link.ts';
import { knownShare, lessonKnown } from './plan.ts';
import './song.css';

interface Entry {
  video: string;
  title: string;
  state: string;
  lines: SongLine[];
}

/** The deck's words a player has met, as Arabic: known once they have a review card, else met. */
async function wordSets(api: SubjectApi, p: ArabicProgress) {
  const known = new Set<string>();
  const met = new Set<string>();
  try {
    const { items } = await api.privateContent(DECK);
    const arabic = new Map(
      items.flatMap((i) => {
        const a = (i.data as { arabic?: unknown }).arabic;
        return i.type === 'vocab' && typeof a === 'string' ? [[i.id, a] as const] : [];
      }),
    );
    const ids = p.words.met.filter((id) => arabic.has(id));
    const cards = await api.reviewStatus(ids.map(itemIdOf));
    lessonKnown(p.done ? p.lesson + 1 : p.lesson, REVIEWS, arabic).forEach((a) => known.add(a));
    for (const id of ids) (cards.has(itemIdOf(id)) ? known : met).add(arabic.get(id) ?? '');
  } catch {
    // Without the deck every word is new: the corner still plays.
  }
  return { known, met };
}

/** The singer’s corner (task 15.4, docs/game/song-karaoke.md): paste a link, and the song plays as karaoke. */
export function SingersCorner({ api }: { api: SubjectApi }) {
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [sets, setSets] = useState({ known: new Set<string>(), met: new Set<string>() });
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const [video, setVideo] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [book, setBook] = useState<Entry[] | 'failed' | null>(null);
  // The songbook reads again by itself, so the link typed and a playing song stay.
  const { key: bookKey, tries, again, worked } = useTries();
  const bookTitle = useRef<HTMLHeadingElement>(null);
  const sing = useMemo(
    () =>
      functionSong(async () => (supabase && (await ownSession(supabase))?.access_token) || null),
    [],
  );

  useEffect(() => {
    let live = true;
    api.loadState().then(
      async (s) => {
        const p = parseProgress(s);
        const w = await wordSets(api, p);
        if (live) {
          setProgress(p);
          setSets(w);
        }
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  // The songbook: the songs this player opened (the song's own row has no foreign key from it).
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    (async () => {
      const mine = await supabase
        .from('songbook')
        .select('video_id,opened_at')
        .order('opened_at', { ascending: false })
        .limit(20);
      if (mine.error) throw mine.error;
      const ids = (mine.data as { video_id: string }[]).map((r) => r.video_id);
      const songs = ids.length
        ? await supabase.from('songs').select('video_id,title,state,lines').in('video_id', ids)
        : { data: [], error: null };
      if (songs.error) throw songs.error;
      const by = new Map((songs.data as { video_id: string }[]).map((s) => [s.video_id, s]));
      return ids.flatMap((id) => {
        const s = by.get(id) as (Entry & { video_id: string }) | undefined;
        return s ? [{ video: id, title: s.title, state: s.state, lines: s.lines }] : [];
      });
    })().then(
      (b) => {
        if (!live) return;
        setBook(b);
        worked();
      },
      () => live && setBook('failed'),
    );
    return () => {
      live = false;
    };
  }, [video, bookKey, worked]);

  if (failed || !supabase) return <FailedCard>The singer’s corner couldn’t open.</FailedCard>;
  if (!progress) return <p className="arabic__loading">Tuning the oud…</p>;
  if (!songOpen(progress))
    return (
      <p className="lesson__card wood-board">
        The singer’s corner opens after chapter {SONG_CHAPTER} of the Long Road In.
      </p>
    );

  if (reviewing) return <SongReview api={api} db={supabase} onClose={() => setReviewing(false)} />;

  const open = (e: FormEvent) => {
    e.preventDefault();
    const id = videoId(text);
    setBad(!id);
    if (id) setVideo(id);
  };

  return (
    <>
      {video && (
        <Karaoke
          key={video}
          video={video}
          api={api}
          db={supabase}
          sing={sing}
          known={sets.known}
          met={sets.met}
          hebrew={typesHebrew(progress)}
        />
      )}
      <section className="lesson arabic song" aria-label="Paste a song">
        <form className="lesson__card wood-board song__paste" onSubmit={open}>
          <h2 className="lesson__kicker">The singer’s corner</h2>
          <label>
            A YouTube link to a song in Arabic
            <input
              value={text}
              inputMode="url"
              autoComplete="off"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {bad && (
            <p className="lesson__warning" role="alert">
              {PROBLEM_TEXT['bad-link']}
            </p>
          )}
          <Button type="submit" disabled={!text.trim()}>
            Sing it
          </Button>
          <p className="song__small">
            Said openly: the video plays in YouTube’s own player. The song’s title goes to LRCLIB to
            look up its lyrics. The video’s link and any lyrics found go to Google’s Gemini, which
            writes the lines down. The lines go to Anthropic’s Claude, which explains them, with
            Gemini and Groq as backups. The words Gemini hears are matched against the Tarab lyrics
            dataset inside our own server, so nothing extra is sent anywhere. Nothing else you type
            goes out, except a word you fix or lyrics you paste, which become part of the shared
            song. When you sing a line back, your recording goes to Groq to be written down, the
            same as Say it.
          </p>
        </form>
        <div className="lesson__card wood-board song__book">
          <h2 className="lesson__subtitle" ref={bookTitle}>
            Your songbook
          </h2>
          {/* With no song opened there is no line to have kept. A song opened just now may
              not be in the list yet. */}
          {!(Array.isArray(book) && !book.length && !video) && (
            <Button kind="plain" onClick={() => setReviewing(true)}>
              Sing back your kept lines
            </Button>
          )}
          {book === 'failed' ? (
            <FailedCard
              className=""
              retry={{
                tries,
                again: () => {
                  moveFocus(bookTitle.current);
                  setBook(null);
                  again();
                },
              }}
            >
              Your songbook couldn’t be opened.
            </FailedCard>
          ) : !book?.length ? (
            <p className={book ? undefined : 'song__loading'}>
              {book ? 'No songs yet. Paste a link above.' : 'Opening the songbook…'}
            </p>
          ) : (
            <ul>
              {book.map((s) => (
                <li key={s.video}>
                  <Button kind="plain" onClick={() => setVideo(s.video)}>
                    {s.state === 'ready'
                      ? `You know ${knownShare(s.lines, sets.known)}% of ${s.title}`
                      : s.title}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
