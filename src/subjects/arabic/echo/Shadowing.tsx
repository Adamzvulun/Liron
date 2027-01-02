import { useRound } from '../../../core/ui/leaveRound.ts';
import { useEffect, useRef, useState } from 'react';
import { lessonNow } from '../../../core/pause.ts';
import type { Item } from '../../../core/content/schema.ts';
import type { SubjectApi } from '../../../core/subject.ts';
import { coreWordsFrom } from '../core/coreWords.ts';
import { Ar } from '../lesson/ScriptLesson.tsx';
import { seeded } from '../lesson/questions.ts';
import type { Heard } from '../../../core/speech.ts';
import { UnderstoodCheck } from '../phrases/Compare.tsx';
import { MIC_FAILED, useRecorder } from '../phrases/useRecorder.ts';
import type { ArabicProgress } from '../progress.ts';
import { reportShadow } from './report.ts';
import {
  applyShadow,
  shadowLines,
  shadowRound,
  SLOW_RATE,
  XP_PER_SENTENCE,
  type Judgement,
  type ShadowLine,
} from './shadow.ts';
import { usePlayer, type Mine } from './usePlayer.ts';
import { guardPage, guardTap, holdTaps } from '../../../core/player/useDialogFocus.ts';
import { NextStep } from '../../../core/road/NextStep.tsx';
import { focusStation, isLost, moveFocus } from '../../../core/ui/screenFocus.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { NoDeck } from '../NoDeck.tsx';
import { NotSaved } from '../../../core/ui/NotSaved.tsx';

type Judged = { line: ShadowLine; judgement: Judgement };
type Player = ReturnType<typeof usePlayer>;

const JUDGEMENTS: readonly { id: Judgement; label: string }[] = [
  { id: 'lost', label: 'Lost' },
  { id: 'close', label: 'Close' },
  { id: 'in-step', label: 'In step' },
];

const pct = (rate: number) => (rate < 1 ? `${Math.round(rate * 100)}%` : 'full speed');

/**
 * Shadowing (#194, E14): hear a short sentence, then speak along with the speaker while it plays
 * again, and listen back to yours, theirs, and both together. You judge how it went.
 */
export function Shadowing({
  api,
  items,
  progress,
  onSaved,
  onLeave,
}: {
  api: SubjectApi;
  items: readonly Item[];
  progress: ArabicProgress;
  onSaved: (next: ArabicProgress) => void;
  onLeave: () => void;
}) {
  const [lines, setLines] = useState<ShadowLine[] | null>(null);
  const [index, setIndex] = useState(0);
  const [judged, setJudged] = useState<Judged[]>([]);
  const [startedAt] = useState(() => lessonNow());
  const [saveFailed, setSaveFailed] = useState(false);
  const player = usePlayer(api, lines?.map((l) => l.audio) ?? []);

  useEffect(() => {
    let live = true;
    const all = shadowLines(coreWordsFrom(items), new Set(progress.words.met));
    api.reviewStatus(all.map((l) => l.itemId)).then(
      (status) => {
        if (!live) return;
        const now = Date.now();
        const due = new Set(
          [...status].filter(([, s]) => s.due.getTime() <= now).map(([id]) => id),
        );
        setLines(shadowRound(all, due, new Set(status.keys()), seeded(now)));
      },
      () => live && setLines(shadowRound(all, new Set(), new Set(), seeded(Date.now()))),
    );
    return () => {
      live = false;
    };
    // A round's sentences are chosen once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, items]);

  // The end card took the answer buttons with it (#1412).
  const over = !!lines && index > 0 && index >= lines.length;
  useEffect(() => {
    if (over) return focusStation();
  }, [over]);

  if (!lines) return <p className="arabic__loading">Drawing water…</p>;
  if (lines.length === 0) return <NoDeck what="sentences" />;

  const line = lines[index];
  if (!line) {
    return (
      <div className="lesson__card wood-board lesson__start">
        <p className="lesson__kicker">Shadowing · done</p>
        {saveFailed && <NotSaved api={api} />}
        <p className="arabic__pct">{judged.length}</p>
        <p>
          {judged.length === 1 ? 'sentence' : 'sentences'} shadowed ·{' '}
          {judged.filter((j) => j.judgement === 'in-step').length} in step
        </p>
        <p className="arabic__xp">+{judged.length * XP_PER_SENTENCE} XP</p>
        <div className="lesson__actions">
          <NextStep />
          <Button kind="plain" onClick={onLeave}>
            Back to the well
          </Button>
        </div>
      </div>
    );
  }

  const judge = (judgement: Judgement) => {
    player.stop();
    const all = [...judged, { line, judgement }];
    setJudged(all);
    setIndex(index + 1);
    if (index + 1 < lines.length) return;
    const next = applyShadow(progress, all.length);
    onSaved(next);
    reportShadow(api, next, all, (lessonNow() - startedAt) / 1000).then(
      () => setSaveFailed(false),
      () => setSaveFailed(true),
    );
  };

  return (
    <ShadowCard
      key={line.itemId}
      line={line}
      index={index}
      count={lines.length}
      player={player}
      check={(audio) => api.transcribe(audio)}
      onJudged={judge}
    />
  );
}

function ShadowCard({
  line,
  index,
  count,
  player,
  check,
  onJudged,
}: {
  line: ShadowLine;
  index: number;
  count: number;
  player: Player;
  check: (audio: Blob) => Promise<Heard>;
  onJudged: (j: Judgement) => void;
}) {
  const rec = useRecorder();
  const [rate, setRate] = useState(SLOW_RATE);
  /**
   * Of your last take: the speaker’s speed, so “Together” plays it at the same one, and the
   * seconds into the take where the speaker came in (it may have been slow to load).
   */
  const [take, setTake] = useState({ rate: SLOW_RATE, from: 0 });
  const [takes, setTakes] = useState(0);
  useRound(index > 0 || takes > 0);
  const [shadowing, setShadowing] = useState(false);
  /** What couldn't play, for “Try again”: its speed, and your take if both were asked. */
  const [broken, setBroken] = useState<false | { speed: number; mine?: Mine }>(false);
  /** The speaker of this press of Shadow has started to sound. */
  const [sounding, setSounding] = useState(false);
  /** Which press of Shadow is on: Stop before the microphone opens, or leaving, ends it. */
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );
  const card = useRef<HTMLDivElement>(null);
  const toPlay = () => moveFocus(card.current?.querySelector('.arabic__compare button') ?? null);
  // A new line took the answer buttons with it: the keyboard goes on to its play button (#1412).
  useEffect(() => {
    if (!index) return;
    guardPage(true);
    if (isLost(document.activeElement)) toPlay();
    // A card is one line for as long as it lives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);
  /** True when the speaker was heard; with `mine`, your take plays beside it. */
  const hear = async (speed: number, mine?: Mine, sounded?: () => void) => {
    // The notice goes at this press and the card moves up: a second tap mustn't press what comes
    // under it, such as “What would they hear?”, which sends the take (#1943).
    if (broken) guardTap();
    // Unsaid as a new try starts, so a second failure is a new notice and is read out.
    setBroken(false);
    const what = { speed, mine };
    // When it comes or goes by itself, it moves the buttons under a finger (#1943). Shadow keeps
    // it off the screen until its play is over.
    let up = false;
    let unseen = !!sounded;
    const say = (failed: boolean) => {
      if (!unseen && failed !== up) holdTaps(card.current);
      up = failed;
      setBroken(failed && what);
    };
    const news = {
      start: () => {
        say(false);
        setSounding(true);
        sounded?.();
      },
      stall: () => say(true),
    };
    const how = await player.play(line.audio, speed, news, mine);
    if (how !== 'stopped') {
      if (unseen) unseen = up = false;
      say(how === 'failed');
    }
    return how === 'played';
  };
  const mic = rec.state !== 'unsupported' && rec.state !== 'denied';

  const shadow = async () => {
    // With no microphone too, Stop takes this button's place (#1412).
    guardPage();
    guardTap();
    setShadowing(true);
    const mine = ++run.current;
    const recorded = mic && (await rec.start());
    if (mine !== run.current) return;
    setSounding(false);
    // The take runs from here: how long the speaker is in coming is part of it.
    const began = lessonNow();
    let from = 0;
    const ok = await hear(rate, undefined, () => (from = (lessonNow() - began) / 1000));
    if (mine !== run.current) return;
    setShadowing(false);
    // Nobody to speak along with: not a take, and the last one that counted stays.
    if (!ok) return rec.discard();
    rec.stop();
    setTakes((t) => t + 1);
    // No new recording: “Together” keeps the last one’s speed and start.
    if (recorded) setTake({ rate, from });
    setRate(1);
  };

  const stop = () => {
    // Either way: a “Hear it” pressed before Shadow may still be playing.
    player.stop();
    if (rec.state !== 'starting') return;
    // No speaker yet: this press of Shadow is over.
    run.current++;
    rec.stop();
    setShadowing(false);
  };

  return (
    <div ref={card} className="lesson__card wood-board arabic__question echo__shadow">
      <p className="lesson__kicker">
        Shadowing · {index + 1} of {count}
      </p>
      <div className="arabic__bar" aria-hidden="true">
        <span style={{ width: `${(index / count) * 100}%` }} />
      </div>
      <Ar className="echo__sentence">{line.arabic}</Ar>
      <p className="echo__latin">{line.latin}</p>
      <p className="arabic__note">{line.english}</p>
      <div className="arabic__compare">
        <Button kind="plain" disabled={shadowing} onClick={() => void hear(rate)}>
          ▶ Hear it{rate < 1 ? ' (slower)' : ''}
        </Button>
        {shadowing ? (
          <Button className="arabic__rec is-on" onClick={stop}>
            ■ Stop
          </Button>
        ) : (
          <Button className="arabic__rec" onClick={() => void shadow()}>
            ● Shadow at {pct(rate)}
          </Button>
        )}
      </div>
      {broken && !shadowing && (
        <div className="lesson__warning arabic__sound-note">
          <p role="alert">This recording couldn’t play. Check your connection.</p>
          <div className="lesson__actions">
            <Button
              kind="plain"
              onClick={() => {
                // This button goes: the keyboard goes to the card’s play button, which a held or
                // doubled Enter mustn't press (#1943).
                toPlay();
                guardPage();
                void hear(broken.speed, broken.mine);
              }}
            >
              Try again
            </Button>
          </div>
        </div>
      )}
      {shadowing && (
        <p className="arabic__note" aria-live="polite">
          {/* Nothing while the browser asks: no speaker plays yet (#1708). */}
          {rec.state !== 'starting' &&
            (rec.state === 'recording'
              ? sounding
                ? 'Recording: speak along with the speaker.'
                : 'Recording: waiting for the speaker…'
              : sounding
                ? 'Speak along with the speaker.'
                : 'Waiting for the speaker…')}
        </p>
      )}
      {!shadowing && takes === 0 && (
        <p className="arabic__note">
          Hear it first. Then press Shadow and say it at the same time as the speaker, not after.
        </p>
      )}
      {(!mic || rec.state === 'missing') && (
        <p className="arabic__note" role="alert">
          No microphone, so no recording: speak along anyway, and judge it by feel.
        </p>
      )}
      {rec.state === 'failed' && (
        <p className="arabic__note" role="alert">
          {MIC_FAILED}
        </p>
      )}
      {rec.url && !shadowing && (
        <div className="arabic__compare" role="group" aria-label="Listen back">
          <Button kind="plain" onClick={() => void player.playMine(rec.url ?? '')}>
            ▶ You
          </Button>
          <Button kind="plain" onClick={() => void hear(take.rate)}>
            ▶ Speaker
          </Button>
          <Button
            kind="plain"
            onClick={() => void hear(take.rate, { url: rec.url ?? '', from: take.from })}
          >
            ▶ Together
          </Button>
        </div>
      )}
      {rec.url && rec.blob && !shadowing && (
        <UnderstoodCheck key={rec.url} audio={rec.blob} target={line.arabic} check={check} hint />
      )}
      {takes > 0 && !shadowing && (
        <>
          <p className="lesson__subtitle">How did it go?</p>
          <div className="lesson__actions" role="group" aria-label="How did it go?" data-answers>
            {JUDGEMENTS.map((j) => (
              <Button
                key={j.id}
                kind={j.id === 'in-step' ? 'main' : 'plain'}
                onClick={() => onJudged(j.id)}
              >
                {j.label}
              </Button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
