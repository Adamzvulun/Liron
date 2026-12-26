// The two contact sheets, from shoot.ts's stills and film.ts's frames, as PNG beside the stills.
// The .jpg files here are those two, smaller.
//   node --experimental-strip-types docs/design/loading-1599/sheet.ts STILLS FILM
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const [stills = '', film = ''] = process.argv.slice(2);
if (!film) throw new Error('Say where the stills and the film are');
const img = (file: string) =>
  `<img src="data:image/${file.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(file, 'base64')}">`;
const shot = (file: string, caption: string, kind = 'phone') =>
  `<figure class="${kind}">${img(file)}<figcaption>${caption}</figcaption></figure>`;

const SAMPLES = [
  {
    id: 'skeleton',
    title: '1. The square’s outline',
    line: 'Quiet shapes stand where the real things will be, and lamplight passes over them.',
    first: '1 s: about to show',
    good: 'You see where everything will be, and nothing moves when it comes.',
    bad: 'Outlines like this are proven for lists and cards. For one big picture they stay rather empty. Other pages get only the words.',
  },
  {
    id: 'painting',
    title: '2. The blurred square',
    line: 'The square itself, soft at first. It sharpens in place when the real picture comes.',
    first: '1 s: here since 0.6 s',
    good: 'Something real to see soonest, and the change is the gentlest.',
    bad: 'Blurred, it could look like a fault without its words. Other pages get only the words.',
  },
  {
    id: 'gate',
    title: '3. The gate',
    line: 'Waymark’s own gate. Its doors move and its lamps glow while you wait.',
    first: '1 s: fading in',
    good: 'The same on every page: the square, a lesson, signing in.',
    bad: 'It says “wait” more than the other two, and a dark screen turns into a bright one.',
  },
];

const style = `
  body { margin: 0; padding: 36px 40px; background: #2a1a10; color: #f9e9c4; font: 500 19px/1.4 Inter, sans-serif; width: max-content; }
  h1 { margin: 0; font-size: 36px; } h2 { margin: 0; font-size: 28px; color: #ffd36b; }
  p { margin: 4px 0 0; } .top p { font-size: 21px; max-width: 1700px; }
  section { margin-top: 34px; padding-top: 24px; border-top: 2px solid #70482c; }
  .row { display: flex; gap: 22px; margin-top: 16px; }
  figure { margin: 0; } img { display: block; border-radius: 10px; box-shadow: 0 0 0 2px #70482c; }
  figcaption { margin-top: 8px; font-weight: 700; }
  .phone img { width: 300px; } .computer img { width: 820px; } .phone { width: 300px; } .film img { width: 250px; } .film { width: 250px; }
  .notes { max-width: 820px; font-size: 20px; margin-top: 14px; } .notes b { color: #ffd36b; }`;
const page = (title: string, intro: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><style>${style}</style><div class="top"><h1>${title}</h1><p>${intro}</p></div>${body}`;

const first = page(
  'While Waymark opens: three samples',
  'A first visit on a slow phone, signed in. Today the screen is white until 0.9 s, then plain wood until the square comes at about 2.3 s. In all three the wood comes by 0.6 s, and the square no later than today.',
  SAMPLES.map(
    (s) => `<section><h2>${s.title}</h2><p>${s.line}</p><div class="row">
      ${shot(`${stills}/${s.id}-1000.png`, s.first)}
      ${shot(`${stills}/${s.id}-1800.png`, '1.8 s')}
      ${shot(`${stills}/${s.id}-landed.png`, '2.4 s: the square arrives')}
      <div>${shot(`${stills}/${s.id}-computer.png`, 'A computer at 1.8 s', 'computer')}
      <div class="notes"><p><b>For:</b> ${s.good}</p><p><b>Against:</b> ${s.bad}</p></div></div>
    </div></section>`,
  ).join(''),
);

const second = page(
  'The same three, when the line is dead and on other pages',
  'After 10 seconds each one says so and offers another try. The outline and the blurred square are of the square, so other pages show the words on the wood instead.',
  SAMPLES.map(
    (s) => `<section><h2>${s.title}</h2><div class="row">
      ${shot(`${stills}/${s.id}-late.png`, '10 s, nothing came')}
      ${shot(`${stills}/${s.id}-out.png`, 'Signed out, signing in: 1.4 s')}
      ${shot(`${stills}/${s.id}-lesson.png`, 'A link to a lesson: 1.4 s')}
      ${shot(`${stills}/${s.id}-late-computer.png`, 'A computer at 10 s, nothing came', 'computer')}
    </div></section>`,
  ).join('') +
    `<section><h2>What comes next, the same in all three</h2><p>These are today’s own screens, filmed on the slow phone.</p><div class="row">
      ${shot(`${film}/gate-out/0800.jpg`, 'Signed out at the plain address: the landing page is there at 0.7 s, so no sample shows', 'film')}
      ${shot(`${film}/gate-login-out/2200.jpg`, 'The sign-in page, from 1.5 s', 'film')}
      ${shot(`${film}/gate-signal-tower-open-koch/2200.jpg`, 'The lesson’s link: the hall’s own waiting line, from 1.5 s', 'film')}
      ${shot(`${film}/gate-signal-tower-open-koch/4000.jpg`, 'The lesson, by 4 s', 'film')}
    </div></section>`,
);

const browser = await chromium.launch();
for (const [name, html] of [
  ['1599-loading', first],
  ['1599-loading-more', second],
] as const) {
  const tab = await browser.newPage({
    deviceScaleFactor: 2,
    viewport: { width: 1900, height: 1000 },
  });
  await tab.setContent(html);
  const { width, height } = await tab.evaluate(() => ({
    width: document.body.scrollWidth,
    height: document.body.scrollHeight,
  }));
  await tab.setViewportSize({ width: Math.max(width, 1), height });
  await tab.screenshot({ path: join(stills, `${name}.png`), fullPage: true });
  await tab.close();
}
await browser.close();
