import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { parseProgress, unlockedChars, type MorseProgress } from '../lesson/progress.ts';
import { scoreCopy, type RunScore } from '../lesson/score.ts';
import { readAsked } from './asked.ts';
import { decode, shownWpm, START_DIT_MS, wpmFor, type Decoded, type Mark } from './decoder.ts';
import { analyseFist, STEADY, type Fist, type Measure } from './fist.ts';
import {
  applyDrill,
  drillText,
  keyableWords,
  reportDrill,
  WORD_DRILL,
  wordDrillText,
  xpForDrill,
  savedDit,
} from './drill.ts';
import {
  applyLamp,
  LAMP_PASS,
  LAMP_WORDS,
  LAMP_XP,
  lampOpen,
  lampPassed,
  lampResult,
  lampText,
  reportLamp,
  wordsRight,
  type LampResult,
} from './lampSignal.ts';
import { MORSE_CHARS, sendable, units } from '../code.ts';
import { lessonAt, lessonNow } from '../../../core/pause.ts';
import { KEYER_DIT_MS } from '../ranks.ts';
import { useDeskAudio, type Audio } from './deskAudio.ts';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';
import { noticeSpot } from '../../../core/ui/noticeSpot.ts';
import { useRound } from '../../../core/ui/leaveRound.ts';
import '../lesson/lesson.css';
import './send.css';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { REPLAY_NOT_SAVED, usePlayingAgain, useDoneBefore } from '../../../core/road/replay.ts';
import { ReplayEnd } from '../../../core/road/ReplayEnd.tsx';
import { Button } from '../../../core/ui/Button.tsx';
import { spaceIsForButton } from '../../../core/ui/spaceKey.ts';
import { FailedCard } from '../../../core/ui/FailedCard.tsx';
import { useAfresh } from '../../../core/road/roadHere.ts';
import { guardTap, tapHeldBack } from '../../../core/player/useDialogFocus.ts';
import { isLost, moveFocus } from '../../../core/ui/screenFocus.ts';

// The telegraph table (#35, #36, #37): key a short text with the space bar or the brass key,
// hear it as you key, watch the tower read it, then see how clean your fist is.

type Stage =
  | { kind: 'intro' }
  | { kind: 'keying'; text: string; lamp?: boolean; words?: boolean }
  | {
      kind: 'result';
      text: string;
      decoded: Decoded;
      score: RunScore;
      fist: Fist;
      xp: number;
      /** A word drill: how many of its words the tower read. */
      words?: number;
    }
  | { kind: 'lamp-intro' }
  | { kind: 'lamp-result'; text: string; decoded: Decoded; result: LampResult; xp: number };

/** Seconds of keying shown on the timing strip. */
const STRIP_SECONDS = 8;

export function SendDrill({
  api,
  start,
  onWire,
}: {
  api: SubjectApi;
  start?: 'lamp';
  /** Opens the wire to a friend (task 3.6); offered once the player has a friend. */
  onWire?: () => void;
}) {
  const afresh = useAfresh();
  const replay = usePlayingAgain() !== null;
  const [hasFriend, setHasFriend] = useState(false);
  useEffect(() => {
    let live = true;
    api.wire.friends().then(
      (f) => live && setHasFriend(f.length > 0),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api]);
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [stage, setStage] = useState<Stage>({ kind: start === 'lamp' ? 'lamp-intro' : 'intro' });
  const audio = useDeskAudio();
  // The door to the next screen goes with the old one: a keyboard’s focus goes to its heading.
  useEffect(() => {
    if (stage.kind !== 'intro' && stage.kind !== 'lamp-intro') return;
    if (isLost(document.activeElement)) moveFocus(document.querySelector('section.lesson h2'));
  }, [stage.kind]);

  useEffect(() => {
    let live = true;
    api.loadState().then(
      (s) => live && setProgress(parseProgress(s)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) {
    return <FailedCard>The tower’s records couldn’t be read.</FailedCard>;
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  const letters = unlockedChars(progress);
  const startDitMs = progress.sending.ditMs ?? START_DIT_MS;

  // The second tap of a double tap on a way to the desk presses no button there.
  const begin = () => {
    if (afresh()) return;
    guardTap();
    void audio()?.tone.unlock();
    setStage({ kind: 'keying', text: drillText(letters) });
  };
  // Key whole words once enough common words use only your letters.
  const wordsReady = keyableWords(letters).length >= WORD_DRILL;
  const beginWords = () => {
    if (afresh()) return;
    const text = wordDrillText(letters);
    if (!text) return;
    guardTap();
    void audio()?.tone.unlock();
    setStage({ kind: 'keying', text, words: true });
  };

  const lampReady = lampOpen(progress, MORSE_CHARS.length);
  const beginLamp = () => {
    if (afresh()) return;
    guardTap();
    void audio()?.tone.unlock();
    setStage({ kind: 'keying', text: lampText(), lamp: true });
  };
  // A double tap on a way between practice and the trial presses nothing on the screen it opens.
  const show = (kind: 'intro' | 'lamp-intro') => {
    guardTap();
    setStage({ kind });
  };
  const finishLamp = (text: string, decoded: Decoded, seconds: number) => {
    const result = lampResult(text, decoded);
    const first = result.passed && !lampPassed(progress);
    const next = applyLamp(progress, result);
    setStage({
      kind: 'lamp-result',
      text,
      decoded,
      result,
      xp: first ? LAMP_XP.pass : LAMP_XP.try,
    });
    // At once: a save that fails is kept and sent again, with its event (#1698).
    setProgress(next);
    reportLamp(api, progress, next, result, seconds).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  const finish = (text: string, decoded: Decoded, seconds: number, words?: boolean) => {
    const score = scoreCopy(units(text), units(decoded.text));
    const fist = analyseFist(decoded);
    // A drill the tower mostly couldn't read says little about your speed: keep the last one.
    const next = applyDrill(
      progress,
      score.accuracy >= 0.5 ? decoded.ditMs : (progress.sending.ditMs ?? decoded.ditMs),
    );
    setProgress(next);
    setStage({
      kind: 'result',
      text,
      decoded,
      score,
      fist,
      xp: xpForDrill(score),
      ...(words && { words: wordsRight(text.split(' '), decoded.text.split(' ')) }),
    });
    reportDrill(api, next, score, seconds).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  return (
    <section className="lesson send" aria-label="Sending practice">
      {/* Always there, outside a replay: a send with no answer has not failed yet (#1887). */}
      {replay ? (
        saveFailed && (
          <p className="lesson__warning" role="alert">
            {REPLAY_NOT_SAVED}
          </p>
        )
      ) : (
        <NotSaved api={api} />
      )}
      {stage.kind === 'intro' && (
        <div className="lesson__card wood-board lesson__start">
          <p className="lesson__kicker">The telegraph table · straight key</p>
          <h2 className="lesson__title">Send with your own hand</h2>
          <p>
            Key the letters shown, one press for each dit and dah. Hold the <kbd>space bar</kbd>, or
            the brass key on a phone. You’ll hear it as you key.
          </p>
          <p className="lesson__note">
            Go at a pace you can keep clean: the tower learns your speed. Your letters:{' '}
            {letters.join(' ')}
          </p>
          <Button onClick={begin}>Sit at the key</Button>
          {wordsReady && (
            <Button kind="plain" onClick={beginWords}>
              Key {WORD_DRILL} words
            </Button>
          )}
          {lampReady && (
            <Button kind="plain" onClick={() => show('lamp-intro')}>
              {lampPassed(progress) ? 'The Lamp Signal · passed' : 'Trial · The Lamp Signal'}
            </Button>
          )}
          {hasFriend && onWire && (
            <Button kind="plain" onClick={onWire}>
              Key to a friend
            </Button>
          )}
        </div>
      )}
      {stage.kind === 'lamp-intro' && (
        <LampIntro
          ready={lampReady}
          passed={lampPassed(progress)}
          onBegin={beginLamp}
          onPractice={() => show('intro')}
        />
      )}
      {stage.kind === 'keying' && (
        <Keying
          key={stage.text}
          asks
          text={stage.text}
          startDitMs={startDitMs}
          audio={audio}
          onDone={(read, seconds) =>
            stage.lamp
              ? finishLamp(stage.text, read, seconds)
              : finish(stage.text, read, seconds, stage.words)
          }
        />
      )}
      {stage.kind === 'result' && (
        <Result stage={stage} onAgain={stage.words === undefined ? begin : beginWords} />
      )}
      {stage.kind === 'lamp-result' && (
        <LampResultCard stage={stage} onAgain={beginLamp} onPractice={() => show('intro')} />
      )}
    </section>
  );
}

/** Says whether the text is longer than its window (send.css pads it then). */
function measure(box: HTMLElement) {
  const last = [...box.querySelectorAll<HTMLElement>('.send__char')].at(-1);
  if (last) box.toggleAttribute('data-long', last.offsetTop + last.offsetHeight > box.clientHeight);
}

/** The row of the letter asked for on top of its window, or second where three rows show. */
function follow(box: HTMLElement, here: HTMLElement, behavior?: ScrollBehavior) {
  measure(box);
  const row = here.offsetHeight + parseFloat(getComputedStyle(box).rowGap);
  const top = here.offsetTop - (box.clientHeight > 3 * here.offsetHeight ? row : 0);
  box.scrollTo({ top, behavior });
}

export function Keying({
  text,
  startDitMs,
  audio,
  onDone,
  free = false,
  onEdge,
  readLabel = 'The tower reads',
  asks = false,
}: {
  text: string;
  startDitMs: number;
  audio: () => Audio | null;
  /** What the tower read, the same reading the screen showed. */
  onDone: (read: Decoded, seconds: number) => void;
  /**
   * Key anything (the Radio Room's own-news turn, ADR 0037): no line to copy, so it never ends
   * by itself; Done ends it. `text` is ignored.
   */
  free?: boolean;
  /**
   * Each edge of the key as it happens, at ms since the first press: the wire sends them to a
   * friend (task 3.6). With it, there's nothing to finish: Done is hidden.
   */
  onEdge?: (down: boolean, t: number) => void;
  /** What the reading above the strip is called. */
  readLabel?: string;
  /** Leaving asks first once something is keyed. The radio rooms ask by their own turns. */
  asks?: boolean;
}) {
  const [marks, setMarks] = useState<Mark[]>([]);
  /** 1 after the second half of a double tap keyed a mark: that one alone is nothing to lose. */
  const [stray, setStray] = useState(0);
  useRound(asks && marks.length > stray);
  const [downAt, setDownAt] = useState<number | null>(null);
  // A lesson’s clock stands still under the message form; the wire’s is the friend’s too, and runs.
  const live = !!onEdge;
  const [now, setNow] = useState(() => (live ? performance.now() : lessonNow()));
  /** An event’s `timeStamp` on the clock this desk keeps. */
  const keyTime = useCallback((stamp: number) => (live ? stamp : lessonAt(stamp)), [live]);
  const started = useRef<number | null>(null);
  const finished = useRef(false);
  /** When the key went down, if it's down (a ref, so quick presses never see a stale value). */
  const down = useRef<number | null>(null);
  /** The finger or mouse holding the brass key: another finger lifting doesn't let it go. */
  const pointer = useRef<number | null>(null);

  // From the first press the key and the text keep their height: a save warning that comes or
  // goes then must not move Start over or Done under the thumb (#1698).
  const pad = useRef<HTMLButtonElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const held = useRef(false);
  // The one place that measures the desk, and always without a failed save’s room (.send__notice).
  const hold = useCallback(() => {
    // Not on the wire, whose words above can grow.
    const desk = pad.current?.parentElement;
    if (onEdge || held.current || !desk) return;
    held.current = true;
    const room = desk.querySelector<HTMLElement>(':scope > .send__notice[data-filled]');
    room?.removeAttribute('data-filled');
    // Sideways the key is as tall as the words beside it, so there the desk is what holds.
    const beside = getComputedStyle(desk).display === 'grid';
    // The desk too, upright: a failed save that arrives takes its room from the text (send.css).
    const boxes = [desk, beside ? null : pad.current, words.current].flatMap((el) =>
      el ? [[el, `${el.getBoundingClientRect().height}px`] as const] : [],
    );
    for (const [el, height] of boxes)
      Object.assign(el.style, {
        boxSizing: 'border-box',
        flex: 'none',
        height,
        minHeight: height,
        maxHeight: height,
      });
    if (!room) return;
    room.dataset.filled = '';
    // The taller window lost its scroll: the letter in hand is shown anew.
    const text = words.current;
    const here = text?.querySelector<HTMLElement>('.is-current');
    if (text && here) follow(text, here, 'instant');
  }, [onEdge]);
  // A failed save asks the desk to hold before it takes any room (noticeSpot), pressed or not.
  const spot = useCallback(
    (el: HTMLDivElement | null) => {
      el?.addEventListener('notice', hold);
      noticeSpot(el);
    },
    [hold],
  );
  // A new text, or another screen size, fits anew.
  useEffect(() => {
    const letGo = () => {
      held.current = false;
      [pad.current, pad.current?.parentElement, words.current].forEach((el) =>
        el?.removeAttribute('style'),
      );
    };
    window.addEventListener('resize', letGo);
    return () => {
      window.removeEventListener('resize', letGo);
      letGo();
    };
  }, [text]);

  const press = useCallback(
    (stamp: number) => {
      if (down.current !== null || finished.current) return;
      const t = keyTime(stamp);
      audio()?.tone.down();
      hold();
      started.current ??= t;
      onEdge?.(true, t - started.current);
      down.current = t;
      setDownAt(t);
    },
    [audio, onEdge, keyTime, hold],
  );
  const release = useCallback(
    (stamp: number) => {
      const d = down.current;
      if (d === null) return;
      const t = keyTime(stamp);
      audio()?.tone.up();
      onEdge?.(false, t - (started.current ?? d));
      down.current = null;
      setDownAt(null);
      setMarks((m) => [...m, { down: d, up: Math.max(t, d + 1) }]);
    },
    [audio, onEdge, keyTime],
  );

  // Leaving the desk with the key held (Done, Skip) mustn't leave the tone sounding.
  useEffect(
    () => () => {
      if (down.current !== null) audio()?.tone.up();
    },
    [audio],
  );

  // The space bar is the key (auto-repeat ignored); losing focus lets it go.
  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' || e.key === ' ';
    // A button the keyboard is on takes its own Space (the key itself keys).
    const forButton = (e: KeyboardEvent) =>
      !(e.target instanceof Element && e.target.closest('.send__key')) &&
      spaceIsForButton(e.target);
    const keyDown = (e: KeyboardEvent) => {
      if (!isSpace(e) || forButton(e)) return;
      e.preventDefault();
      if (!e.repeat) {
        void audio()?.tone.unlock();
        press(e.timeStamp);
      }
    };
    const keyUp = (e: KeyboardEvent) => {
      // A key that is down is let go wherever the focus has gone.
      if (!isSpace(e) || (down.current === null && forButton(e))) return;
      e.preventDefault();
      release(e.timeStamp);
    };
    const blur = () => release(performance.now());
    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', blur);
    };
  }, [audio, press, release]);

  // A clock for the live reading and the strip.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      setNow(keyTime(performance.now()));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [keyTime]);

  // With a line to key, it is read against it. A held key stops the clock: the gap before it
  // is over, so a letter still being keyed isn't read early and then taken back.
  const read = (now?: number) =>
    free
      ? { ...decode(marks, { startDitMs, now }), slots: [], next: 0, current: undefined }
      : readAsked(marks, text, { startDitMs, now });
  const decoded = read(downAt ?? now);

  const finishNow = () => {
    const last = marks[marks.length - 1];
    if (finished.current || !last) return;
    finished.current = true;
    onDone(read(), (last.up - (started.current ?? last.down)) / 1000);
  };

  // Done when the last letter asked for is in and the key has rested for a word gap.
  const last = marks[marks.length - 1];
  const over =
    !free &&
    last !== undefined &&
    downAt === null &&
    now - last.up > 7 * decoded.ditMs &&
    !decoded.keying &&
    decoded.next === decoded.slots.length;
  useEffect(() => {
    if (over) finishNow();
    // finishNow reads the latest marks; it only needs to run when the line is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  // The text moves along with the player: the row of the letter asked for is on top of its
  // window, or second where three rows show. It waits a moment, so the last letter's mark is seen.
  useEffect(() => {
    const box = words.current;
    const letters = box?.querySelectorAll<HTMLElement>('.send__char');
    const here = letters?.[Math.min(decoded.next, letters.length - 1)];
    if (!box || !here) return;
    measure(box);
    let height = box.clientHeight;
    const again = () => follow(box, here);
    const seen =
      here.offsetTop >= box.scrollTop &&
      here.offsetTop + here.offsetHeight <= box.scrollTop + box.clientHeight;
    const wait = setTimeout(again, seen ? 300 : 0);
    window.addEventListener('resize', again);
    // A failed save takes a row from the window (send.css): the letter asked for stays in it.
    const watch =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (box.clientHeight === height) return;
            height = box.clientHeight;
            again();
          });
    watch?.observe(box);
    return () => {
      watch?.disconnect();
      clearTimeout(wait);
      window.removeEventListener('resize', again);
    };
    // decoded.text: every letter read brings back a window the player scrolled.
  }, [decoded.next, decoded.text, text]);

  // Where the three buttons wrap, Hear it takes the first row, under the key's middle: a thumb
  // that slips off the key must not wipe the line. CSS can't tell that a row has wrapped, so it is
  // measured, and the order is changed in the page itself: Tab goes as the eye does (WCAG 2.4.3).
  const actions = useRef<HTMLDivElement>(null);
  const [stacked, setStacked] = useState(false);
  useLayoutEffect(() => {
    const row = actions.current;
    if (!row || free || onEdge) return;
    const buttons = [...row.querySelectorAll('button')];
    const measure = () => {
      // The same sum in either order, so the answer can't flip back and forth.
      const wide = buttons.reduce((sum, b) => sum + b.getBoundingClientRect().width, 0);
      const gaps = (buttons.length - 1) * parseFloat(getComputedStyle(row).columnGap || '0');
      setStacked(wide + gaps > row.getBoundingClientRect().width + 0.1);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    [row, ...buttons].forEach((el) => watch.observe(el));
    return () => watch.disconnect();
  }, [free, onEdge]);

  const startOver = (
    <Button
      key="over"
      kind="plain"
      onClick={() => {
        setMarks([]);
        setStray(0);
        // On the wire the clock runs on: the friend's playback is timed by it.
        if (!onEdge) started.current = null;
      }}
    >
      {onEdge ? 'Clear' : 'Start over'}
    </Button>
  );
  const hearIt = !free && (
    <span key="hear" className="send__hear">
      <Button
        kind="plain"
        onClick={() =>
          void audio()?.player.play(text, {
            charWpm: Math.min(20, Math.max(8, Math.round(wpmFor(decoded.ditMs)))),
            effWpm: Math.min(20, Math.max(5, Math.round(wpmFor(decoded.ditMs)))),
          })
        }
      >
        Hear it
      </Button>
    </span>
  );

  let i = 0;
  return (
    <div className="lesson__card wood-board send__desk">
      <p className="lesson__kicker">
        {onEdge ? 'Your key' : free ? 'Key your own words' : 'Key this'}
      </p>
      {!free && (
        <p
          className="send__target"
          ref={words}
          tabIndex={0}
          role="group"
          aria-label={`Key: ${text}`}
        >
          {text.split(' ').map((group, g) => (
            <span key={g} className="send__group">
              {sendable(group).map((c, k) => {
                const at = i++;
                const slot = decoded.slots[at];
                const cls = at === decoded.current ? ' is-current' : slot ? ` is-${slot}` : '';
                return (
                  <span key={k} className={`send__char${cls}`}>
                    {c}
                  </span>
                );
              })}
            </span>
          ))}
        </p>
      )}
      <p className="send__read" aria-live="polite">
        <span className="send__read-label">{readLabel}</span>
        <ReadText label={readLabel} decoded={decoded} />
      </p>
      <Strip marks={marks} downAt={downAt} now={now} />
      {/* Where a failed save is said while you key. Not on the wire, nor with no line to copy,
          whose desk has no row to give. */}
      {!free && !onEdge && <div className="send__notice" ref={spot} />}
      <button
        ref={pad}
        type="button"
        className={`send__key${downAt !== null ? ' is-down' : ''}`}
        aria-label="Morse key: hold to key"
        onPointerDown={(e) => {
          e.preventDefault();
          if (down.current !== null) return;
          // Keyed all the same: a quick hand’s first press must not be lost.
          if (!marks.length && tapHeldBack(e)) setStray(1);
          e.currentTarget.setPointerCapture(e.pointerId);
          pointer.current = e.pointerId;
          void audio()?.tone.unlock();
          press(e.timeStamp);
        }}
        onPointerUp={(e) => e.pointerId === pointer.current && release(e.timeStamp)}
        onPointerCancel={(e) => e.pointerId === pointer.current && release(e.timeStamp)}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
      >
        <span className="send__knob" aria-hidden="true" />
        <span className="send__key-hint">
          <span className="send__desktop">
            Hold <kbd>space</kbd> to key
          </span>
          <span className="send__touch">Hold to key</span>
        </span>
      </button>
      {/* No Hear it to take a slip of the thumb under the key: the row’s middle stays empty. */}
      <div
        className={`lesson__actions${stacked ? ' is-stacked' : ''}${hearIt ? '' : ' is-ends'}`}
        ref={actions}
      >
        {stacked ? [hearIt, startOver] : [startOver, hearIt]}
        {!onEdge && (
          <Button onClick={finishNow} disabled={!marks.length}>
            Done
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The line of what was read. Its newest end comes into sight at each letter; a finger, the mouse
 * wheel or the arrow keys look back.
 */
export function ReadText({
  label,
  decoded,
  testId,
}: {
  label: string;
  decoded: Decoded;
  testId?: string;
}) {
  const line = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = line.current;
    if (!el) return;
    const end = () => (el.scrollLeft = el.scrollWidth);
    end();
    window.addEventListener('resize', end);
    return () => window.removeEventListener('resize', end);
  }, [decoded.text, decoded.keying]);
  // A plain mouse wheel only turns up and down. Not React's onWheel: it can't stop the page.
  useEffect(() => {
    const el = line.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      // With Ctrl it zooms the page, a pinch on a trackpad too.
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      // At either end the wheel is the page's again. (A pixel over: scrollLeft may be a fraction.)
      const more = e.deltaY < 0 ? el.scrollLeft : el.scrollWidth - el.clientWidth - el.scrollLeft;
      if (more < 1) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  return (
    <span
      className="send__read-text"
      data-testid={testId}
      ref={line}
      tabIndex={0}
      role="group"
      aria-label={label}
    >
      {decoded.text || (decoded.keying ? '' : '…')}
      {decoded.keying && <span className="send__keying" aria-label="keying" />}
    </span>
  );
}

/** The last few seconds of keying, as bars on a line: a timing strip, not a dot-dash chart. */
export function Strip({
  marks,
  downAt,
  now,
}: {
  marks: Mark[];
  downAt: number | null;
  now: number;
}) {
  const W = 1000;
  const from = now - STRIP_SECONDS * 1000;
  const x = (t: number) => ((t - from) / (STRIP_SECONDS * 1000)) * W;
  const all = downAt === null ? marks : [...marks, { down: downAt, up: now }];
  return (
    <svg
      className="send__strip"
      viewBox={`0 0 ${W} 40`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line x1="0" y1="20" x2={W} y2="20" className="send__strip-line" />
      {all
        .filter((m) => m.up > from)
        .map((m, k) => (
          <rect
            key={k}
            x={Math.max(0, x(m.down))}
            y="8"
            width={Math.max(2, x(m.up) - Math.max(0, x(m.down)))}
            height="24"
            rx="4"
            className="send__strip-mark"
          />
        ))}
    </svg>
  );
}

function Gauge({ label, m, unit }: { label: string; m?: Measure; unit: string }) {
  if (!m) return null;
  // A log scale from a third of ideal to three times it.
  const pos = (v: number) =>
    Math.min(100, Math.max(0, ((Math.log(v / m.ideal) / Math.log(3)) * 0.5 + 0.5) * 100));
  const fine = m.value >= m.low && m.value <= m.high;
  return (
    <div className="send__gauge">
      <dt>{label}</dt>
      <dd>
        <span className="send__track" aria-hidden="true">
          <span
            className="send__fine"
            style={{ left: `${pos(m.low)}%`, width: `${pos(m.high) - pos(m.low)}%` }}
          />
          <span className="send__ideal" style={{ left: '50%' }} />
          <span
            className={`send__you${fine ? ' is-fine' : ''}`}
            style={{ left: `${pos(m.value)}%` }}
          />
        </span>
        <span className="send__value">
          {m.value.toFixed(1)} {unit} <small>(ideal {m.ideal})</small>
        </span>
      </dd>
    </div>
  );
}

export function Result({
  stage,
  onAgain,
}: {
  stage: Extract<Stage, { kind: 'result' }>;
  onAgain: () => void;
}) {
  const { text, decoded, score, fist, xp, words } = stage;
  return (
    <div className="lesson__card wood-board send__result">
      <p className={`lesson__pct${score.accuracy >= 0.9 ? ' is-good' : ''}`}>
        {Math.round(score.accuracy * 100)}%
      </p>
      <p className="lesson__kicker">
        {words !== undefined && (
          <>
            {words} of {text.split(' ').length} words ·{' '}
          </>
        )}
        {score.right} of {score.played} letters read right · {shownWpm(savedDit(decoded.ditMs))} wpm
      </p>
      <dl className="send__compare">
        <div>
          <dt>You keyed</dt>
          <dd>{text}</dd>
        </div>
        <div>
          <dt>The tower read</dt>
          <dd>{decoded.text || '—'}</dd>
        </div>
      </dl>
      <h2 className="lesson__title">Your fist</h2>
      <p className="send__tip">{fist.tip}</p>
      <dl className="send__gauges">
        <Gauge label="Dah ÷ dit" m={fist.ratio} unit="×" />
        <Gauge label="Inside letters" m={fist.element} unit="dits" />
        <Gauge label="Between letters" m={fist.letter} unit="dits" />
        <Gauge label="Between words" m={fist.word} unit="dits" />
        {fist.steadiness !== undefined && (
          <div className="send__gauge">
            <dt>Steadiness</dt>
            <dd>
              <span className="send__track" aria-hidden="true">
                <span
                  className="send__fine"
                  style={{ left: `${STEADY * 100}%`, width: `${(1 - STEADY) * 100}%` }}
                />
                <span
                  className={`send__you${fist.steadiness >= STEADY ? ' is-fine' : ''}`}
                  style={{ left: `${fist.steadiness * 100}%` }}
                />
              </span>
              <span className="send__value">{Math.round(fist.steadiness * 100)}%</span>
            </dd>
          </div>
        )}
      </dl>
      <p className="lesson__note round-xp">+{xp} XP</p>
      <div className="lesson__actions">
        <NextStep onHere={onAgain} />
        <Button onClick={onAgain}>Key another</Button>
      </div>
    </div>
  );
}

/** The Lamp Signal's door (#175): what it asks, before you face it. */
function LampIntro({
  ready,
  passed,
  onBegin,
  onPractice,
}: {
  ready: boolean;
  passed: boolean;
  onBegin: () => void;
  onPractice: () => void;
}) {
  const replay = useDoneBefore();
  return (
    <div className="lesson__card wood-board lesson__start">
      <p className="lesson__kicker">{replay ? 'Trial' : 'Trial · the Keyer’s rank'}</p>
      <h2 className="lesson__title">The Lamp Signal</h2>
      <p>
        The beacon’s lamp has a shutter, and a keyer works it by hand. Send {LAMP_WORDS} common
        words with the straight key.
        {!replay &&
          ` The tower must read ${LAMP_PASS} of them, and your keying must be ${shownWpm(KEYER_DIT_MS)} wpm or faster.`}
      </p>
      {passed && !replay && (
        <p className="lesson__note">Passed. You can send it again for practice.</p>
      )}
      {ready ? (
        <Button onClick={onBegin}>Work the lamp</Button>
      ) : (
        <p className="lesson__note">
          Opens once you’ve learned all {MORSE_CHARS.length} characters.
        </p>
      )}
      {!replay && (
        <div className="lesson__actions">
          <Button kind="plain" onClick={onPractice}>
            Practice sending
          </Button>
        </div>
      )}
    </div>
  );
}

function LampResultCard({
  stage,
  onAgain,
  onPractice,
}: {
  stage: Extract<Stage, { kind: 'lamp-result' }>;
  onAgain: () => void;
  onPractice: () => void;
}) {
  const { text, decoded, result, xp } = stage;
  const sent = (
    <dl className="send__compare">
      <div>
        <dt>The words</dt>
        <dd>{text}</dd>
      </div>
      <div>
        <dt>The tower read</dt>
        <dd>{decoded.text || '—'}</dd>
      </div>
    </dl>
  );
  if (usePlayingAgain())
    return (
      <div className="lesson__card wood-board send__result">
        <ReplayEnd
          kind="words"
          share={result.right / result.total}
          score={`${result.right} / ${result.total}`}
        >
          {sent}
        </ReplayEnd>
      </div>
    );
  return (
    <div className="lesson__card wood-board send__result">
      <p className={`lesson__pct${result.passed ? ' is-good' : ''}`}>
        {result.right} / {result.total}
      </p>
      <p className="lesson__kicker">words read right · {result.wpm} wpm</p>
      <h2 className="lesson__title">
        {result.passed
          ? 'The lamp speaks for you'
          : !result.read
            ? `The tower needs ${LAMP_PASS} words`
            : `Faster: ${shownWpm(KEYER_DIT_MS)} wpm`}
      </h2>
      {sent}
      <p className="lesson__note round-xp">+{xp} XP</p>
      <div className="lesson__actions">
        <Button kind="plain" onClick={onPractice}>
          Practice sending
        </Button>
        <NextStep onHere={onAgain} />
        <Button onClick={onAgain}>{result.passed ? 'Send it again' : 'Try again'}</Button>
      </div>
    </div>
  );
}
