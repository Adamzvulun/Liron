// The mockup of Pairs in Arabic (#1914): the app's own Pairs, frame and styles, with arabic.css on
// top. shot-arabic.cjs asks for each state in the address and presses the cards. The words are from
// Maknuune (CC BY-SA 4.0, content/arabic/maknuune-words.json) and the lessons, none from the deck.
import { createRoot } from 'react-dom/client';
import type { CSSProperties, ReactNode } from 'react';
import '../../../../src/core/fonts.ts';
import '../../../../src/core/theme.css';
import '../../../../src/core/grounds.css';
import '../../../../src/core/App.css';
import '../../../../src/core/city/city.css';
import '../../../../src/core/ui/notSaved.css';
import '../../../../src/subjects/morse/lesson/lesson.css';
import '../../../../src/subjects/arabic/arabic.css';
import '../../../../src/subjects/arabic/hall/khan.css';
import { PlaceScreen, StepBack } from '../../../../src/core/city/PlaceScreen.tsx';
import { HallFrame } from '../../../../src/core/hall/HallFrame.tsx';
import { Cutout } from '../../../../src/core/hall/Cutout.tsx';
import { spotStyle } from '../../../../src/core/hall/layout.ts';
import { StationPicture } from '../../../../src/core/places/StationPicture.tsx';
import { Pairs } from '../../../../src/core/pairs/Pairs.tsx';
import { deal, type Pair } from '../../../../src/core/pairs/rules.ts';
import { ArabicText, FitWord } from '../../../../src/subjects/arabic/ArabicText.tsx';
import { coreWordsFrom } from '../../../../src/subjects/arabic/core/coreWords.ts';
import { LETTERS as ALL, lettersOf } from '../../../../src/subjects/arabic/letters.ts';
import { latinToHebrew } from '../../../../src/subjects/arabic/phrases/hebrew.ts';
import places from '../../../../src/assets/places/places.json';
import './arabic.css';
import floor from './floor.svg';

const ask = new URLSearchParams(location.search);
const at = ask.get('at') ?? 'start';
const letters = ask.get('game') === 'letters';

// ---------------------------------------------------------------- the sign in the courtyard

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    {paths}
  </svg>
);
const ICONS = {
  scribe: icon(<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14" />),
  slate: icon(<path d="m4 20 1-4L16 5l3 3L8 19zM14 7l3 3" />),
  fountain: icon(<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z" />),
  well: icon(<path d="M3 9c3-3 6 3 9 0s6 3 9 0M3 16c3-3 6 3 9 0s6 3 9 0" />),
  gate: icon(<path d="M5 21V10a7 7 0 0 1 14 0v11M12 3v18" />),
  pairs: icon(<path d="M2.5 6h8v13h-8zM13.5 6h8v13h-8zM6.5 12.5h.01M17.5 11v3" />),
};

/** Where the sign hangs, where the cards lie and what a phone's tap covers, in each picture's px. */
const SIGN = { wide: [1317, 770], tall: [400, 1181] };
const CARDS = { wide: [1317, 728, 0], tall: [502, 1138, 116] };
const TAP = [430, 1106, 546, 1170];
for (const p of places.court.pictures as unknown as { width: number; height: number; stations: Record<string, number[]>; boxes: Record<string, number[]> }[]) {
  const shape = p.width > p.height ? 'wide' : 'tall';
  if (shape === 'wide') p.stations.well = [1650, 769];
  p.stations.pairs = SIGN[shape];
  p.stations.pairsCards = CARDS[shape].slice(0, 2);
  if (shape === 'tall') p.boxes.pairs = TAP;
}

function Hall() {
  const locked = ask.has('locked');
  const gate = ask.has('trial');
  const stones = ask.has('all') ? [1, 2, 3, 4, 5, 6, 7, 8] : locked ? [] : [1, 2, 3];
  const sign = (id: keyof typeof ICONS, title: string, note: ReactNode, more = {}) => ({ id, title, note, icon: ICONS[id], onOpen: () => {}, ...more });
  return (
    <HallFrame
      color="var(--guild-arabic-ink)"
      room="court"
      onRoom={() => {}}
      rank={{ name: 'Stranger', panel: '' }}
      next={{ room: 'court', icon: ICONS.scribe, chapter: 'Chapter 1: The Stranger at the Gate', line: 'Meet two new letters at the scribe’s table.', onGo: () => {} }}
      rooms={[
        {
          id: 'court',
          name: 'Courtyard',
          place: 'court',
          stations: [
            ...(gate ? [sign('gate', 'The Painted Sign', 'Trial · Chapter 1 · at the gate')] : []),
            sign('scribe', 'The scribe’s table', <>Lesson {locked ? 1 : 4}</>, { next: true }),
            sign('slate', 'The slate', 'Write the letters you know'),
            sign('fountain', 'The fountain', 'Listen: which letter?'),
            sign('well', 'The echo well', 'Hear the difference · ḥ or h'),
            sign('pairs', 'Pairs', locked ? 'Pairs needs 4 letters. Learn 2 more first.' : letters ? 'Match words to their first letters' : 'Match words to their sounds', { locked }),
          ],
          laid: (
            <>
              {stones.map((n) => <Cutout key={n} place="court" name="milestone" at={`milestone${n}`} />)}
              <span className="hall-cut">
                <img className="hall-spot" src={floor} alt=""
                  style={{ ...spotStyle('court', 'pairsCards'), '--cut': CARDS.wide[2]! / 1920, '--tcut': CARDS.tall[2]! / 780 } as CSSProperties} />
              </span>
            </>
          ),
          children: (
            <p className={`hall-spot khan__count wood-board${gate ? ' is-under' : ''}`} style={spotStyle('court', gate ? 'gate' : 'doorway')}>
              {stones.length} of 8 milestones
            </p>
          ),
        },
        { id: 'common', name: 'Common room', place: 'common', stations: [] },
      ]}
    />
  );
}

// ---------------------------------------------------------------- the cards

type Said = [arabic: string, latin: string, meaning: string];
const WORDS: Record<string, Said[]> = {
  short: [['بَلَد', 'balad', 'country; village'], ['كَتَب', 'katab', 'write; destine'], ['صَوت', 'ʂōt', 'vote; voice; sound'], ['فَتَح', 'fataɧ', 'open'], ['لِعْبِة', 'li3ba', 'game; toy'], ['مَدِينِة', 'madīna', 'city']],
  // The longest, and those with the most marks, in Maknuune's 323 cards: letters, romanization, meaning.
  long: [['فَلَسْطِينِي', 'falaʂʈīni', 'Palestinian'], ['عَمَليِّة', '3amaliyya', 'operation; surgery'], ['شَجَرَة', 'šajara, sajara', 'tree'], ['شَبَاب', 'šabāb', 'the state of being young'], ['اِمْتِحَان', 'ʔimtiɧān', 'test; exam'], ['مُجْتَمَع', 'mujtama3', 'community; society']],
};
/** The letters game: the letter, its name, and the word that starts with it. */
const LETTERS: [letter: string, name: string, word: string, latin: string, meaning: string][] = [
  ['ب', 'bāʾ', 'باب', 'bāb', 'door'], ['ت', 'tāʾ', 'تين', 'tīn', 'figs'], ['ن', 'nūn', 'نور', 'nūr', 'light'],
  ['غ', 'ghayn', 'غُرْفِة', 'ɣurfe', 'room'], ['م', 'mīm', 'مَدْرَسِة', 'madrase', 'school'], ['ش', 'shīn', 'شُبَّاك', 'šubbāk', 'window'],
];
/** What a card shows of a meaning: the first, and more while 20 letters hold them. */
const onCard = (gloss: string) => {
  const [first = '', ...more] = [...new Set(gloss.split(/;\s*/))];
  let out = first.length > 20 ? first.replace(/\s*\([^)]*\)/g, '') : first;
  for (const m of more) {
    if (`${out}; ${m}`.length > 20) break;
    out += `; ${m}`;
  }
  return out;
};
// ?six=3 deals the fourth six of all the public words, or letters, to measure every one of them.
if (ask.has('six')) {
  const six = <T,>(all: readonly T[]) => all.slice(Number(ask.get('six')) * 6).slice(0, 6);
  WORDS.short = six(coreWordsFrom([]).flat().filter((w) => lettersOf(w.arabic)).map((w): Said => [w.arabic, w.latin, onCard(w.meaning)]));
  LETTERS.splice(0, 6, ...six(ALL).map((l): (typeof LETTERS)[number] => [l.letter, l.nameLatin, 'مَدْرَسِة', 'madrase', 'school']));
}
const written = (latin: string) => (
  <span className="pairs__said">
    <span><FitWord>{latin}</FitWord></span>
    <span lang="he" dir="rtl"><FitWord>{latinToHebrew(latin)}</FitWord></span>
  </span>
);
const play = (id: string) => () => (ask.get('mute') === id ? Promise.reject(new Error('mute')) : new Promise<void>((r) => { if (ask.has('ends')) setTimeout(r, 50); }));
const n = Number(ask.get('n') ?? 12) / 2;
const pairs = (letters
  ? LETTERS.map(([sign, name, word, latin, meaning]) => ({ sign, latin, meaning: <ArabicText text={`${name}, as\u00a0in ${word} (${meaning})`} /> }))
  : (WORDS[ask.get('deck') ?? 'short'] ?? []).map(([sign, latin, meaning]) => ({ sign: <FitWord>{sign}</FitWord>, latin, meaning: <FitWord>{meaning}</FitWord> })))
  .slice(0, n)
  .map((p, i) => ({ ...p, id: String(i), play: play(String(i)), lang: 'ar', dir: 'rtl', written: written(p.latin), signName: 'x', writtenName: p.latin }) as unknown as Pair);

// One deal for every picture, told to shot-arabic.cjs so that it can press the right cards.
Math.random = () => 0.42;
Object.assign(window, { dealt: deal(pairs, Math.random).cards.map((c) => ({ id: c.pair.id, sound: c.sound })) });
localStorage.setItem('waymark:pairs-writing', ask.has('writing') ? 'on' : 'off');

const INTRO = letters
  ? 'Half the cards play a word, half show a letter. Turn over two. If the word starts with the letter, they stay open.'
  : 'Half the cards play a word, half show one. Turn over two. If they belong together, they stay open.';
const few = ask.has('few') ? (letters ? 'Pairs needs 4 letters. Learn 2 more first.' : 'Pairs needs 4 words. Learn 1 more first.') : null;

// What the builder adds to Face in Pairs.tsx: data-lang={pair.lang} on .pairs__face.
const mark = () => document.querySelectorAll<HTMLElement>('.pairs__face:not([data-lang])').forEach((f) => (f.dataset.lang = 'ar'));
new MutationObserver(mark).observe(document.body, { childList: true, subtree: true });

const resident = { place: 'The Caravanserai', tagline: '', guildColor: 'var(--guild-arabic)' };
createRoot(document.getElementById('root')!).render(
  <PlaceScreen place="caravanserai" wide resident={resident as never}>
    {at === 'hall' ? (
      <Hall />
    ) : (
      <>
        <StationPicture place="court" />
        <StepBack to="Courtyard" onBack={() => {}} />
        <Pairs intro={INTRO} few={few} sample={pairs[0]!} pick={() => pairs} finish={() => new Promise(() => {})} />
      </>
    )}
  </PlaceScreen>,
);
