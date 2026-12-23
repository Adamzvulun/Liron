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

// 200% text: the root is 112.5% of the browser's size, so twice that is 225%.
for (const [name, path, state, rows, letters] of [
  [
    'the letter you meet',
    '/caravanserai?open=lesson',
    { lesson: 1 },
    [lessonWord(1, 'باب', 'door', 1)],
    '.arabic__big',
  ],
  ['the echo well’s pair', '/caravanserai?open=echo', { lesson: 2 }, pairs, '.arabic__chip'],
] as const)
  test(`${name} stays in its box at 200% text (#997)`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await signedIn(page, [], [], state, [...rows]);
    await page.goto(path);
    await expect(page.locator(letters).first()).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    // How much taller each letter is than its box.
    const spill = await page
      .locator(letters)
      .evaluateAll((boxes) =>
        boxes.map((box) =>
          Math.max(0, parseFloat(getComputedStyle(box).fontSize) - box.clientHeight),
        ),
      );
    expect(spill).toEqual(spill.map(() => 0));
    // Nor does a grown box push the page sideways, down to the narrowest phone.
    for (const width of [412, 320]) {
      await page.setViewportSize({ width, height: 839 });
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width);
    }
  });

test('the hall’s small title reads at 4.5 to 1 over every painting (#997)', async ({ page }) => {
  test.setTimeout(90_000);
  await signedIn(page, [], [], {}, []);
  for (const path of [
    '/signal-tower?open=koch',
    '/signal-tower?open=radio',
    '/signal-tower?open=trial',
    '/caravanserai?open=write',
    '/caravanserai?open=chat',
  ])
    for (const [width, height] of [
      [1280, 720],
      [900, 900],
      [1280, 520],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      const title = page.locator('.place-screen__title');
      await expect(page.locator('.hall-backdrop img')).toBeVisible();
      await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
      // Where the words are, and their color; then a picture of what lies under them.
      const { color, clip } = await title.evaluate((el: HTMLElement) => {
        const words = document.createRange();
        words.selectNodeContents(el);
        const text = words.getBoundingClientRect();
        // The letters' font box can stand taller than the line: only what is in the title counts.
        const own = el.getBoundingClientRect();
        const x = Math.ceil(text.x);
        const y = Math.ceil(Math.max(text.y, own.y));
        const width = Math.floor(text.right) - x;
        const height = Math.floor(Math.min(text.bottom, own.bottom)) - y;
        const color = getComputedStyle(el).color;
        el.style.color = 'transparent';
        el.style.textShadow = 'none';
        return { color, clip: { x, y, width, height } };
      });
      const under = (await page.screenshot({ clip })).toString('base64');
      const ratio = await page.evaluate(
        async ([png, ink]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${png}`;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d');
          if (!context) return 0;
          context.drawImage(image, 0, 0);
          const light = (rgb: ArrayLike<number>) =>
            [0.2126, 0.7152, 0.0722].reduce((sum, share, i) => {
              const c = (rgb[i] ?? 0) / 255;
              return sum + share * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
            }, 0);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
          let brightest = 0;
          for (let i = 0; i < pixels.length; i += 4)
            brightest = Math.max(brightest, light(pixels.subarray(i, i + 3)));
          return (light(ink.match(/\d+/g)?.map(Number) ?? []) + 0.05) / (brightest + 0.05);
        },
        [under, color] as const,
      );
      expect.soft(ratio, `${path} at ${width}×${height}`).toBeGreaterThanOrEqual(4.5);
    }
});
