import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// A page left behind by a switch says one thing (#1146): pageNotice.css takes a hall's warnings
// off it by class, so every line about a save must wear one of them.
const HIDDEN = ['lesson__warning', 'rankup__warning'];
const ABOUT_A_SAVE =
  /couldn’t be (saved|kept|removed)|couldn’t save|will be (kept|saved)|round will try again|Not saved yet|It’s saved now/i;

const root = join(import.meta.dirname, '..', 'src');
const sources = ['subjects', 'core/ranks'].flatMap((dir) =>
  readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
    .map((f) => join(root, dir, f)),
);
// The line most halls share (#1698).
sources.push(join(root, 'core/ui/NotSaved.tsx'));

it('every hall’s line about a save is one a page left behind takes away', () => {
  // Every stylesheet there, so that a tree without the notice fails here, not on a missing file.
  const auth = join(root, 'core/auth');
  const css = readdirSync(auth)
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(auth, f), 'utf8'))
    .join('\n');
  // What the rule for a lost round takes off the page: the classes in its own selector.
  const hidden =
    /\.page-notice--lost\)\s*:is\(([^)]*)\)\s*\{\s*display:\s*none/.exec(css)?.[1] ?? '';
  for (const name of HIDDEN) expect(hidden.split(/,\s*/)).toContain(`.${name}`);
  let found = 0;
  const bare: string[] = [];
  for (const file of sources) {
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!ABOUT_A_SAVE.test(line) || /^\s*(\/\/|\/?\*|\{\/\*)/.test(line)) return;
      found++;
      // `bad: true` is the Karaoke paste line, drawn as a warning further down its file.
      const above = lines.slice(Math.max(0, i - 8), i + 1).join('\n');
      if (![...HIDDEN, 'bad: true'].some((n) => above.includes(n)))
        bare.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  // Eleven today: the halls share NotSaved’s three lines, so one going out of sight turns this red.
  expect(found).toBeGreaterThan(10);
  expect(bare).toEqual([]);
});

// The count above can't see a screen that dropped the shared line, so it is counted per screen.
const NOT_SAVED_LINES: Record<string, number> = {
  'arabic/chat/CoachPhrases': 1,
  'arabic/chat/InnChat': 1,
  'arabic/core/WordLessons': 1,
  'arabic/echo/EchoWell': 1,
  'arabic/echo/HearIt': 1,
  'arabic/echo/Shadowing': 1,
  'arabic/finale/StrangerAtTheGate': 2,
  'arabic/lesson/ScriptLesson': 1,
  'arabic/lesson/SkippedResult': 1,
  'arabic/lesson/Trial': 1,
  'arabic/phrases/CoffeeCorner': 1,
  'arabic/song/SongReview': 2,
  'arabic/write/Slate': 1,
  'arabic/write/Spell': 1,
  'morse/lesson/Lesson': 2,
  'morse/lesson/Trial': 2,
  'morse/qso/FarStation': 1,
  'morse/qso/FortyWinters': 2,
  'morse/qso/RadioRoom': 1,
  'morse/recognition/Recognition': 1,
  'morse/send/SendDrill': 1,
  'morse/words/LongCopy': 1,
  'morse/words/WordDrill': 1,
};

const screens = sources
  .filter((f) => f.startsWith(join(root, 'subjects')))
  .map((f) => ({
    name: f.slice(join(root, 'subjects/').length, -'.tsx'.length),
    text: readFileSync(f, 'utf8'),
  }));

it('every screen that saves keeps its “Not saved yet” line', () => {
  const lines = screens.map((s) => [s.name, s.text.split('<NotSaved').length - 1] as const);
  expect(Object.fromEntries(lines.filter(([, n]) => n > 0))).toEqual(NOT_SAVED_LINES);
});

// How often each screen asks whether the page is behind another device (#1698): one check for each
// way it starts a round, so one that goes missing shows.
const AFRESH_CHECKS: Record<string, number> = {
  'arabic/chat/InnChat': 1,
  'arabic/core/WordLessons': 4,
  'arabic/echo/EchoWell': 2,
  'arabic/finale/StrangerAtTheGate': 1,
  'arabic/lesson/ScriptLesson': 3,
  'arabic/lesson/Trial': 1,
  'arabic/phrases/CoffeeCorner': 3,
  'morse/lesson/Lesson': 2,
  'morse/lesson/Trial': 1,
  'morse/qso/FarStation': 1,
  'morse/qso/FortyWinters': 1,
  'morse/qso/RadioRoom': 1,
  'morse/recognition/Recognition': 1,
  'morse/send/SendDrill': 3,
  'morse/words/WordDrill': 5,
};

it('every way a screen starts a round still asks whether the page is behind', () => {
  const checks = screens.map((s) => [s.name, s.text.split('afresh()').length - 1] as const);
  expect(Object.fromEntries(checks.filter(([, n]) => n > 0))).toEqual(AFRESH_CHECKS);
});

// A page behind another device must open the door afresh before the next round (#1698). Only a
// screen with its own next round gives `onHere`, so a new one that never asks is seen here.
it('every screen that starts its next round itself asks first whether the page is behind', () => {
  // Their next round is started by WordDrill, which asks.
  const startedElsewhere = ['morse/words/LongCopy', 'morse/words/Rush'];
  const forgot = screens
    .filter((s) => s.text.includes('<NextStep onHere') && !s.text.includes('useAfresh()'))
    .map((s) => s.name);
  expect(forgot).toEqual(startedElsewhere);
});
