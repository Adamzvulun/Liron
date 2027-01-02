// node shot-arabic.cjs <out folder> [names, comma separated]: Pairs in Arabic in each state, and what
// measures wrong. First: npx vite --config docs/design/pairs/mockup/vite.config.ts docs/design/pairs/mockup
const { chromium } = require('@playwright/test');
const { mkdirSync } = require('node:fs');
const [out, only] = process.argv.slice(2);
const S = [320, 568], P = [390, 844], W = [1280, 720], L = [568, 320];
const big = { text: 32 }, root = { root: '225%' };
const SHOTS = {
  'hall-1440': ['at=hall', [1440, 900]],
  'hall-390': ['at=hall', P], 'hall-360': ['at=hall', [360, 640]], 'hall-320': ['at=hall', S], 'hall-412x560': ['at=hall', [412, 560]],
  'hall-1280': ['at=hall', W], 'hall-1920': ['at=hall', [1920, 1080]], 'hall-1366': ['at=hall', [1366, 768]], 'hall-1024': ['at=hall', [1024, 768]],
  'hall-600': ['at=hall', [600, 1024]], 'hall-768': ['at=hall', [768, 1024]], 'hall-820': ['at=hall', [820, 1180]],
  'hall-trial-1280': ['at=hall&trial&all&game=letters', W], 'hall-trial-390': ['at=hall&trial&all', P], 'hall-trial-768': ['at=hall&trial&all', [768, 1024]], 'hall-trial-320': ['at=hall&trial&all', S],
  'hall-locked-1280': ['at=hall&locked', W], 'hall-locked-390': ['at=hall&locked', P], 'hall-locked-320': ['at=hall&locked', S],
  'hall-big-1280': ['at=hall', W, big], 'hall-big-390': ['at=hall', P, big],
  'hall-focus-1280': ['at=hall', W, { focus: '[data-station=pairs]' }], 'hall-focus-390': ['at=hall', P, { focus: '[data-station=pairs]' }],
};
// What is pressed for each scene: s0 is pair 0's sound, w0 its word or letter.
const SCENES = {
  closed: '', playing: 's0', word: 'w0', apart: 's0 w1', found: 's0 w0', mute: 's0 w0 s1',
  mixed: 's0 w0 s1 w1 s2', all: 's0 w0 s1 w1 s2 w2 s3 w3 s4 w4 s5 w5',
};
for (const game of ['words', 'letters'])
  for (const [size, at, more] of [[390, P], [320, S], [1280, W], ['low', L], ['big-320', S, big], ['big-390', P, big], ['big-1280', W, big], ['root-320', S, root]]) {
    const q = `game=${game}`, g = game[0];
    for (const w of ['', '&writing']) {
      SHOTS[`${g}-start${w && '-w'}-${size}`] = [q + w, at, more];
      for (const deck of game === 'words' ? ['', 'long'] : [''])
        for (const [scene, press] of Object.entries(SCENES))
          SHOTS[`${g}-${scene}${deck && '-long'}${w && '-w'}-${size}`] = [`${q}${w}&deck=${deck || 'short'}${scene === 'mute' ? '&mute=1' : ''}`, at, { ...more, press }];
    }
    SHOTS[`${g}-few-${size}`] = [`${q}&few`, at, more];
    for (const n of [10, 8]) for (const w of ['', '&writing']) SHOTS[`${g}-mixed${n}${w && '-w'}-${size}`] = [`${q}${w}&n=${n}&deck=long`, at, { ...more, press: SCENES.mixed }];
  }
SHOTS['w-heard-390'] = ['ends', P, { press: 's0' }];
SHOTS['w-focus-390'] = ['', P, { press: 's0 w0', focus: '.pairs__card:nth-child(5)' }];
SHOTS['w-forced-390'] = ['writing', P, { press: SCENES.mixed, forced: 'active' }];
SHOTS['l-forced-390'] = ['game=letters', P, { press: SCENES.mixed, forced: 'active' }];

// Every public word and letter on the smallest cards: node shot-arabic.cjs <out> every
for (let i = 0; only?.startsWith('every') && i < 54; i++)
  for (const w of ['', '&writing'])
    for (const game of i < 5 ? ['words', 'letters'] : ['words'])
      for (const press of game === 'letters' ? [SCENES.all, 'w0', 'w1', 'w2', 'w3', 'w4', 'w5'] : [SCENES.all, 's0 w1', 's2 w3', 's4 w5'])
        SHOTS[`every-${game[0]}-${i}${w && '-w'}-${press.length > 9 ? 'all' : press.replace(' ', '')}`] = [`game=${game}&six=${i}${w}`, S, { press }];

(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const names = Object.entries(SHOTS).filter(([name]) => !only || only.split(',').some((o) => (o.endsWith('$') ? name === o.slice(0, -1) : name.startsWith(o))));
  const one = async ([name, [query, [width, height], more = {}]]) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 900 ? 2 : 1, forcedColors: more.forced });
    if (more.text) await (await page.context().newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: more.text } });
    await page.goto(`http://localhost:5193/arabic.html?${query}`);
    if (more.root) await page.addStyleTag({ content: `:root{font-size:${more.root} !important}` });
    await page.waitForSelector('.place-screen', { state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete));
    await page.waitForTimeout(700);
    if (more.press !== undefined) {
      await page.getByRole('button', { name: 'Deal the cards' }).click();
      await page.waitForTimeout(700);
      for (const p of more.press.split(' ').filter(Boolean)) {
        await page.evaluate((p) => {
          const i = window.dealt.findIndex((c) => c.id === p[1] && c.sound === (p[0] === 's'));
          document.querySelectorAll('.pairs__card')[i]?.click();
        }, p);
        await page.waitForTimeout(more.press.length > 20 ? 60 : 250);
      }
      await page.mouse.move(2, 2);
      await page.waitForTimeout(600);
    }
    if (more.focus) { await page.keyboard.press('Tab'); await page.focus(more.focus); }
    const wrong = await page.evaluate(() => {
      const bad = [], de = document.documentElement, R = Math.round;
      if (de.scrollWidth > innerWidth) bad.push(`sideways ${de.scrollWidth}`);
      const cards = [...document.querySelectorAll('.pairs__card')].map((c) => c.getBoundingClientRect());
      if (cards.length) {
        bad.push(`card ${R(cards[0].width)}x${R(cards[0].height)}, last ends ${R(Math.max(...cards.map((c) => c.bottom)))} of ${innerHeight}`);
        if (cards.some((c) => c.width < 44 || c.height < 44)) bad.push('SMALL');
      }
      for (const el of document.querySelectorAll('.pairs__table, .pairs__table *, .pairs__sample *, .lesson__card p'))
        if (el.clientWidth > 1 && el.scrollWidth > el.clientWidth) bad.push(`spills: ${el.className} ${el.textContent}`);
      // The ink of every word against its card's inner line (5px in) and its tick.
      const pen = document.createElement('canvas').getContext('2d');
      let small = 99;
      for (const face of document.querySelectorAll('.pairs__face')) {
        const c = face.getBoundingClientRect(), t = face.parentElement.querySelector('.pairs__tick')?.getBoundingClientRect();
        const walk = document.createTreeWalker(face, NodeFilter.SHOW_TEXT);
        for (let n; (n = walk.nextNode()); ) {
          const css = getComputedStyle(n.parentElement), size = parseFloat(css.fontSize);
          small = Math.min(small, size);
          pen.font = `${css.fontWeight} ${size}px ${css.fontFamily}`;
          const r = document.createRange(); r.selectNodeContents(n);
          const arabic = /[\u0600-\u06ff]/.test(n.data) && !/[a-z]/i.test(n.data);
          const m = pen.measureText(n.data);
          for (const b of r.getClientRects()) {
            // A range's box is the font's own height, so its baseline is fontBoundingBoxAscent down.
            const base = b.top + (b.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
            const ink = { top: base - m.actualBoundingBoxAscent, bottom: base + m.actualBoundingBoxDescent, left: b.left, right: b.right };
            if (!arabic) { ink.top = Math.max(ink.top, b.top); ink.bottom = Math.min(ink.bottom, b.bottom); }
            const d = Math.min(ink.top - c.top, c.bottom - ink.bottom, ink.left - c.left, c.right - ink.right);
            if (d < 5.5) bad.push(`EDGE ${d.toFixed(1)} ${n.data}`);
            if (t && ink.top < t.bottom - 1 && ink.right > t.left + 1 && ink.bottom > t.top && ink.left < t.right) bad.push(`TICK ${n.data} by ${R(Math.min(t.bottom - ink.top, ink.right - t.left))}`);
          }
        }
      }
      if (small < 99) bad.push(`smallest ${small.toFixed(1)}`);
      const box = (s) => document.querySelector(s)?.getBoundingClientRect();
      const signs = [...document.querySelectorAll('.hall-frame:not(.hall-frame--shelf) .hall-sign__board')].map((b) => ({ n: b.textContent.slice(0, 9), r: b.getBoundingClientRect() }));
      const nx = box('.hall-next');
      if (nx) signs.push({ n: 'the bar', r: nx });
      const count = box('.khan__count');
      if (count) signs.push({ n: 'the count', r: count });
      signs.forEach((a, i) => signs.slice(i + 1).forEach((b) => {
        if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) bad.push(`${a.n} on ${b.n} by ${R(Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top))}`);
      }));
      return bad;
    });
    console.log(name.padEnd(26), wrong.join('; '));
    await page.screenshot({ path: `${out}/${name}.png` });
    await page.close();
  };
  await Promise.all([0, 1, 2, 3].map(async (k) => { for (let i = k; i < names.length; i += 4) await one(names[i]); }));
  await browser.close();
})();
