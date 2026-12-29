import { useEffect, useRef, useState } from 'react';
import type { Db } from '../../../core/auth/db.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import { latinToHebrew } from '../phrases/hebrew.ts';
import { normalizeArabic } from '../phrases/understood.ts';
import {
  PROBLEM_TEXT,
  SongError,
  type Explained,
  type SongAnswer,
  type SongLine,
  type SongProblem,
  type SongSource,
} from './api.ts';
import { markWords } from './mark.ts';
import { RETRY_SECONDS, stepNudge } from './plan.ts';
import { KEEP_MAX, wordsOf } from './review.ts';
import { currentLine, currentWord } from './timing.ts';
import { holdVideo, loadYouTube, setVoices, YT_HOST, type YtPlayer } from './youtube.ts';
import './song.css';

/** The shared songbook's row, by explicit columns (`select *` is denied on songs). */
const SONG_COLUMNS = 'state,title,failure,source,lines,explained,dialect';
const FIX_COLUMNS = 'id,line,word,before,after,at,undone_at';
/** The time is read this often: at least 4 times a second. */
const TICK_MS = 200;
/** A burst of nudge taps is saved once, this long after the last. */
const NUDGE_SAVE_MS = 600;
/** Every batch of explanations is one call: 400 lines at 20 a batch, with room. */
const EXPLAIN_CALLS = 25;

interface Fix {
  id: string;
  line: number;
  word: number;
  at: string;
}

const FAILURES: Record<string, string> = {
  'no-singing': 'No singing in this one.',
  'not-arabic': 'This song isn’t in Arabic.',
  unheard: 'The singer couldn’t hear this video. Another upload of the same song may work.',
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// The server's cap on pasted lyrics (MAX_LYRICS in api/song.ts), counted as it counts: after NFKC.
const MAX_PASTE = 8000;
const tooLong = (s: string) => s.normalize('NFKC').length > MAX_PASTE;

type Phase = 'asking' | 'listening' | 'ready' | { say: string; cant?: true };

/** The video won’t play outside YouTube: say so, with the way there. */
const Cant = ({ video }: { video: string }) => (
  <>
    {PROBLEM_TEXT['cant-embed']}{' '}
    <a href={`https://www.youtube.com/watch?v=${video}`} target="_blank" rel="noreferrer">
      watch it on YouTube
    </a>
    .
  </>
);

export function Karaoke({
  video,
  api,
  db,
  sing,
  known,
  met,
  hebrew,
}: {
  video: string;
  api: SubjectApi;
  db: Db;
  sing: SongSource;
  known: ReadonlySet<string>;
  met: ReadonlySet<string>;
  hebrew: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YtPlayer | null>(null);
  const [run, setRun] = useState(0);
  const [phase, setPhase] = useState<Phase>('asking');
  const [title, setTitle] = useState('');
  const [song, setSong] = useState<SongAnswer | null>(null);
  const [approx, setApprox] = useState<SongLine[]>([]);
  const [fixes, setFixes] = useState<Fix[]>([]);
  const [playerError, setPlayerError] = useState<number | null>(null);
  const [playerUp, setPlayerUp] = useState(false);
  const [nudge, setNudge] = useState(0);
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const [nudgeError, setNudgeError] = useState(false);
  const [keepError, setKeepError] = useState(false);
  // The line whose keeping was saved last: a contract that save paid is said beside it.
  const [saidAt, setSaidAt] = useState<number | null>(null);
  // Lines pressed on this visit: each keeps room for what its save may say (song.css).
  const [pressed, setPressed] = useState<ReadonlySet<number>>(new Set());
  const [keeping, setKeeping] = useState(false);
  /** `song-open` waits for the first kept line: a save of its own would count as a session with no learning. */
  const openSent = useRef(false);
  const [lit, setLit] = useState({ line: -1, word: -1 });
  const [hideEnglish, setHideEnglish] = useState(false);
  const [announce, setAnnounce] = useState(true);
  const [picked, setPicked] = useState<{ line: number; word: number } | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [fixError, setFixError] = useState<SongProblem | null>(null);
  const [pasting, setPasting] = useState<string | null>(null);
  // Cancel puts focus back on the button that opened the box (WCAG 2.4.3).
  const lyricsButton = useRef<HTMLButtonElement>(null);
  const backToLyrics = useRef(false);
  useEffect(() => {
    if (pasting !== null || !backToLyrics.current) return;
    backToLyrics.current = false;
    lyricsButton.current?.focus();
  }, [pasting]);
  const [pasteBusy, setPasteBusy] = useState(false);
  const [pasteSaid, setPasteSaid] = useState<{ text: string; bad: boolean } | null>(null);
  const [explainFailed, setExplainFailed] = useState(false);
  /** Counts the effect's runs: a loop from an older run (StrictMode, Try again) sees it has changed and stops. */
  const runId = useRef(0);
  const wordButtons = useRef(new Map<string, HTMLButtonElement>());
  /** Puts focus back on a word after its panel's form is used or closed. */
  const focusWord = (line: number, word: number) =>
    setTimeout(() => wordButtons.current.get(`${line}:${word}`)?.focus(), 0);
  const stopRun = () => {
    runId.current++;
  };
  const startRun = () => {
    const id = ++runId.current;
    return () => runId.current === id;
  };
  const mine = () => {
    const id = runId.current;
    return () => runId.current === id;
  };

  const lines: SongLine[] = song?.lines ?? approx;
  const explained = song?.explained ?? [];

  /** Reads the shared song and its live fixes again. */
  const refresh = async (alive: () => boolean) => {
    const [s, f] = await Promise.all([
      db.from('songs').select(SONG_COLUMNS).eq('video_id', video),
      db.from('song_fixes').select(FIX_COLUMNS).eq('video_id', video).is('undone_at', null),
    ]);
    if (!alive()) return;
    const row = (s.data as SongAnswer[] | null)?.[0];
    if (row) setSong(row);
    if (f.data) setFixes(f.data as Fix[]);
  };

  /** Asks for explanations until none is left; a failure leaves the Arabic playing. */
  const explainAll = async (alive: () => boolean) => {
    try {
      for (let i = 0; i < EXPLAIN_CALLS && alive(); i++) {
        const { left } = await sing.call({ op: 'explain', video });
        await refresh(alive);
        if (!left) return;
      }
      setExplainFailed(false);
    } catch {
      if (alive()) setExplainFailed(true);
    }
  };

  // The player first (its length goes to the function), then the song, by itself.
  useEffect(() => {
    const alive = startRun();
    const mount = host.current;
    if (!mount) return;
    const el = document.createElement('div');
    mount.replaceChildren(el);
    const hold = holdVideo();
    setPhase('asking');
    setSong(null);
    setApprox([]);
    setFixes([]);
    setPicked(null);
    setKept(new Set());
    setKeepError(false);
    setPlayerError(null);
    setPlayerUp(false);
    setExplainFailed(false);
    const say = (problem: SongProblem) =>
      alive() &&
      setPhase({
        say: PROBLEM_TEXT[problem],
        ...(problem === 'cant-embed' && { cant: true as const }),
      });

    // Opens the YouTube player in `el`; returns the video's length once YouTube knows it, or 0 if it never does or the run has ended.
    const openPlayer = async () => {
      const yt = await loadYouTube();
      if (!alive()) return 0;
      let ready!: () => void;
      const opened = new Promise<void>((r) => (ready = r));
      const p = new yt.Player(el, {
        videoId: video,
        host: YT_HOST,
        width: '100%',
        height: '100%',
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: () => {
            if (alive()) hold.ready(p);
            ready();
          },
          onStateChange: hold.changed,
          onError: (e) => alive() && setPlayerError(e.data),
        },
      });
      player.current = p;
      await opened;
      if (!alive()) return 0;
      setVoices(p);
      setPlayerUp(true);
      // The length is 0 until YouTube knows it.
      let seconds = p.getDuration();
      for (let i = 0; i < 75 && alive() && !(seconds > 0); i++) {
        await sleep(200);
        seconds = p.getDuration();
      }
      return seconds > 0 ? seconds : 0;
    };

    // This player's own place in the song: their nudge and the lines they kept.
    const loadMine = async () => {
      const book = await db.from('songbook').select('nudge').eq('video_id', video);
      const saved = Number((book.data as { nudge: unknown }[] | null)?.[0]?.nudge);
      if (alive() && Number.isFinite(saved)) setNudge(saved);
      const mine = await db.from('songbook_lines').select('line').eq('video_id', video);
      if (alive() && mine.data)
        setKept(new Set((mine.data as { line: number }[]).map((r) => r.line)));
    };

    // The first listen is now; the retries follow at 30 s, 1, 2, 4 and 8 minutes. Returns the last
    // answer and the attempt that gave it, or null once the corner gives up or closes.
    const listenUntilHeard = async (first: SongAnswer) => {
      let answer = first;
      let attempt = 0;
      for (; answer.state === 'listening' && alive(); attempt++) {
        const wait = attempt > 0 ? RETRY_SECONDS[attempt - 1] : 0;
        if (wait === undefined) {
          if (alive()) setPhase({ say: 'The singer is still busy. Open this song again later.' });
          return null;
        }
        await sleep(wait * 1000);
        if (!alive()) return null;
        answer = await sing.call({ op: 'listen', video, attempt });
      }
      return alive() ? { answer, attempt: Math.max(0, attempt - 1) } : null;
    };

    const go = async () => {
      const seconds = await openPlayer();
      if (!alive()) return;
      if (!seconds) return say('failed');

      const looked = await sing.call({ op: 'lookup', video, duration: Math.ceil(seconds) });
      if (!alive()) return;
      setTitle(looked.title ?? '');
      await loadMine();
      if (looked.approx?.length) setApprox(looked.approx);
      if (!alive()) return;
      setPhase(looked.state === 'ready' ? 'ready' : 'listening');
      const heard = await listenUntilHeard(looked);
      if (!heard) return;
      const { answer, attempt } = heard;
      if (answer.state === 'failed')
        return setPhase({ say: FAILURES[answer.failure ?? ''] ?? PROBLEM_TEXT.server });
      setSong(answer);
      setPhase('ready');
      // A song heard by ear is settled once, then every line is explained.
      if (answer.source === 'heard') {
        // The attempt the listen succeeded on, so the second listen is a different model.
        await sing.call({ op: 'settle', video, attempt }).catch(() => undefined);
        await refresh(alive);
      }
      await explainAll(alive);
    };
    go().catch((e: unknown) => say(e instanceof SongError ? e.problem : 'failed'));

    return () => {
      stopRun();
      hold.off();
      player.current?.destroy();
      player.current = null;
      mount.replaceChildren();
    };
    // `run` restarts the whole thing after a failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, run]);

  // The player's time, read four-plus times a second, lights the line and the word.
  useEffect(() => {
    if (!playerUp || !lines.length) return;
    const starts = lines.map((l) => l.start);
    const id = setInterval(() => {
      const t = player.current?.getCurrentTime() ?? 0;
      const line = currentLine(starts, t, nudge);
      const l = lines[line];
      const word = l ? currentWord(wordsOf(l.ar), l.start, l.end, t, nudge) : -1;
      setLit((was) => (was.line === line && was.word === word ? was : { line, word }));
    }, TICK_MS);
    return () => clearInterval(id);
  }, [playerUp, lines, nudge]);

  /** One save for a burst of taps: the last value waits NUDGE_SAVE_MS, and leaving the song sends it. */
  const pendingNudge = useRef<{ video: string; value: number; timer: number } | null>(null);
  const videoNow = useRef(video);
  useEffect(() => {
    videoNow.current = video;
  }, [video]);
  const saveNudge = () => {
    const p = pendingNudge.current;
    if (!p) return;
    pendingNudge.current = null;
    clearTimeout(p.timer);
    db.rpc('set_song_nudge', { p_video: p.video, p_nudge: p.value }).then(
      // A late failure from the song just left isn't this song's.
      ({ error }) => p.video === videoNow.current && setNudgeError(!!error),
      () => p.video === videoNow.current && setNudgeError(true),
    );
  };
  useEffect(() => saveNudge, [video]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeNudge = (by: 0.5 | -0.5) => {
    const next = stepNudge(nudge, by);
    setNudge(next);
    setNudgeError(false);
    if (pendingNudge.current) clearTimeout(pendingNudge.current.timer);
    pendingNudge.current = {
      video,
      value: next,
      timer: window.setTimeout(saveNudge, NUDGE_SAVE_MS),
    };
  };

  const keep = async (line: number) => {
    setKeepError(false);
    setKeeping(true);
    setPressed((p) => new Set([...p, line]));
    const { data, error } = await db.rpc('keep_song_line', { p_video: video, p_line: line });
    setKeeping(false);
    if (error) return setKeepError(true);
    setKept((k) => new Set([...k, line]));
    if (data !== true) return; // already kept: it counts once
    setSaidAt(line);
    const events = [
      ...(openSent.current ? [] : [{ kind: 'song-open' }]),
      { kind: 'song-line-kept' },
    ];
    api.saveSession({ events }).then(
      () => (openSent.current = true),
      () => undefined,
    );
  };

  const fix = async (line: number, word: number) => {
    const alive = mine();
    setFixError(null);
    try {
      await sing.call({ op: 'fix', video, line, word, after: (fixing ?? '').trim() });
      setFixing(null);
      await refresh(alive);
      focusWord(line, word);
      void explainAll(alive);
    } catch (e) {
      setFixError(e instanceof SongError ? e.problem : 'failed');
    }
  };

  const undo = async (id: string, line: number, word: number) => {
    const alive = mine();
    setFixError(null);
    try {
      await sing.call({ op: 'undo', video, fix: id });
      await refresh(alive);
      focusWord(line, word);
      void explainAll(alive);
    } catch (e) {
      setFixError(e instanceof SongError ? e.problem : 'failed');
    }
  };

  const paste = async () => {
    if (pasteBusy) return;
    const alive = mine();
    setPasteBusy(true);
    setPasteSaid(null);
    try {
      const { changed = 0, held } = await sing.call({
        op: 'paste',
        video,
        lyrics: (pasting ?? '').trim(),
      });
      setPasting(null);
      setPasteSaid({
        bad: false,
        text: changed
          ? `${changed} ${changed === 1 ? 'line now uses' : 'lines now use'} your lyrics.`
          : held
            ? 'This song has word fixes, so these lyrics can’t be laid in yet.'
            : 'Those words didn’t match what’s sung, so nothing changed.',
      });
      await refresh(alive);
      void explainAll(alive);
    } catch (e) {
      const problem = e instanceof SongError ? e.problem : 'failed';
      setPasteSaid({
        bad: true,
        text:
          problem === 'failed'
            ? 'The lyrics couldn’t be saved. Check your connection and try again.'
            : PROBLEM_TEXT[problem],
      });
    }
    setPasteBusy(false);
  };

  const latinOf = (e: { latin: string | null } | null | undefined) =>
    e?.latin ? (hebrew ? latinToHebrew(e.latin) : e.latin) : null;
  const latinLang = hebrew ? { lang: 'he', dir: 'rtl' as const } : {};
  const cant = playerError === 101 || playerError === 150;

  return (
    <section className="lesson arabic song" aria-label="The singer’s corner">
      <div className="lesson__card wood-board song__top">
        <h2 className="lesson__title">{title || 'The singer’s corner'}</h2>
        {phase === 'asking' && <p className="arabic__note">The singer is finding this one…</p>}
        {phase === 'listening' && (
          <p className="arabic__note song__listening" role="status">
            <span className="song__dots" aria-hidden="true" />
            The singer is learning this one…
          </p>
        )}
        {typeof phase === 'object' && (
          <>
            <p className="lesson__warning" role="alert">
              {phase.cant ? <Cant video={video} /> : phase.say}
            </p>
            <Button kind="plain" onClick={() => setRun((n) => n + 1)}>
              Try again
            </Button>
          </>
        )}
        {song?.dialect && <p className="song__small">Dialect: {song.dialect}</p>}
        {(song?.source === 'heard' || song?.source === 'tarab') && (
          <p className="song__small">
            {song.source === 'tarab' ? (
              <>
                Heard by ear, then matched to lyrics from the{' '}
                <a
                  href="https://huggingface.co/datasets/drelhaj/Tarab"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Tarab
                </a>{' '}
                dataset by Mo El-Haj (
                <a
                  href="https://creativecommons.org/licenses/by/4.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  CC BY 4.0
                </a>
                ).
              </>
            ) : (
              'Heard by ear, so some words may be wrong.'
            )}
            {song.lines?.some((l) => l.doubt?.length) && ' Unsure words are underlined with dots.'}{' '}
            {pasting === null && (
              <button
                ref={lyricsButton}
                type="button"
                className="song__link"
                onClick={() => setPasting('')}
              >
                I have the lyrics
              </button>
            )}
          </p>
        )}
        {(song?.source === 'heard' || song?.source === 'tarab') && pasting !== null && (
          <form
            className="song__fix"
            onSubmit={(ev) => {
              ev.preventDefault();
              void paste();
            }}
          >
            <label>
              The lyrics, pasted here
              <textarea
                lang="ar"
                dir="auto"
                rows={6}
                value={pasting}
                aria-describedby={tooLong(pasting) ? 'song-paste-long' : undefined}
                autoFocus
                onChange={(ev) => setPasting(ev.target.value)}
              />
            </label>
            {tooLong(pasting) && (
              <p id="song-paste-long" className="lesson__warning">
                Too long: {MAX_PASTE.toLocaleString('en-US')} letters at most.
              </p>
            )}
            <Button
              type="submit"
              kind="plain"
              disabled={pasteBusy || !pasting.trim() || tooLong(pasting)}
            >
              Save lyrics
            </Button>
            <button
              type="button"
              className="song__link"
              onClick={() => {
                backToLyrics.current = true;
                setPasting(null);
              }}
            >
              Cancel
            </button>
          </form>
        )}
        {pasteSaid && (
          <p
            className={pasteSaid.bad ? 'lesson__warning' : 'song__small'}
            role={pasteSaid.bad ? 'alert' : 'status'}
          >
            {pasteSaid.text}
          </p>
        )}
        {!song && approx.length > 0 && <p className="song__small">timing approximate</p>}
      </div>

      <div className="song__video" ref={host} />
      {playerError !== null && (
        <p className="lesson__warning" role="alert">
          {cant ? <Cant video={video} /> : 'The player couldn’t play this video.'}
        </p>
      )}

      {lines.length > 0 && (
        <div className="lesson__card wood-board song__lines">
          <div className="song__bar">
            <Button kind="plain" onClick={() => setHideEnglish((h) => !h)}>
              {hideEnglish ? 'Show English' : 'Hide English'}
            </Button>
            <label className="song__small">
              <input
                type="checkbox"
                checked={announce}
                onChange={(e) => setAnnounce(e.target.checked)}
              />{' '}
              Read the lit line aloud
            </label>
            <span className="song__nudge" role="group" aria-label="Timing nudge">
              <button
                type="button"
                aria-label="Earlier by half a second"
                onClick={() => changeNudge(-0.5)}
              >
                −
              </button>
              <output aria-label="Nudge in seconds">{`${nudge > 0 ? '+' : ''}${nudge} s`}</output>
              <button
                type="button"
                aria-label="Later by half a second"
                onClick={() => changeNudge(0.5)}
              >
                +
              </button>
            </span>
          </div>
          <p className="arabic__sr-only" aria-live="polite" lang="ar" dir="rtl">
            {announce ? (lines[lit.line]?.ar ?? '') : ''}
          </p>
          {/* Nothing to say when every line has its meaning: a resting call failed for nothing. */}
          {explainFailed && lines.some((_, i) => !explained[i]) && (
            <p className="song__small">
              The meanings couldn’t be written yet. They’ll fill in later.
            </p>
          )}
          {nudgeError && (
            <p className="lesson__warning" role="alert">
              The timing couldn’t be saved. It still works until you leave this song.
            </p>
          )}
          {kept.size >= KEEP_MAX && (
            <p className="song__small">You’ve kept {KEEP_MAX} lines from this song, the most.</p>
          )}
          {keepError && (
            <p className="lesson__warning" role="alert">
              That line couldn’t be kept. Try again in a moment.
            </p>
          )}
          <ol className="song__list">
            {lines.map((l, i) => {
              const e: Explained | null | undefined = explained[i];
              const here = picked?.line === i ? picked.word : -1;
              const words = wordsOf(l.ar);
              const status = (w: string) => markWords(w, known, met)[0]?.status ?? 'new';
              const gloss = (w: string) =>
                e?.words.find((x) => normalizeArabic(x.ar) === normalizeArabic(w));
              const fixed = fixes.filter((f) => f.line === i && f.word === here).pop();
              return (
                <li key={i} className={`song__line${lit.line === i ? ' is-lit' : ''}`}>
                  <p className="song__ar" lang="ar" dir="rtl">
                    {words.map((w, j) => (
                      <button
                        key={j}
                        type="button"
                        ref={(el) => {
                          if (el) wordButtons.current.set(`${i}:${j}`, el);
                          else wordButtons.current.delete(`${i}:${j}`);
                        }}
                        className={`song__word${lit.line === i && lit.word === j ? ' is-lit' : ''}${l.doubt?.includes(j) ? ' is-doubt' : ''}`}
                        aria-pressed={here === j}
                        onClick={() => {
                          setPicked(here === j ? null : { line: i, word: j });
                          setFixing(null);
                          setFixError(null);
                        }}
                      >
                        {w}
                        {l.doubt?.includes(j) && (
                          <span className="arabic__sr-only" lang="en" dir="ltr">
                            {' '}
                            (unsure)
                          </span>
                        )}
                      </button>
                    ))}
                  </p>
                  {latinOf(e) && (
                    <p className="song__latin" {...latinLang}>
                      {latinOf(e)}
                    </p>
                  )}
                  {e && !hideEnglish && <p className="song__en">{e.en}</p>}
                  {song && (
                    <div className={`song__keep${pressed.has(i) ? ' is-pressed' : ''}`}>
                      <button
                        type="button"
                        className="song__link"
                        disabled={keeping || kept.has(i) || kept.size >= KEEP_MAX}
                        onClick={() => void keep(i)}
                      >
                        {kept.has(i) ? 'Kept' : 'Keep this line'}
                      </button>
                      {saidAt === i && <ContractPaid />}
                    </div>
                  )}
                  {here >= 0 && words[here] && (
                    <div
                      className="song__panel"
                      role="group"
                      aria-label="This word"
                      onKeyDown={(ev) => {
                        if (ev.key !== 'Escape') return;
                        setPicked(null);
                        setFixing(null);
                        focusWord(i, here);
                      }}
                    >
                      <p>
                        <span lang="ar" dir="rtl" className="song__panel-ar">
                          {words[here]}
                        </span>{' '}
                        <span className={`song__status song__status--${status(words[here])}`}>
                          {status(words[here])}
                        </span>
                      </p>
                      {latinOf(gloss(words[here])) && (
                        <p {...latinLang}>{latinOf(gloss(words[here]))}</p>
                      )}
                      <p>{gloss(words[here])?.en ?? 'No meaning written yet.'}</p>
                      {fixed && (
                        <p>
                          Fixed by a player.{' '}
                          <button
                            type="button"
                            className="song__link"
                            onClick={() => void undo(fixed.id, i, here)}
                          >
                            Undo
                          </button>
                        </p>
                      )}
                      {song && fixing === null && (
                        <button type="button" className="song__link" onClick={() => setFixing('')}>
                          Fix this word
                        </button>
                      )}
                      {fixing !== null && (
                        <form
                          className="song__fix"
                          onSubmit={(ev) => {
                            ev.preventDefault();
                            void fix(i, here);
                          }}
                        >
                          <label>
                            The word as you hear it
                            <input
                              lang="ar"
                              dir="rtl"
                              value={fixing}
                              maxLength={30}
                              autoFocus
                              autoComplete="off"
                              onChange={(ev) => setFixing(ev.target.value)}
                            />
                          </label>
                          <Button type="submit" kind="plain" disabled={!fixing.trim()}>
                            Save fix
                          </Button>
                          <button
                            type="button"
                            className="song__link"
                            onClick={() => {
                              setFixing(null);
                              focusWord(i, here);
                            }}
                          >
                            Cancel
                          </button>
                        </form>
                      )}
                      {fixError && (
                        <p className="lesson__warning" role="alert">
                          {PROBLEM_TEXT[fixError]}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
