// node shot.cjs <out folder> [names, comma separated]: one picture of each state, and what measures wrong.
// First: npx vite --config docs/design/pairs/mockup/vite.config.ts docs/design/pairs/mockup
const { chromium } = require('@playwright/test');
const { mkdirSync } = require('node:fs');
const [out, only] = process.argv.slice(2);
const S = [320, 568], P = [390, 844], W = [1280, 720];
const big = { text: 32 };
const SHOTS = {
  'hall-390': ['at=hall', P], 'hall-360': ['at=hall', [360, 640]], 'hall-320': ['at=hall', S],
  'hall-412x560': ['at=hall&line=' + 'x'.repeat(7) + ' learn a letter and hear it in the two words that it opens for you now', [412, 560]],
  'hall-1280': ['at=hall', W], 'hall-1920': ['at=hall', [1920, 1080]], 'hall-768': ['at=hall', [768, 1024]], 'hall-820': ['at=hall', [820, 1180]],
  'hall-600': ['at=hall', [600, 1024]],
  'hall-trial-1280': ['at=hall&trial', W], 'hall-trial-390': ['at=hall&trial', P], 'hall-trial-320': ['at=hall&trial', S],
  'hall-locked-390': ['at=hall&locked', P], 'hall-locked-320': ['at=hall&locked', S], 'hall-locked-1280': ['at=hall&locked', W],
  'hall-big-390': ['at=hall', P, big], 'hall-big-320': ['at=hall', S, big], 'hall-big-1280': ['at=hall', W, big],
  'hall-focus-390': ['at=hall', P, { focus: '[data-station=pairs]' }], 'hall-focus-1280': ['at=hall', W, { focus: '[data-station=pairs]' }],
  'start-320': ['at=start', S], 'start-390': ['at=start&writing', P], 'start-1280': ['at=start', W],
  'start-big-320': ['at=start', S, big], 'start-big-1280': ['at=start', W, big],
  'few-320': ['at=few', S], 'few-390': ['at=few', P], 'few-1280': ['at=few', W],
};
for (const scene of ['closed', 'playing', 'heard', 'letter', 'apart', 'found', 'mute', 'mixed', 'all'])
  SHOTS[`${scene}-390`] = [`at=table&scene=${scene}`, P];
Object.assign(SHOTS, {
  'playing-w-390': ['at=table&scene=playing&writing', P], 'mixed-w-390': ['at=table&scene=mixed&writing', P],
  'focus-390': ['at=table&scene=mixed&writing', P, { focus: '[data-n="5"]' }],
  'mixed-320': ['at=table&scene=mixed&writing', S], 'wide-320': ['at=table&scene=all&writing&deck=wide', S], 'wide-open-320': ['at=table&scene=shown&writing&deck=wide', S],
  '10-320': ['at=table&n=10&scene=mixed', S], '8-320': ['at=table&n=8&scene=mixed', S], '10-390': ['at=table&n=10&scene=mixed', P], '8-390': ['at=table&n=8&scene=mixed', P],
  'mixed-1280': ['at=table&scene=mixed&writing', W], 'closed-1280': ['at=table', W], 'focus-1280': ['at=table&scene=mixed', W, { focus: '[data-n="7"]' }],
  '10-1280': ['at=table&n=10&scene=mixed', W], '8-1280': ['at=table&n=8&scene=mixed', W],
  'mixed-big-320': ['at=table&scene=mixed&writing', S, big], 'mixed-big-390': ['at=table&scene=mixed&writing', P, big], 'mixed-big-1280': ['at=table&scene=mixed&writing', W, big],
  'root-225-320': ['at=table&scene=all&writing&deck=wide', [320, 640], { root: '225%' }],
  'side-844': ['at=table&scene=mixed&writing', [844, 390]], 'side-568': ['at=table&scene=mixed&writing', [568, 320]], 'zoom-640': ['at=table&scene=mixed&writing', [640, 360]],
  'arabic-320': ['at=table&scene=all&deck=arabic&writing', S], 'arabic-390': ['at=table&scene=all&deck=arabic', P], 'arabic-big-320': ['at=table&scene=all&deck=arabic', S, big],
  'contrast-390': ['at=table&scene=mixed&writing', P, { forced: 'active' }],
  'paid-320': ['at=done', S], 'paid-390': ['at=done', P], 'paid-1280': ['at=done', W], 'none-320': ['at=done&gold=none', S], 'none-390': ['at=done&gold=none', P], 'none-1280': ['at=done&gold=none', W],
  'lost-320': ['at=done&gold=lost', S], 'lost-390': ['at=done&gold=lost', P], 'lost-1280': ['at=done&gold=lost', W], 'asking-390': ['at=done&gold=lost&busy', P], 'wait-390': ['at=done&gold=wait', P],
  'paid-big-320': ['at=done', S, big], 'lost-big-320': ['at=done&gold=lost', S, big],
});
(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  for (const [name, [query, [width, height], more = {}]] of Object.entries(SHOTS)) {
    if (only && !only.split(',').some((o) => name.startsWith(o))) continue;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 900 ? 2 : 1, forcedColors: more.forced });
    if (more.text) await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: more.text } });
    await page.goto(`http://localhost:5193/?${query}`);
    if (more.root) await page.addStyleTag({ content: `:root{font-size:${more.root} !important}` });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await page.waitForTimeout(600);
    if (more.focus) { await page.keyboard.press('Tab'); await page.focus(more.focus); }
    const wrong = await page.evaluate(() => {
      const bad = [], de = document.documentElement;
      if (de.scrollWidth > innerWidth) bad.push(`sideways ${de.scrollWidth}`);
      const cards = [...document.querySelectorAll('.pairs__card')].map((c) => c.getBoundingClientRect());
      if (cards.length) {
        const low = Math.max(...cards.map((c) => c.bottom));
        bad.push(`card ${Math.round(cards[0].width)}x${Math.round(cards[0].height)}, last ends ${Math.round(low)} of ${innerHeight}`);
        if (cards.some((c) => c.width < 44 || c.height < 44)) bad.push('SMALL');
      }
      for (const el of document.querySelectorAll('.pairs__table, .pairs__table *, .pairs__sample *, .lesson__card p'))
        if (el.clientWidth > 1 && (el.scrollWidth > el.clientWidth || (el.className === 'pairs__face' && el.scrollHeight > el.clientHeight + 4))) bad.push(`spills: ${el.className} ${el.textContent}`);
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const signs = [...document.querySelectorAll('.hall-frame:not(.hall-frame--shelf) .hall-sign__board')].map((b) => ({ n: b.textContent.slice(0, 8), r: b.getBoundingClientRect() }));
      const nx = box('.hall-next');
      if (nx) signs.push({ n: 'the bar', r: nx });
      signs.forEach((a, i) => signs.slice(i + 1).forEach((b) => {
        if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) bad.push(`${a.n} on ${b.n} by ${Math.round(Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top))}`);
      }));
      return bad;
    });
    console.log(name.padEnd(18), wrong.join('; '));
    await page.screenshot({ path: `${out}/${name}.png` });
    await page.close();
  }
  await browser.close();
})();
