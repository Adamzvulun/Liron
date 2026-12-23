import { RankUp } from '../../../core/ranks/RankUp.tsx';
import { heldRanks, needLine } from '../../../core/ranks/ranks.ts';
import { MORSE_RANKS, morseStanding } from '../ranks.ts';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { useStage } from '../../../core/city/useStage.ts';
import type { SkillRating, SubjectApi } from '../../../core/subject.ts';
import {
  charWpmOf,
  parseProgress,
  pendingTrial,
  unlockedChars,
  type MorseProgress,
} from '../lesson/progress.ts';
import { localDay, opensAt } from '../../../core/road/road.ts';
import { RoadLine } from '../../../core/road/RoadLine.tsx';
import { MORSE_ROAD, morseDone, morseRoad } from '../road.ts';
import { questStatus } from '../questline.ts';
import { wordsOpen } from '../words/drill.ts';
import { charLabel, MORSE_CHARS } from '../code.ts';
import { lampOpen, lampPassed } from '../send/lampSignal.ts';
import { watchOpen, watchPassed } from '../words/nightWatch.ts';
import { farOpen, farPassed } from '../qso/farStation.ts';
import { onAirToday, radioDay } from '../qso/onAir.ts';
import {
  BANNER,
  GATE,
  lampSpots,
  paintedTower,
  SCROLL,
  TOWER_STAGE,
  type Box,
  type StationId,
} from './paintTower.ts';
import { SpeedDial } from './SpeedDial.tsx';
import './hall.css';

// Inside the Signal Tower (#33): a painted room. The questline's stair climbs the back wall,
// one lamp per letter, to the trial's gate (#34); the chapter is written on the scroll, your
// rank on the guild's banner, and each activity is a station on the floor. On an upright phone
// the room pans sideways and the same things follow below it as cards.

export type HallDoor =
  | 'koch'
  | 'recognition'
  | 'trial'
  | 'sending'
  | 'lamp'
  | 'words'
  | 'watch'
  | 'far'
  | 'radio'
  | 'wire'
  | 'beacon';

// The room never changes, so it's painted once per page load (paintedTower).
const room = paintedTower;

/** Below this scale the writing on the walls is too small to read; it moves below the room. */
const READABLE_SCALE = 0.62;

/**
 * The room keeps its sides: windows narrower than 16:9 show all of it, and the dark ceiling
 * fills what's left above. Wider windows are filled, cutting a little off the top and bottom.
 */
function towerFit(width: number, height: number) {
  const sx = width / TOWER_STAGE.width;
  const sy = height / TOWER_STAGE.height;
  if (sx <= sy) return { scale: sx, x: 0, y: height - TOWER_STAGE.height * sx };
  const scale = Math.min(sx, sy / 0.82);
  const overY = TOWER_STAGE.height * scale - height;
  return { scale, x: (width - TOWER_STAGE.width * scale) / 2, y: -overY * 0.6 };
}

const at = ({ x, y, w, h }: Box): CSSProperties => ({ left: x, top: y, width: w, height: h });

/** A full-stage SVG layer, painted by our own painter (never from user input). */
function Layer({ svg }: { svg: string }) {
  return (
    <svg
      className="tower__layer"
      aria-hidden="true"
      width={TOWER_STAGE.width}
      height={TOWER_STAGE.height}
      viewBox={`0 0 ${TOWER_STAGE.width} ${TOWER_STAGE.height}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

/** A station's painting, filling its station (which is placed at `box`). */
function Part({ svg, box }: { svg: string; box: Box }) {
  return (
    <svg
      className="tower__part"
      aria-hidden="true"
      width={box.w}
      height={box.h}
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

interface Station {
  id: StationId;
  /** The plaque, in stage coordinates (its top centre). */
  plaque: { x: number; y: number };
  title: string;
  text: string;
  open?: HallDoor;
  /** The door the road reaches it by, when that isn't `open` (a station still locked). */
  road?: HallDoor;
}

/** The station that holds each door, for marking where the compass points. */
const HOME: Partial<Record<string, StationId>> = {
  koch: 'lessons',
  recognition: 'recognition',
  sending: 'sending',
  lamp: 'sending',
  words: 'codebook',
  watch: 'codebook',
  far: 'radio',
  radio: 'radio',
  wire: 'sending',
  beacon: 'radio',
};

/** The questline's lamps on the stair: lit ones glow, the next one flickers. */
function Lamps({ letters, lit }: { letters: readonly string[]; lit: readonly string[] }) {
  const spots = lampSpots(letters.length);
  const next = letters.findIndex((c) => !lit.includes(c));
  return (
    <svg
      className="tower__layer tower__lamps"
      role="img"
      aria-label={`${lit.length} of ${letters.length} lamps lit`}
      width={TOWER_STAGE.width}
      height={TOWER_STAGE.height}
      viewBox={`0 0 ${TOWER_STAGE.width} ${TOWER_STAGE.height}`}
    >
      <defs>
        <radialGradient id="tower-glow">
          <stop offset="0" stopColor="#FFE7A0" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="#FFD36B" stopOpacity="0.4" />
          <stop offset="1" stopColor="#FFD36B" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="tower-lit" cx="0.4" cy="0.35">
          <stop offset="0" stopColor="#FFF6D6" />
          <stop offset="0.5" stopColor="#FFD36B" />
          <stop offset="1" stopColor="#C98A2A" />
        </radialGradient>
        <radialGradient id="tower-dark" cx="0.4" cy="0.35">
          <stop offset="0" stopColor="#7A6A58" />
          <stop offset="1" stopColor="#3A2E26" />
        </radialGradient>
      </defs>
      {letters.map((c, i) => {
        const p = spots[i];
        if (!p) return null;
        const on = lit.includes(c);
        const isNext = i === next;
        return (
          <g key={c} transform={`translate(${p.x} ${p.y})`}>
            {on && <circle r="100" fill="url(#tower-glow)" />}
            {/* an iron bracket from the wall, and the lamp's brass cap */}
            <path
              d="M0 -40 V-60 H-24 V-48"
              fill="none"
              stroke="#24160E"
              strokeWidth="6"
              strokeLinejoin="round"
            />
            <path
              d="M-16 -27 L-10 -41 H10 L16 -27 Z"
              fill={on ? '#E8A93A' : '#8A6A3A'}
              stroke="#24160E"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <circle
              r="31"
              fill={on ? 'url(#tower-lit)' : 'url(#tower-dark)'}
              stroke={isNext ? '#FFD36B' : on ? '#24160E' : '#9A7A44'}
              strokeWidth={isNext ? 6 : 4.5}
              className={isNext ? 'tower__flicker' : undefined}
            />
            <text
              y="11"
              textAnchor="middle"
              className="tower__lamp-char"
              fill={on ? '#24160E' : '#FFD36B'}
            >
              {on || isNext ? c : ''}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Hall({ api, onOpen }: { api: SubjectApi; onOpen: (door: HallDoor) => void }) {
  const [progress, setProgress] = useState<MorseProgress | null>(null);
  const [ratings, setRatings] = useState<ReadonlyMap<string, SkillRating>>(new Map());
  const [failed, setFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([api.loadState(), api.skillRatings()]).then(
      ([state, ratings]) => {
        if (!live) return;
        setProgress(parseProgress(state));
        setRatings(ratings);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api]);

  if (failed) {
    return (
      <p className="lesson__card wood-board">
        The tower’s records couldn’t be read. Check your connection and reload the page.
      </p>
    );
  }
  if (!progress) return <p className="lesson__loading">Lighting the lamps…</p>;
  const here = morseStanding(progress);
  const fresh = heldRanks(MORSE_RANKS, here).filter((r) => !progress.ranks.includes(r.id));
  const take = async () => {
    const next = { ...progress, ranks: [...progress.ranks, ...fresh.map((r) => r.id)] };
    await api.saveSession({ state: next, events: fresh.map((r) => ({ kind: `rank-${r.id}` })) });
    setProgress(next);
  };
  const setSpeed = (override: number | null) => {
    const previous = progress.override;
    const next = { ...progress, override };
    setProgress(next);
    setSaveFailed(false);
    api.saveState(next).catch(() => {
      setProgress((cur) => (cur ? { ...cur, override: previous } : cur)); // the dial snaps back
      setSaveFailed(true);
    });
  };
  return (
    <>
      {saveFailed && (
        <p className="lesson__warning" role="alert">
          Your speed couldn’t be saved. Check your connection and try again.
        </p>
      )}
      <Room progress={progress} ratings={ratings} onOpen={onOpen} onSpeed={setSpeed} />
      {fresh.length > 0 && (
        <RankUp guild="Guild of Signalers" rank={here.rank} after={here} onTake={take} />
      )}
    </>
  );
}

function Room({
  progress,
  ratings,
  onOpen,
  onSpeed,
}: {
  progress: MorseProgress;
  ratings: ReadonlyMap<string, SkillRating>;
  onOpen: (door: HallDoor) => void;
  onSpeed: (override: number | null) => void;
}) {
  const [ref, { scale, x, y, pan }] = useStage(GATE.x, towerFit);
  const compact = pan || scale < READABLE_SCALE;
  const tower = room();

  const unlocked = unlockedChars(progress);
  const quest = questStatus(unlocked);
  const standing = morseStanding(progress);
  const rank = {
    rank: standing.rank.name,
    next: standing.next?.name ?? '—',
    need: needLine(standing),
    progress: standing.checks.length
      ? standing.checks.filter((c) => c.done).length / standing.checks.length
      : undefined,
  };
  const lessonNo = progress.unlocked - 1;
  const trial = pendingTrial(progress);
  const newest = unlocked[unlocked.length - 1];

  // The road (docs/game/the-road.md): where this player stands, and the one thing to do now.
  const road = morseRoad(progress, {
    today: localDay(),
    partner: 'ready',
    licensee: true,
    due: 0,
  });
  const nowDoor = road.now.kind === 'step' ? road.now.step.door : road.now.door;
  const compassAt = HOME[nowDoor];

  const written: Station[] = [
    {
      id: 'lessons',
      plaque: { x: 360, y: 900 },
      title: 'Lessons',
      text: trial
        ? 'Practice your letters'
        : lessonNo === 1
          ? 'Lesson 1 · Hear K and M'
          : `Lesson ${lessonNo} · Add ${newest ? charLabel(newest) : ''}`,
      open: 'koch',
    },
    {
      id: 'recognition',
      plaque: { x: 1500, y: 800 },
      title: 'Instant Recognition',
      text: progress.recognition.best
        ? `Your best: ${progress.recognition.best}`
        : 'Name the letter before the lamp fades',
      open: 'recognition',
    },
    {
      id: 'sending',
      plaque: { x: 1210, y: 950 },
      title: 'Sending',
      text:
        lampOpen(progress, MORSE_CHARS.length) && !lampPassed(progress)
          ? 'Trial · The Lamp Signal'
          : progress.sending.drills
            ? `Your fist: ${Math.round(1200 / (progress.sending.ditMs ?? 100))} wpm`
            : 'Key letters with the straight key',
      open: 'sending',
    },
    {
      id: 'codebook',
      plaque: { x: 690, y: 978 },
      title: 'Codebook',
      road: 'words',
      text: !wordsOpen(progress)
        ? 'Locked · pass the Gatekeeper'
        : watchOpen(progress, MORSE_CHARS.length) && !watchPassed(progress)
          ? 'Trial · The Night Watch'
          : progress.words.best
            ? `Your best: ${progress.words.best} of 10`
            : 'Copy whole words',
      ...(wordsOpen(progress) && { open: 'words' as const }),
    },
    {
      id: 'radio',
      plaque: { x: 1800, y: 790 },
      title: 'Radio Room',
      road: 'far',
      text: !farOpen(progress)
        ? 'Locked · pass the Lamp Signal'
        : farPassed(progress)
          ? `On the air · ${onAirToday(progress.radio, radioDay()).length} calling`
          : 'Trial · The Far Station',
      ...(farOpen(progress) && {
        open: farPassed(progress) ? ('radio' as const) : ('far' as const),
      }),
    },
  ];

  // A locked station says which step opens it, in the road's own count.
  const stations = written.map((s) => {
    const note = !s.open && s.road ? opensAt(road, MORSE_ROAD, s.road) : null;
    return note ? { ...s, text: note } : s;
  });

  /** The chapter's trial is behind you: only after the last chapter, the beacon relit. */
  const passed = !!quest && progress.trials.includes(quest.chapter.number);
  const story: ReactNode = quest && (
    <>
      <p className="tower__kicker">Main questline · {quest.chapter.questline}</p>
      <h2 className="tower__chapter">
        Chapter {quest.chapter.number}: {quest.chapter.title}
      </h2>
      <blockquote className="tower__beat">
        {passed ? quest.chapter.outro : (quest.beat ?? quest.chapter.intro)}
      </blockquote>
      <RoadLine
        answer={road}
        steps={MORSE_ROAD}
        done={(step) => morseDone(step, progress)}
        onOpen={(door) => onOpen(door as HallDoor)}
      />
    </>
  );

  const stats = (
    <dl className="tower__stats">
      {(['receive', 'send'] as const).map((skill) => {
        const r = ratings.get(skill);
        return (
          <div key={skill}>
            <dt>{skill === 'receive' ? 'Receive' : 'Send'}</dt>
            <dd>
              {r ? Math.round(r.rating).toLocaleString('en-US') : <small>Not rated yet</small>}
              {r?.provisional && <small> provisional</small>}
            </dd>
          </div>
        );
      })}
      <div>
        <dt>Speed</dt>
        <dd>
          {Math.min(progress.effWpm, charWpmOf(progress))}{' '}
          <small>wpm, letters at {charWpmOf(progress)}</small>
        </dd>
      </div>
    </dl>
  );

  return (
    <div className={`place-scene tower${pan ? ' tower--pan' : ''}${compact ? ' is-compact' : ''}`}>
      <div
        className="tower__view"
        ref={ref}
        // Panned on a narrow screen, the painting scrolls sideways: a keyboard can scroll it too
        // (review, 2026-11-19).
        {...(pan && {
          tabIndex: 0,
          role: 'region',
          'aria-label': 'The signal tower, scroll sideways',
        })}
      >
        {pan && (
          <div
            className="tower__sizer"
            style={{ width: TOWER_STAGE.width * scale, height: TOWER_STAGE.height * scale }}
          />
        )}
        <div
          className="tower__stage"
          style={{
            width: TOWER_STAGE.width,
            height: TOWER_STAGE.height,
            transform: `translate(${x}px, ${y}px) scale(${scale})`,
          }}
        >
          {/* DRAFT ONLY, never merged (#1174): the still layers as ready-made bitmaps. */}
          {'stillTower' in window ? (
            <>
              <Layer svg={`<defs>${tower.defs}</defs>`} />
              <img className="tower__layer" src="/freeze/back.png" alt="" />
            </>
          ) : (
            <>
              <Layer svg={`<defs>${tower.defs}</defs>${tower.back}`} />
              <Layer svg={trial ? tower.gate.open : tower.gate.shut} />
            </>
          )}
          {quest && <Lamps letters={quest.chapter.letters} lit={quest.lit} />}

          {!compact && quest && (
            <section className="tower__scroll" style={at(SCROLL)} aria-label="Main questline">
              {story}
            </section>
          )}
          {!compact && (
            <aside
              className="tower__banner"
              style={at(BANNER)}
              aria-label="Your standing in the guild"
            >
              <p className="tower__guild">Guild of Signalers</p>
              <p className="tower__rank">{rank.rank}</p>
              <p className="tower__next">
                Next: {rank.next}
                <br />
                {rank.need}
              </p>
              {stats}
              <SpeedDial progress={progress} onPick={onSpeed} />
            </aside>
          )}

          {stations.map((s) => {
            const part = tower.stations[s.id];
            const plaque = (
              <span
                className="tower__plaque"
                style={{ left: s.plaque.x - part.box.x, top: s.plaque.y - part.box.y }}
              >
                <span className="tower__plaque-title">{s.title}</span>
                <span className="tower__plaque-text">{s.text}</span>
              </span>
            );
            return s.open ? (
              <button
                key={s.id}
                type="button"
                className={`tower__station tower__station--${s.id}${s.id === compassAt ? ' is-compass' : ''}`}
                style={at(part.box)}
                onClick={() => s.open && onOpen(s.open)}
                tabIndex={compact ? -1 : undefined}
                aria-hidden={compact || undefined}
              >
                <Part svg={part.svg} box={part.box} />
                {plaque}
              </button>
            ) : (
              <div
                key={s.id}
                className={`tower__station tower__station--${s.id} is-locked`}
                style={at(part.box)}
                aria-hidden={compact || undefined}
              >
                <Part svg={part.svg + (part.locked ?? '')} box={part.box} />
                {plaque}
              </div>
            );
          })}

          {trial && (
            <button
              type="button"
              className="tower__gate"
              style={at(tower.gate.box)}
              onClick={() => onOpen('trial')}
              tabIndex={compact ? -1 : undefined}
              aria-hidden={compact || undefined}
            >
              <span className="tower__plaque tower__plaque--trial" style={{ left: -130, top: 60 }}>
                <span className="tower__plaque-title">Face {trial.trial.name}</span>
                <span className="tower__plaque-text">
                  Trial · Chapter {trial.number} · open the gate
                </span>
              </span>
            </button>
          )}
          {'stillTower' in window ? (
            <img className="tower__layer" src="/freeze/front.png" alt="" />
          ) : (
            <Layer svg={tower.front} />
          )}
        </div>
      </div>

      {compact && (
        <div className="tower__below">
          {quest && (
            <section className="hall__card hall__quest" aria-label="Main questline">
              {story}
            </section>
          )}
          <nav className="hall__doors" aria-label="Signal Tower">
            {trial && (
              <button
                type="button"
                className="hall__card hall__door is-main is-trial"
                onClick={() => onOpen('trial')}
              >
                <span className="hall__kicker">Trial · Chapter {trial.number}</span>
                <span className="hall__door-title">Face {trial.trial.name}</span>
                <span className="hall__door-go">Open the gate →</span>
              </button>
            )}
            {[...stations]
              .sort((a, b) => Number(b.id === compassAt) - Number(a.id === compassAt))
              .map((s) =>
                s.open ? (
                  <button
                    key={s.id}
                    type="button"
                    className={`hall__card hall__door${s.id === compassAt && !trial ? ' is-main' : ''}`}
                    onClick={() => s.open && onOpen(s.open)}
                  >
                    <span className="hall__door-title">{s.title}</span>
                    <span className="hall__door-text">{s.text}</span>
                  </button>
                ) : (
                  <div key={s.id} className="hall__card hall__door is-locked">
                    <span className="hall__door-title">{s.title}</span>
                    <span className="hall__door-text">{s.text}</span>
                  </div>
                ),
              )}
          </nav>
          <aside className="hall__card hall__guild" aria-label="Your standing in the guild">
            <p className="hall__kicker">Guild of Signalers</p>
            <p className="hall__rank">{rank.rank}</p>
            <p className="hall__next">
              Next: <strong>{rank.next}</strong> · {rank.need}
            </p>
            {rank.progress !== undefined && (
              <span className="hall__meter" aria-hidden="true">
                <span style={{ width: `${rank.progress * 100}%` }} />
              </span>
            )}
            {stats}
            <SpeedDial progress={progress} onPick={onSpeed} />
          </aside>
        </div>
      )}
    </div>
  );
}
