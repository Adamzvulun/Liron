import { useEffect, useRef, useState } from 'react';
import { useRound } from '../../../core/ui/leaveRound.ts';
import { useMedia } from '../../../core/useMedia.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { lettersUpTo, LESSONS, LETTERS, type Letter } from '../letters.ts';
import { metIds, parseProgress, type ArabicProgress } from '../progress.ts';
import { seeded } from '../lesson/questions.ts';
import { isSecondTap } from '../doubleTap.ts';
import { guardPage } from '../../../core/player/useDialogFocus.ts';
import { extend, gridFrom, judgeInk, missText, type Ink, type Verdict } from './trace.ts';
import { drawGlyph, FONT, GRID, glyphGrid, PAD, prepareShapes, rivalsOf } from './glyph.ts';
import { ComboMark } from '../../../core/progress/ComboMark.tsx';
import { comboBonus } from '../../../core/progress/combo.ts';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { lessonNow } from '../../../core/pause.ts';
import { Spell } from './Spell.tsx';
import { focusStation } from '../../../core/ui/screenFocus.ts';
import { spellOpen } from './spell.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

/** Letters in a slate session; each is traced, then written from memory. */
export const SLATE_LETTERS = 5;
const INK = 22;
/** What the ink could be taken for: every single letter but ء, a small shape like many heads. */
const SHAPES = LETTERS.map((l) => l.letter).filter((l) => l.length === 1 && l !== 'ء');
/** How far (CSS px) a second tap’s finger can wobble before it is a stroke. */
const WOBBLE = 10;

type Step = 'trace' | 'free';
interface Attempt {
  letter: Letter;
  step: Step;
  score: Verdict;
}

/** The letters you've met, the newest lesson's first, in a shuffled order. */
function slateLetters(p: ArabicProgress, seed: number): Letter[] {
  const rand = seeded(seed);
  const met = lettersUpTo(p.done ? LESSONS.length : p.lesson).filter(
    (l) => metIds(p).includes(l.id) && l.letter.length === 1,
  );
  const newest = met.filter((l) => l.lesson === Math.max(...met.map((m) => m.lesson)));
  // Then the letters you've never written from memory (#174), then the rest.
  const unwritten = met.filter((l) => !newest.includes(l) && !p.written.includes(l.id));
  const rest = met.filter((l) => !newest.includes(l) && !unwritten.includes(l));
  const mix = <T,>(a: T[]) => a.map((x) => [rand(), x] as const).sort((x, y) => x[0] - y[0]);
  return [...mix(newest), ...mix(unwritten), ...mix(rest)]
    .map(([, l]) => l)
    .slice(0, SLATE_LETTERS);
}

/**
 * The slate (#41): trace a letter you know over a faint guide, then write it from memory.
 * A rough shape check, not handwriting recognition: no stroke order, room for a shaky hand, and
 * from memory any place and size (#1848).
 */

/** Writing is slow: 4 XP per good shape keeps the slate near 10 XP a minute (2026-11-04 review). */
const XP_PER_SHAPE = 4;
const passed = (a: Attempt) => a.score.passed;
const xpOf = (all: Attempt[]) =>
  all.filter(passed).length * XP_PER_SHAPE + comboBonus(all.map(passed));
export function Slate({ api }: { api: SubjectApi }) {
  const [progress, setProgress] = useState<ArabicProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState<Step>('trace');
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [score, setScore] = useState<Verdict | null>(null);
  const [started] = useState(() => lessonNow());
  const [saved, setSaved] = useState<'no' | 'yes' | 'failed'>('no');
  /** Once every letter is met, the slate asks which practice; null until it's chosen. */
  const [practice, setPractice] = useState<'trace' | 'spell' | null>(null);

  useEffect(() => prepareShapes(SHAPES), []);

  // A choice and “Next” go with their card: a keyboard left nowhere goes on from the new one
  // (#1945). Not at the station’s opening, which has its own.
  useEffect(
    () => (practice || index || step === 'free' ? focusStation() : undefined),
    [practice, index, step],
  );

  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => {
        if (!live) return;
        const p = parseProgress(s);
        setProgress(p);
        setLetters(slateLetters(p, Date.now()));
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  useRound(index < letters.length && (attempts.length > 0 || score !== null));
  if (failed) return <FailedCard>The inn’s ledger couldn’t be read.</FailedCard>;
  if (!progress) return <p className="arabic__loading">Lighting the lamps…</p>;
  if (!letters.length)
    return (
      <p className="lesson__card wood-board">
        Meet your first letters at the scribe’s table, then come back to the slate.
      </p>
    );

  if (practice === 'spell') return <Spell api={api} />;
  if (practice === null && spellOpen(metIds(progress)))
    return (
      <section className="lesson arabic" aria-label="The slate">
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The slate</p>
          <h2 className="lesson__subtitle">What will you write?</h2>
          <div className="lesson__actions">
            <Button onClick={() => setPractice('trace')}>Trace the letters</Button>
            <Button onClick={() => setPractice('spell')}>Spell it</Button>
          </div>
        </div>
      </section>
    );

  const done = index >= letters.length;
  const letter = letters[index];

  const finish = (all: Attempt[]) => {
    const byLetter = new Map<string, number>();
    for (const a of all) {
      const now = byLetter.get(a.letter.id) ?? 0;
      byLetter.set(a.letter.id, now + (a.score.passed ? (a.step === 'free' ? 0.6 : 0.4) : 0));
    }
    const at = new Date();
    // A letter written from memory counts toward the Traveler rank, once and for good (#174).
    const fromMemory = all
      .filter((a) => a.step === 'free' && a.score.passed)
      .map((a) => a.letter.id);
    const state = progress && {
      ...progress,
      written: [...new Set([...progress.written, ...fromMemory])],
    };
    (async () => {
      await api.saveSession({
        ...(state && { state }),
        results: [...byLetter].map(([itemId, score]) => ({ skill: 'write', itemId, score })),
        xp: xpOf(all),
        minutes: (lessonNow() - started) / 60000,
        events: [{ kind: 'slate' }],
        at,
      });
    })().then(
      () => setSaved('yes'),
      () => setSaved('failed'),
    );
  };

  const next = () => {
    if (!letter || !score) return;
    const all = [...attempts, { letter, step, score }];
    setAttempts(all);
    setScore(null);
    if (step === 'trace') setStep('free');
    else {
      setStep('trace');
      setIndex(index + 1);
      if (index + 1 >= letters.length) finish(all);
    }
  };

  return (
    <section className="lesson arabic" aria-label="The slate">
      {saved === 'failed' && <NotSaved api={api} />}
      {!done && letter && (
        <div className="lesson__card wood-board arabic__slate">
          <p className="lesson__kicker">
            The slate · letter {index + 1} of {letters.length} ·{' '}
            {step === 'trace' ? 'trace it' : 'from memory'}
          </p>
          <h2 className="lesson__subtitle">
            {step === 'trace' ? 'Trace the letter' : 'Now write it without the guide'}
          </h2>
          <p className="arabic__bridge">
            {/* From memory means without the letter to copy: only its name and its Hebrew
                cousin (review, 2026-11-19). */}
            {step === 'trace' && (
              <>
                <bdi lang="ar" dir="rtl" className="arabic__slate-model">
                  {letter.letter}
                </bdi>{' '}
                ·{' '}
              </>
            )}
            {letter.nameLatin} · like <bdi lang="he">{letter.hebrew}</bdi>
          </p>
          <Pad
            key={`${letter.id}-${step}`}
            letter={letter.letter}
            guide={step === 'trace'}
            score={score}
            onCheck={(ink) => {
              const shape = glyphGrid(letter.letter);
              if (!shape) return;
              const rivals = rivalsOf(letter.letter, SHAPES);
              setScore(judgeInk(shape, ink, step === 'trace' ? 'trace' : 'free', rivals));
            }}
            onClear={() => setScore(null)}
          />
          {score && (
            <div className="arabic__feedback" aria-live="polite" data-held>
              <p className={score.passed ? 'arabic__good' : 'arabic__bad'}>
                {score.passed ? (
                  'Good shape!'
                ) : score.miss === 'other' ? (
                  <>
                    This could be read as another letter: <bdi lang="ar">{score.like}</bdi>. Look at
                    the right one and try again.
                  </>
                ) : (
                  missText(score)
                )}
              </p>
              {score.passed && <ComboMark before={attempts.map(passed)} />}
              <Button onClick={next} autoFocus>
                Next
              </Button>
            </div>
          )}
        </div>
      )}
      {done && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The slate · done</p>
          <p className="arabic__pct">
            {attempts.filter((a) => a.score.passed).length} / {attempts.length}
          </p>
          <p>Shapes that looked right. Writing helps the letters stick when you read.</p>
          <p className="arabic__xp">+{xpOf(attempts)} XP</p>
          <NextStep />
        </div>
      )}
    </section>
  );
}

/** The drawing pad: a faint guide letter (when tracing) and your ink. */
export function Pad({
  letter,
  guide,
  score,
  onCheck,
  onClear,
}: {
  letter: string;
  guide: boolean;
  score: Verdict | null;
  onCheck: (ink: Ink) => void;
  /** The slate’s, to take the verdict back. Without it, a judged try has no “Clear” (#1916). */
  onClear?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const inkRef = useRef<HTMLCanvasElement | null>(null);
  /** The one pointer writing: where it last was, and where a held-back press began. */
  const drawing = useRef<{
    id: number;
    x: number;
    y: number;
    held: { x: number; y: number } | null;
    /** A touch’s: the ink before it, for a pen to bring back. */
    before: { ink: ImageData; inked: boolean; strokes: number } | null;
  } | null>(null);
  /** Each stroke’s points: the check tells a dot from the body by them. */
  const strokes = useRef<[number, number][][]>([]);
  const recolored = useRef(false);
  const [inked, setInked] = useState(false);
  // Either change redraws the pad at once; the second is for a theme changed inside high contrast.
  const high = useMedia('(forced-colors: active)');
  useMedia('(prefers-color-scheme: dark)');

  // The ink lives on its own canvas at the pad's size, so the check never sees the guide.
  const ink = () => {
    if (!inkRef.current) {
      const c = document.createElement('canvas');
      c.width = PAD;
      c.height = PAD;
      inkRef.current = c;
    }
    return inkRef.current;
  };

  // Windows high contrast (#1314): the browser repaints the pad, never what a canvas drew.
  // A canvas also keeps the first theme's system colors, so CSS resolves them for it.
  const system = (name: string) => {
    const c = ref.current;
    if (!c) return name;
    c.style.color = name;
    const color = getComputedStyle(c).color;
    // Left on, it colors the pad's forced frame too.
    c.style.color = '';
    return color;
  };
  const inkColor = () => (high ? system('CanvasText') : '#2a170c');

  const paint = () => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    g.clearRect(0, 0, PAD, PAD);
    // High contrast turned on or off, or its theme changed: the ink already drawn follows.
    const own = ink().getContext('2d');
    if (own && (high || recolored.current)) {
      own.save();
      own.globalCompositeOperation = 'source-in';
      own.fillStyle = inkColor();
      own.fillRect(0, 0, PAD, PAD);
      own.restore();
      recolored.current = high;
    }
    if (!high) {
      if (guide || score)
        drawGlyph(g, letter, score ? 'rgba(46,143,90,0.35)' : 'rgba(42,23,12,0.16)');
      g.drawImage(ink(), 0, 0);
      return;
    }
    // The system's colors can be close to each other, so the shapes differ too: the guide is a
    // dashed line under your ink, the letter after Check a whole line over it, edged to show.
    if (guide && !score) drawGlyph(g, letter, system('GrayText'), { width: 3, dash: [8, 6] });
    g.drawImage(ink(), 0, 0);
    if (!score) return;
    drawGlyph(g, letter, system('Canvas'), { width: 8 });
    drawGlyph(g, letter, system('Highlight'), { width: 4 });
  };

  useEffect(() => {
    let live = true;
    document.fonts.load(FONT, letter).then(
      () => live && paint(),
      () => live && paint(),
    );
    return () => {
      live = false;
    };
  });

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * PAD) / r.width, y: ((e.clientY - r.top) * PAD) / r.height };
  };
  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const g = ink().getContext('2d');
    if (!g) return;
    g.strokeStyle = inkColor();
    g.lineWidth = INK;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
    g.stroke();
    // Held in the pad: past its edge nothing is drawn.
    const kept = (v: number) => Math.min(PAD, Math.max(0, v));
    extend(strokes.current, [kept(to.x), kept(to.y)]);
    paint();
  };
  const dot = (p: { x: number; y: number }) => {
    strokes.current.push([[p.x, p.y]]);
    // A line of no length paints nothing, round caps or not: a hair's length is the dot (#1323).
    stroke(p, { x: p.x + 0.01, y: p.y });
    setInked(true);
  };
  // Up, canceled or capture lost: the pad is free again.
  const lift = (e: React.PointerEvent) => {
    if (drawing.current?.id === e.pointerId) drawing.current = null;
  };

  return (
    <div className="arabic__pad-wrap">
      <canvas
        ref={ref}
        className="arabic__pad"
        width={PAD}
        height={PAD}
        aria-label={guide ? 'Trace the letter here' : 'Write the letter here'}
        onPointerDown={(e) => {
          // Only the main button writes: a right or middle click leaves nothing.
          if (score || e.button !== 0) return;
          // A second finger or a resting palm waits (#1329). Capture, not the ref, says whether
          // the first is still there, so a lift that never arrived can't block the pad.
          const writing = drawing.current;
          // A pen takes over from a touch: the palm usually lands first, and its ink goes.
          const busy = !!writing && e.currentTarget.hasPointerCapture(writing.id);
          const palm = busy && e.pointerType === 'pen' ? writing?.before : null;
          if (busy && !palm) return;
          const g = ink().getContext('2d');
          if (palm) {
            g?.putImageData(palm.ink, 0, 0);
            strokes.current.length = palm.strokes;
            setInked(palm.inked);
            paint();
          }
          const before =
            e.pointerType === 'touch' && g
              ? { ink: g.getImageData(0, 0, PAD, PAD), inked, strokes: strokes.current.length }
              : null;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = at(e);
          // A double tap on “Next” lands here: no dot, unless it moves off and is a stroke.
          const held = isSecondTap(e) ? { x: e.clientX, y: e.clientY } : null;
          drawing.current = { id: e.pointerId, ...p, held, before };
          if (!held) dot(p);
        }}
        onPointerMove={(e) => {
          const from = drawing.current;
          if (from?.id !== e.pointerId) return;
          if (from.held) {
            if (Math.hypot(e.clientX - from.held.x, e.clientY - from.held.y) < WOBBLE) return;
            from.held = null;
            strokes.current.push([[from.x, from.y]]);
            setInked(true);
          }
          const p = at(e);
          stroke(from, p);
          drawing.current = { ...from, ...p };
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
        onLostPointerCapture={lift}
      />
      {/* “Check” goes with the verdict and what is left slides under the finger: held (#1916). */}
      <div className="lesson__actions" data-held>
        {(!score || onClear) && (
          <Button
            kind="plain"
            onClick={() => {
              // Ends a stroke still held, so a pen can’t bring back what was cleared.
              drawing.current = null;
              ink().getContext('2d')?.clearRect(0, 0, PAD, PAD);
              strokes.current = [];
              setInked(false);
              onClear?.();
              paint();
            }}
          >
            Clear
          </Button>
        )}
        {!score && (
          <Button
            disabled={!inked}
            onClick={() => {
              // An Enter or Space still held, or doubled, presses nothing on the verdict (#1945).
              guardPage();
              const g = ink().getContext('2d');
              const read = g?.getImageData(0, 0, PAD, PAD).data;
              if (read) onCheck({ ...gridFrom(read, PAD, PAD, GRID), strokes: strokes.current });
            }}
          >
            Check
          </Button>
        )}
      </div>
    </div>
  );
}
