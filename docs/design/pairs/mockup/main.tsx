// The mockup of Pairs (#1913): the app's own frame, buttons and styles around a table drawn here.
// Nothing plays: each picture is a state asked for in the address (shot.cjs has them all).
import { createRoot } from 'react-dom/client';
import type { CSSProperties, ReactNode } from 'react';
import '../../../../src/core/fonts.ts';
import '../../../../src/core/theme.css';
import '../../../../src/core/grounds.css';
import '../../../../src/core/App.css';
import '../../../../src/core/city/city.css';
import '../../../../src/core/player/settings.css';
import '../../../../src/core/ui/notSaved.css';
import '../../../../src/subjects/morse/lesson/lesson.css';
import '../../../../src/subjects/morse/hall/hall.css';
import './pairs.css';
import { PlaceScreen, StepBack } from '../../../../src/core/city/PlaceScreen.tsx';
import { HallFrame } from '../../../../src/core/hall/HallFrame.tsx';
import { Cutout } from '../../../../src/core/hall/Cutout.tsx';
import { StationPicture } from '../../../../src/core/places/StationPicture.tsx';
import { Button } from '../../../../src/core/ui/Button.tsx';
import { CoinIcon } from '../../../../src/core/player/icons.tsx';
import { codeFor } from '../../../../src/subjects/morse/code.ts';
import places from '../../../../src/assets/places/places.json';
import floor from './floor.svg';

const ask = new URLSearchParams(location.search);
const at = ask.get('at') ?? 'start';

// ---------------------------------------------------------------- the sign in the hall

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    {paths}
  </svg>
);
const ICONS = {
  lessons: icon(<path d="M5 12h.5M11 12h9" strokeWidth="4" />),
  instant: icon(<path d="M13 3 6 13h6l-1 8 7-11h-6z" />),
  gate: icon(<path d="M5 21V10a7 7 0 0 1 14 0v11M9.5 4v17M14.5 4v17M5 13h14" />),
  pairs: icon(<path strokeLinejoin="round" d="M2.5 6h8v13h-8zM13.5 6h8v13h-8zM6.5 12.5h.01M17.5 11v3" />),
};

/** Where the sign hangs and where the cards lie, in each picture's own px (README). */
const SIGN = { wide: [960, 770], tall: [395, 1176] };
const CARDS = { wide: { at: [960, 722], width: 200 }, tall: { at: [408, 1124], width: 140 } };
const ground = places.ground.pictures as unknown as {
  width: number;
  height: number;
  stations: Record<string, number[]>;
  boxes: Record<string, number[]>;
}[];
for (const p of ground) {
  p.stations.pairs = p.width > p.height ? SIGN.wide : SIGN.tall;
  if (p.width < p.height) p.boxes.pairs = [338, 1092, 478, 1161];
}

const Floor = () => (
  <span className="hall-cut">
    <img
      className="hall-spot"
      src={floor}
      alt=""
      style={
        {
          '--fx': CARDS.wide.at[0]! / 1920,
          '--fy': CARDS.wide.at[1]! / 1080,
          '--tfx': CARDS.tall.at[0]! / 780,
          '--tfy': CARDS.tall.at[1]! / 1688,
          '--cut': CARDS.wide.width / 1920,
          '--tcut': CARDS.tall.width / 780,
        } as CSSProperties
      }
    />
  </span>
);

const FEW = 'Pairs needs 4 letters. Learn 2 more in Lessons.';

function Hall() {
  const locked = ask.has('locked');
  const trial = ask.has('trial');
  const sign = (id: keyof typeof ICONS, title: string, note: string, more = {}) => ({
    id,
    title,
    note,
    icon: ICONS[id],
    onOpen: () => {},
    ...more,
  });
  return (
    <HallFrame
      color="var(--teal)"
      room="ground"
      onRoom={() => {}}
      rank={{ name: 'Initiate', panel: '' }}
      next={{
        room: 'ground',
        icon: ICONS.lessons,
        chapter: 'Chapter 1: Embers',
        line: ask.get('line') ?? (locked ? 'Hear your first two sounds, K and M.' : 'Add S to the letters you know.'),
        onGo: () => {},
      }}
      rooms={[
        {
          id: 'ground',
          name: 'Ground floor',
          place: 'ground',
          stations: [
            ...(trial ? [sign('gate', 'Face the Gatekeeper', 'Trial · Chapter 1 · open the gate')] : []),
            sign('lessons', 'Lessons', locked ? 'Lesson 1 · Hear K and M' : 'Lesson 5 · Add S', { next: true }),
            sign('pairs', 'Pairs', locked ? FEW : 'Match letters to their sounds', { locked }),
            sign('instant', 'Instant Recognition', 'Name the letter before the lamp fades'),
          ],
          laid: (
            <>
              {(locked ? [2, 3] : [2, 3, 4, 5, 6, 7]).map((n) => (
                <Cutout key={n} place="ground" name="lamp" at={`lamp${n}`} />
              ))}
              <Floor />
            </>
          ),
        },
        { id: 'lamp', name: 'Lamp room', place: 'lamp', stations: [] },
      ]}
    />
  );
}

// ---------------------------------------------------------------- one card

type State = 'closed' | 'open' | 'found';
interface Face {
  state?: State;
  letter: string;
  sound?: boolean;
  playing?: boolean;
  /** The sound couldn't play. */
  mute?: boolean;
  /** Arabic (#1914): what stands under a found pair. */
  meaning?: string;
}
const NAMES: Record<string, string> = {
  '.': 'the period',
  ',': 'the comma',
  '?': 'the question mark',
  '/': 'the slash',
  '=': 'the equals sign',
};

const Code = ({ of }: { of: string }) => (
  <span className="pairs__code">
    {[...(codeFor(of) ?? '')].map((m, i) => (
      <span key={i} className={m === '-' ? 'dash' : 'dot'} />
    ))}
  </span>
);

const Speaker = ({ playing, mute }: { playing?: boolean; mute?: boolean }) => (
  <svg className={`pairs__speaker${playing ? ' is-playing' : ''}`} viewBox="0 0 32 24">
    <path d="M3 9h5l7-6v18l-7-6H3z" />
    {mute ? (
      <path d="m21 8 8 8M29 8l-8 8" />
    ) : (
      <>
        <path className="wave" d="M20 8.5a5 5 0 0 1 0 7" />
        <path className="wave" d="M24.5 5a10 10 0 0 1 0 14" />
      </>
    )}
  </svg>
);

const arabic = (s: string) => /[\u0600-\u06ff]/.test(s);

function CardFace({ state = 'closed', letter, sound, playing, mute, meaning }: Face) {
  const writing = ask.has('writing') || mute;
  const name = NAMES[letter];
  const found = state === 'found';
  return (
    <span className="pairs__face" aria-hidden="true">
      {state === 'closed' ? (
        <svg className="pairs__diamond" viewBox="0 0 32 40">
          <path d="M16 3 29 20 16 37 3 20Z" />
        </svg>
      ) : sound ? (
        <>
          <Speaker playing={playing} mute={mute} />
          {writing && !arabic(letter) && <Code of={letter} />}
          {found && (
            <span className={`pairs__under${(name ?? meaning) ? '' : ' pairs__under--letter'}`}>
              {name ?? meaning ?? letter}
            </span>
          )}
        </>
      ) : (
        <>
          <span className="pairs__letter" lang={arabic(letter) ? 'ar' : undefined}
            style={arabic(letter) && letter.length > 7 ? { fontSize: 'min(3rem, 27cqi)' } : undefined}>
            {letter}
          </span>
          {(name ?? (found && meaning)) && <span className="pairs__under">{name ?? meaning}</span>}
        </>
      )}
    </span>
  );
}

const Tick = () => (
  <svg className="pairs__tick" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 13 5 5 9-11" />
  </svg>
);

// ---------------------------------------------------------------- the table

const DECK = ['K', 'M', 'U', 'R', 'E', 'S'];
/** The widest letters and the longest writing. */
const WIDE = ['W', ',', '?', 'M', '0', '='];
/** Where each pair's sign and sound lie, for six pairs, five and four. */
const DEALT: [pair: number, sound: boolean][] = [
  [0, false], [1, true], [2, true], [3, false], [4, true], [0, true],
  [5, false], [2, false], [1, false], [4, false], [3, true], [5, true],
];
const SCENES: Record<string, Record<number, Partial<Face>>> = {
  closed: {},
  playing: { 5: { state: 'open', playing: true } },
  heard: { 5: { state: 'open' } },
  letter: { 3: { state: 'open' } },
  apart: { 3: { state: 'open' }, 5: { state: 'open', playing: true } },
  found: { 0: { state: 'found' }, 5: { state: 'found' } },
  mute: { 5: { state: 'open', mute: true } },
  mixed: {
    0: { state: 'found' }, 5: { state: 'found' }, 2: { state: 'found' }, 7: { state: 'found' },
    3: { state: 'open' }, 1: { state: 'open', playing: true },
  },
  all: Object.fromEntries(DEALT.map((_, i) => [i, { state: 'found' as const }])),
  shown: Object.fromEntries(DEALT.map((_, i) => [i, { state: 'open' as const }])),
};

function Table() {
  const n = Number(ask.get('n') ?? 12);
  const scene = SCENES[ask.get('scene') ?? 'closed'] ?? {};
  const letters = ask.get('deck') === 'wide' ? WIDE : ask.get('deck') === 'arabic'
    ? ['بابْ', 'بِنْتْ', 'تينْ', 'مَدْرَسِه', 'أَنا', 'بيتْ'] : DECK;
  const means = ['door', 'girl, daughter', 'figs', 'school', 'I, me', 'house'];
  const dealt = DEALT.filter(([p]) => p < n / 2);
  return (
    <div className="lesson__card wood-board">
      <div className="pairs__table is-dealt" role="group" aria-label="Cards" data-cards={n}>
        {dealt.map(([pair, sound], i) => {
          const face: Face = { letter: letters[pair]!, sound, meaning: ask.get('deck') === 'arabic' ? means[pair] : undefined, ...scene[i] };
          const state = face.state ?? 'closed';
          return (
            <Button key={i} kind="quiet" className={`pairs__card is-${state}`} data-n={i + 1}
              aria-label={`Card ${i + 1}, ${state}`}>
              <CardFace {...face} />
              {state === 'found' && <Tick />}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the start and the result

const Sample = () => (
  <div className="pairs__sample" aria-hidden="true">
    <span className="is-open"><CardFace state="open" letter="K" sound playing /></span>
    <span className="is-open"><CardFace state="open" letter="K" /></span>
  </div>
);

function Start() {
  const few = at === 'few';
  return (
    <div className="lesson__card wood-board lesson__start">
      <Sample />
      <h2 className="lesson__title">Pairs</h2>
      {few ? (
        <p>{FEW}</p>
      ) : (
        <>
          <p>
            Half the cards play a letter, half show one. Turn over two. If they belong together, they
            stay open.
          </p>
          <div className="settings__row pairs__writing">
            <label className="settings__press" htmlFor="w">Show the sounds in writing</label>
            <input id="w" className="settings__switch" type="checkbox" role="switch" defaultChecked={ask.has('writing')} />
          </div>
          <Button>Deal the cards</Button>
        </>
      )}
    </div>
  );
}

function Result() {
  const gold = ask.get('gold') ?? 'paid';
  return (
    <div className="lesson__card wood-board lesson__start">
      <h2 className="lesson__title">All pairs found</h2>
      <p className="pairs__turns">14 turns</p>
      <div className="pairs__gold" role="status">
        {gold === 'paid' && (
          <p className="pairs__paid"><CoinIcon />+10 gold for your first game today</p>
        )}
        {gold === 'none' && (
          <p className="lesson__note">No gold this time. The first game of each day pays 10.</p>
        )}
        {gold === 'wait' && <p className="lesson__note">Checking your gold…</p>}
        {gold === 'lost' && (
          <div className="lesson__warning not-saved">
            <p>We couldn’t check your gold.</p>
            <Button kind="plain" busy={ask.has('busy')}>Ask again</Button>
          </div>
        )}
      </div>
      <Button>Play again</Button>
    </div>
  );
}

const resident = { place: 'Signal Tower', tagline: 'Morse code by sound and light', guildColor: 'var(--guild-morse)' };
const back = () => {};
createRoot(document.getElementById('root')!).render(
  <PlaceScreen place="tower" wide resident={resident as never}>
    {at === 'hall' ? (
      <Hall />
    ) : (
      <>
        <StationPicture place="desk" />
        <StepBack to="Tower hall" onBack={back} />
        <section className="lesson" aria-label="Pairs">
          {at === 'table' ? <Table /> : at === 'done' ? <Result /> : <Start />}
        </section>
      </>
    )}
  </PlaceScreen>,
);
