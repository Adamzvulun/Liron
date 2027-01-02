import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useRef, useState } from 'react';
import type { Db } from '../../../core/auth/db.ts';
import { FitWord } from '../ArabicText.tsx';
import type { SubjectApi } from '../../../core/subject.ts';
import { SpeechError } from '../../../core/speech.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { ContractPaid } from '../../../core/player/ContractPaid.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { judge } from '../phrases/understood.ts';
import { guardPage } from '../../../core/player/useDialogFocus.ts';
import { MIC_FAILED, useRecorder } from '../phrases/useRecorder.ts';
import { seeded } from '../lesson/questions.ts';
import type { SongLine } from './api.ts';
import {
  makeBlanks,
  parseSongItem,
  pickDue,
  songGrade,
  songItemId,
  songScore,
  songXp,
  sungBack,
  type Blank,
  type Tries,
} from './review.ts';
import { holdVideo, loadYouTube, setVoices, YT_HOST, type YtPlayer } from './youtube.ts';
import './song.css';

interface Card {
  item: string;
  video: string;
  title: string;
  /** Seconds on the player's clock where the line starts and where the next one begins. */
  from: number;
  to: number;
  words: string[];
  blanks: Blank[];
  /** Word indexes the song still doubts: shown marked, never the missing word. */
  doubt: number[];
}

type Row = Record<string, unknown>;

/**
 * The kept lines that are due, with their songs read now: a song that's gone is skipped.
 * `waiting`: a kept line's review isn't saved yet.
 */
async function loadCards(db: Db, api: SubjectApi): Promise<{ cards: Card[]; waiting: boolean }> {
  const kept = await db.from('songbook_lines').select('video_id,line').limit(200);
  if (kept.error) throw kept.error;
  const ids = (kept.data as { video_id: string; line: number }[]).map((k) =>
    songItemId(k.video_id, k.line),
  );
  const status = await api.reviewStatus(ids);
  const due = pickDue(ids, status, new Date());
  const waiting = ids.some((id) => status.get(id)?.waiting);
  const videos = [...new Set(due.map((d) => parseSongItem(d)?.video ?? ''))];
  if (!videos.length) return { cards: [], waiting };
  const [songs, book] = await Promise.all([
    db.from('songs').select('video_id,title,state,lines').in('video_id', videos),
    db.from('songbook').select('video_id,nudge').in('video_id', videos),
  ]);
  if (songs.error) throw songs.error;
  const by = new Map((songs.data as Row[]).map((s) => [s.video_id, s]));
  const nudges = new Map(
    ((book.data ?? []) as Row[]).map((b) => [b.video_id, Number(b.nudge) || 0]),
  );
  const rand = seeded(Date.now());
  const cards = due.flatMap((item) => {
    const p = parseSongItem(item);
    const s = p && by.get(p.video);
    const lines = (s?.lines ?? []) as SongLine[];
    const line = p && lines[p.line];
    if (!p || !s || s.state !== 'ready' || !line) return [];
    const blanks = makeBlanks(
      line.ar,
      lines.map((l) => l.ar),
      status.get(item)?.reps ?? 0,
      rand,
      line.doubt,
    );
    if (!blanks) return [];
    const nudge = nudges.get(p.video) ?? 0;
    const end = lines[p.line + 1]?.start ?? line.end;
    return [
      {
        item,
        video: p.video,
        title: String(s.title),
        from: Math.max(0, line.start - nudge),
        to: end - nudge,
        words: line.ar.trim().split(/\s+/),
        blanks,
        doubt: line.doubt ?? [],
      },
    ];
  });
  return { cards, waiting };
}

const SING_PROBLEM: Record<string, string> = {
  'others-first':
    'Others are practicing too, and the last checks go to them first. Go on without a check, and try again later.',
  'site-limit':
    'The listening everyone shares is used up for now. It comes back little by little. Go on without it, and try again in a while.',
  busy: 'The listening is busy. Try again in a moment.',
  'too-big': 'That was too long. Sing just this line.',
  'not-set-up': 'The listening isn’t set up here yet.',
  'signed-out': 'Singing checks need a signed-in account.',
  'not-allowed': 'Singing checks aren’t open to your account. You can go on without them.',
  resting: 'The singing check is resting for now. You can go on without it.',
};

/** A problem's own words, or the words given. */
export function SingNote({ note }: { note: string }) {
  return (
    <p className="song__small" role="status">
      {SING_PROBLEM[note] ?? note}
    </p>
  );
}

/** Sing the line back (#785): one recording goes to Groq like "Say it"; heard or not, no score. */
function SingCheck({ api, line }: { api: SubjectApi; line: string }) {
  const rec = useRecorder();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const sent = useRef<Blob | null>(null);
  const { blob, reset } = rec;
  useEffect(() => {
    if (!blob || sent.current === blob) return;
    sent.current = blob;
    let live = true;
    setBusy(true);
    api.transcribe(blob, 'song').then(
      (heard) => {
        if (!live) return;
        // A key still held from “Listening…” starts no take (#1708).
        guardPage(true);
        setBusy(false);
        reset();
        setNote(judge(heard.text, line).understood ? 'Heard it' : 'Not heard yet: try again');
      },
      (e: unknown) => {
        if (!live) return;
        // A key still held from “Listening…” starts no take (#1708).
        guardPage(true);
        setBusy(false);
        reset();
        const problem = e instanceof SpeechError ? e.problem : 'failed';
        setNote(
          SING_PROBLEM[problem] ? problem : 'The listening didn’t work just now. Try again later.',
        );
      },
    );
    return () => {
      live = false;
    };
  }, [api, blob, reset, line]);
  if (rec.state === 'unsupported') return null;
  const recording = rec.state === 'recording';
  return (
    <div>
      <Button
        kind="plain"
        // Not `disabled`: the keyboard keeps its place while it starts and listens (#1708).
        busy={busy || rec.state === 'starting'}
        aria-pressed={recording}
        onClick={() => {
          setNote('');
          if (recording) rec.stop();
          else void rec.start();
        }}
      >
        {busy ? 'Listening…' : recording ? '■ Stop' : '🎙 Sing it'}
      </Button>
      {rec.state === 'denied' && (
        <p className="song__small" role="alert">
          The microphone is off for this site.
        </p>
      )}
      {rec.state === 'missing' && (
        <p className="song__small" role="alert">
          No microphone found.
        </p>
      )}
      {rec.state === 'failed' && (
        <p className="song__small" role="alert">
          {MIC_FAILED}
        </p>
      )}
      <SingNote note={note} />
    </div>
  );
}

/**
 * One card: YouTube's player plays the line (from its start to the next line's, then pauses) with
 * nothing drawn over it, and the line is written below with its missing word or words to choose.
 */
function CardView({
  api,
  card,
  before,
  onDone,
  onRemove,
}: {
  api: SubjectApi;
  card: Card;
  before: readonly boolean[];
  onDone: (tries: Tries[]) => void;
  onRemove: () => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const openConfirm = (open: boolean) => {
    setConfirming(open);
    setRemoveFailed(false);
    // Closing unmounts the focused button: focus goes back to the one that opened it.
    if (!open) queueMicrotask(() => removeButton.current?.focus());
  };
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YtPlayer | null>(null);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState<Tries[]>([]);
  const [wrong, setWrong] = useState<string[]>([]);
  const blank = card.blanks[done.length];
  useRound(done.length > 0 || wrong.length > 0);
  const choicesEl = useRef<HTMLDivElement>(null);

  // A disabled wrong choice would drop focus: it moves to the first one left.
  useEffect(() => {
    if (wrong.length)
      choicesEl.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [wrong]);

  const hold = useRef<ReturnType<typeof holdVideo>>(undefined);
  const play = () => hold.current?.clip(card.from, card.to);

  useEffect(() => {
    let live = true;
    const mount = host.current;
    if (!mount) return;
    const el = document.createElement('div');
    mount.replaceChildren(el);
    const held = (hold.current = holdVideo());
    loadYouTube().then(
      (yt) => {
        if (!live) return;
        const p = new yt.Player(el, {
          videoId: card.video,
          host: YT_HOST,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0 },
          events: {
            onReady: () => {
              if (!live) return;
              player.current = p;
              held.ready(p);
              setVoices(p);
              setReady(true);
              play();
            },
            onStateChange: held.changed,
            onError: () => live && setPlayerFailed(true),
          },
        });
      },
      () => live && setPlayerFailed(true),
    );
    return () => {
      live = false;
      held.off();
      player.current?.destroy();
      player.current = null;
      mount.replaceChildren();
    };
    // The card is keyed by its item: a new card is a new player.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = (choice: string) => {
    if (!blank) return;
    if (choice === blank.answer) {
      const tries: Tries = wrong.length === 0 ? 1 : 2;
      setWrong([]);
      return setDone([...done, tries]);
    }
    if (wrong.length === 0) return setWrong([choice]);
    setWrong([]);
    setDone([...done, null]); // the second miss: shown, graded Again
  };
  const finished = done.length === card.blanks.length;
  const hidden = new Map(card.blanks.map((b, i) => [b.at, i]));

  return (
    <>
      <p className="song__small">{card.title}</p>
      <div className="song__video" ref={host} />
      {playerFailed && (
        <p className="lesson__warning" role="alert">
          The player couldn’t play this video. You can still pick the missing word.
        </p>
      )}
      <Button kind="plain" onClick={play} disabled={!ready}>
        ▶ Hear the line
      </Button>
      <p className="song__ar" lang="ar" dir="rtl">
        {card.words.map((w, i) => {
          const b = hidden.get(i);
          return b === undefined || b < done.length ? (
            <span key={i} className={card.doubt.includes(i) ? 'is-doubt' : undefined}>
              {w}
              {card.doubt.includes(i) && (
                <span className="arabic__sr-only" lang="en" dir="ltr">
                  {' '}
                  (unsure)
                </span>
              )}
            </span>
          ) : (
            <span key={i} role="img" aria-label="missing word">
              ____
            </span>
          );
        })}
      </p>
      {card.doubt.length > 0 && (
        <p className="song__small">
          Some words may be wrong. Unsure words are underlined with dots.
        </p>
      )}
      {blank && !finished && (
        <div className="arabic__choices is-words" lang="ar" dir="rtl" ref={choicesEl}>
          {blank.choices.map((c) => (
            <button
              key={c}
              type="button"
              className={`arabic__choice${wrong.includes(c) ? ' is-wrong' : ''}`}
              disabled={wrong.includes(c)}
              onClick={() => answer(c)}
            >
              <FitWord>{c}</FitWord>
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite">
        {wrong.length > 0 && (
          <p className="arabic__bad">Not quite. Listen again and try once more.</p>
        )}
        {finished && (
          <>
            <p className={done.every(Boolean) ? 'arabic__good' : 'arabic__bad'}>
              {done.every((t) => t === 1)
                ? 'Right!'
                : done.every(Boolean)
                  ? 'Right this time.'
                  : 'Not this time. Here is the line.'}
            </p>
            {sungBack(done) && <ComboMark before={before} />}
            <SingCheck api={api} line={card.words.join(' ')} />
            <Button onClick={() => onDone(done)} autoFocus>
              Next
            </Button>
          </>
        )}
      </div>
      {confirming ? (
        <div
          role="group"
          aria-label="Remove this line"
          onKeyDown={(e) => e.key === 'Escape' && openConfirm(false)}
        >
          <p>Remove this line from your kept lines?</p>
          <Button
            kind="plain"
            disabled={removing}
            onClick={() => {
              setRemoving(true);
              void onRemove().then((ok) => {
                setRemoving(false);
                if (!ok) setRemoveFailed(true);
              });
            }}
            autoFocus
          >
            Yes, remove it
          </Button>
          <Button kind="plain" onClick={() => openConfirm(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button kind="plain" ref={removeButton} onClick={() => openConfirm(true)}>
          Remove this line
        </Button>
      )}
      {removeFailed && (
        <p className="lesson__warning" role="alert">
          The line couldn’t be removed. Try again in a moment.
        </p>
      )}
    </>
  );
}

/** Review of the kept lines that are due (#527): each plays from its video, one word missing. */
export function SongReview({ api, db, onClose }: { api: SubjectApi; db: Db; onClose: () => void }) {
  const [cards, setCards] = useState<Card[] | 'failed' | null>(null);
  const [all, setAll] = useState<Tries[][]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [started] = useState(() => lessonNow());
  const heading = useRef<HTMLParagraphElement>(null);
  // Each new card starts at its heading, for a screen reader and the keyboard.
  const count = Array.isArray(cards) ? cards.length : 0;
  useEffect(() => {
    if (all.length || count) heading.current?.focus();
  }, [all.length, count]);

  useEffect(() => {
    let live = true;
    loadCards(db, api).then(
      (got) => {
        if (!live) return;
        setCards(got.cards);
        setWaiting(got.waiting);
      },
      () => live && setCards('failed'),
    );
    return () => {
      live = false;
    };
  }, [api, db]);

  const save = (got: Tries[][], cards: Card[]) =>
    api
      .saveSession({
        reviews: cards.map((c, i) => ({ itemId: c.item, grade: songGrade(got[i] ?? [null]) })),
        results: cards.map((c, i) => ({
          skill: 'listen',
          itemId: c.item,
          score: songScore(got[i] ?? [null]),
        })),
        xp: songXp(got),
        minutes: (lessonNow() - started) / 60000,
        events: [{ kind: 'song-review' }],
        at: new Date(),
      })
      .then(
        () => undefined,
        () => setSaveFailed(true),
      );

  const next = (tries: Tries[]) => {
    const got = [...all, tries];
    setAll(got);
    if (Array.isArray(cards) && got.length >= cards.length) save(got, cards);
  };

  /** Drops the card's line from the songbook; what it earned stays. The review ends if it was the last. */
  const remove = async (c: Card) => {
    const p = parseSongItem(c.item);
    const { error } = await db.rpc('unkeep_song_line', { p_video: p?.video, p_line: p?.line });
    if (error || !Array.isArray(cards)) return false;
    const rest = cards.filter((x) => x !== c);
    setCards(rest);
    if (all.length && all.length >= rest.length) save(all, rest);
    return true;
  };

  const card = Array.isArray(cards) ? cards[all.length] : undefined;
  const right = all.filter(sungBack).length;
  // The review saves only after its last line.
  useRound(!!card && all.length > 0);
  return (
    <section className="lesson arabic song" aria-label="Sing it back">
      <div className="lesson__card wood-board">
        <p className="lesson__kicker" ref={heading} tabIndex={-1}>
          Sing it back
          {Array.isArray(cards) && card && ` · line ${all.length + 1} of ${cards.length}`}
        </p>
        {cards === null && <p className="arabic__loading">Tuning the oud…</p>}
        {cards === 'failed' && (
          <p className="lesson__warning" role="alert">
            Your kept lines couldn’t be loaded. Go back and try again in a moment.
          </p>
        )}
        {Array.isArray(cards) && !cards.length && (
          <>
            <p>No kept lines are due. Come back later.</p>
            {waiting && <NotSaved api={api} />}
          </>
        )}
        {card && (
          <CardView
            key={card.item}
            api={api}
            card={card}
            before={all.map(sungBack)}
            onDone={next}
            onRemove={() => remove(card)}
          />
        )}
        {Array.isArray(cards) && cards.length > 0 && !card && (
          <>
            <p className="arabic__pct">
              {right} / {cards.length}
            </p>
            <p>Lines sung back right.</p>
            {!saveFailed && <p className="arabic__xp">+{songXp(all)} XP</p>}
          </>
        )}
        <Button kind="plain" onClick={onClose}>
          Back to the songbook
        </Button>
        {Array.isArray(cards) && cards.length > 0 && !card && (
          <>
            <ContractPaid />
            <NotSaved api={api} result />
          </>
        )}
      </div>
    </section>
  );
}
