import { expect, test } from './fixtures.ts';
import { lessonWord, pathWord, signedIn } from './fake-supabase.ts';

// Inside a station on a computer the hall's title is one small line, so the work is on the first
// screen (#997).

const met = ['alef', 'beh', 'teh', 'noon', 'yeh'].map((name) => `letter:${name}`);
const sounds = [
  'ɧask',
  'ɧašk',
  'ɧasan',
  'ɧukum',
  'ɧašam',
  'hask',
  'hašk',
  'hasan',
  'hukum',
  'hašam',
];
const pairs = sounds.map((latin, i) => {
  const row = pathWord(i + 1, ['حسك', 'حشك', 'حسن', 'حكم', 'حشم'][i % 5] ?? '', `word ${i}`);
  return { ...row, data: { ...row.data, pronunciation: latin } };
});

for (const [name, path, state, rows] of [
  ['the Koch lesson', '/signal-tower?open=koch', {}, []],
  [
    'the slate',
    '/caravanserai?open=write',
    { lesson: 1, streak: 0, met, done: false, sessions: 1 },
    [lessonWord(1, 'باب', 'door', 1)],
  ],
  ['the echo well', '/caravanserai?open=echo', { lesson: 2 }, pairs],
] as const)
  test(`${name} starts on the first screen of a computer (#997)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await signedIn(page, [], [], state, [...rows]);
    await page.goto(path);
    const first = page.locator('.lesson__card').getByRole('button').first();
    await expect(first).toBeVisible();
    await expect(first).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const title = page.locator('.place-screen__title');
    expect((await title.boundingBox())?.height).toBeLessThanOrEqual(32);
  });
