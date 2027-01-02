// node shot.cjs <out> [size,...] [state,...]: one picture of each state, and what measures wrong.
// First, from the repo's root: npx vite --config docs/design/haggle-v0/src/vite.config.ts docs/design/haggle-v0/src
const { chromium } = require('@playwright/test');
const { mkdirSync } = require('node:fs');
const [out, sizes = '320,390,1280,320L,390L,1280L', names] = process.argv.slice(2);
// Width, height, the reader's text size, and how much of the height a phone's number keys take.
const SIZES = {
  320: [320, 568, 16, 260], 390: [390, 844, 16, 336], 1280: [1280, 800, 16, 0], '320L': [320, 640, 32, 320], '390L': [390, 844, 32, 336], '1280L': [1280, 800, 32, 0],
  360: [360, 640, 16, 290], 844: [844, 390, 16, 200], 768: [768, 1024, 16, 0], 1920: [1920, 1080, 16, 0],
};
const STATES = {
  stall: 'at=stall', 'stall-asking': 'at=stall&stall=asking', 'stall-won': 'at=stall&stall=won', 'stall-lost': 'at=stall&stall=lost', 'stall-today': 'at=stall&stall=today', 'stall-changed': 'at=stall&stall=changed', 'stall-poor': 'at=stall&gold=100',
  start: 'at=start', both: 'at=both', loading: 'at=loading', failed: 'at=failed', few: 'at=few', 'few-arabic': 'at=few-arabic', 'few-morse': 'at=few-morse',
  says: 'at=says', fetching: 'at=fetching', typing: 'at=typing&typed=50', empty: 'at=empty', 'typing-long': 'at=typing&typed=800', writing: 'at=typing&writing', 'writing-morse': 'at=typing&writing&morse', 'writing-long': 'at=typing&writing&morse&price=800', mute: 'at=mute',
  right: 'at=right', wrong: 'at=wrong', 'right-morse': 'at=right&morse', 'wrong-morse': 'at=wrong&morse&price=800', last: 'at=last', leaving: 'at=says&leaving',
  won: 'at=won', lost: 'at=lost', settling: 'at=settling', noanswer: 'at=noanswer', 'refused-today': 'at=refused-today', 'refused-day': 'at=refused-day', 'refused-owned': 'at=refused-owned',
};
/** With the number keys up. */
const KEYS = ['says', 'typing', 'typing-long', 'writing', 'writing-long', 'mute', 'empty'];
(async () => {
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  let bad = 0;
  for (const s of sizes.split(',')) {
    const [width, height, font, keys] = SIZES[s];
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: width > 800 ? 1.5 : 2, reducedMotion: 'reduce' });
    for (const [name, query] of Object.entries(STATES)) {
      if (names && !names.split(',').includes(name)) continue;
      const page = await ctx.newPage();
      if (font !== 16) await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: font, fixed: font } });
      await page.goto(`http://localhost:5194/?${query}`);
      await page.waitForSelector(query.startsWith('at=stall') ? '.market__ware' : '.haggle');
      await page.evaluate(() => document.fonts.ready);
      await page.waitForFunction(() => [...document.images].every((i) => i.complete || i.loading === 'lazy'));
      await page.waitForTimeout(name.startsWith('stall') ? 900 : 350);
      await page.evaluate(() => {
        const b = document.querySelector('.back').getBoundingClientRect();
        document.documentElement.style.setProperty('--leave', `${b.bottom + 8}px`);
        document.activeElement?.blur();
      });
      const faults = await page.evaluate(() => {
        const o = [], W = document.documentElement.clientWidth;
        const say = (e) => (e.innerText || e.getAttribute('aria-label') || e.className).trim().replace(/\s+/g, ' ').slice(0, 28);
        if (document.documentElement.scrollWidth > W) o.push(`scrolls sideways: ${document.documentElement.scrollWidth}`);
        const seen = (e) => e.checkVisibility() && !e.closest('.visually-hidden, .place-screen__title');
        const mine = '.haggle, .market__haggle, .market__was, .leave-round';
        for (const e of document.querySelectorAll('button, a, input, label:has(input)')) {
          if (!seen(e) || e.matches('[type=radio], [type=checkbox]')) continue;
          const r = e.getBoundingClientRect();
          // The stall's own links are 36 px high with a mouse, by the app's rule.
          if ((r.width < 44 || r.height < 44) && e.closest(mine)) o.push(`small ${Math.round(r.width)}x${Math.round(r.height)}: ${say(e)}`);
        }
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const t = walk.currentNode, e = t.parentElement;
          if (!t.data.trim() || !seen(e)) continue;
          const g = document.createRange(); g.selectNodeContents(t);
          const h = e.closest('button, a, .haggle__told, .haggle__writing, li, .panel')?.getBoundingClientRect();
          const rs = [...g.getClientRects()];
          if (rs.some((r) => r.right > W + 1 || r.left < -1 || (h && (r.right > h.right + 1 || r.left < h.left - 1 || r.bottom > h.bottom + 3)))) o.push(`out: ${t.data.trim().slice(0, 28)}`);
          // A word broken over two lines.
          for (const m of t.data.matchAll(/[\p{L}\p{N}’]+/gu)) {
            g.setStart(t, m.index); g.setEnd(t, m.index + m[0].length);
            if (new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size > 1) o.push(`broken: ${m[0]}`);
          }
        }
        const field = document.querySelector('.haggle__field');
        if (field && field.scrollWidth > field.clientWidth) o.push(`cut: ${field.value}`);
        return [...new Set(o)];
      });
      if (!name.startsWith('stall') && !/caught|Haggle|No new/.test(await page.locator('.panel__title').textContent())) faults.push('no title');
      await page.screenshot({ path: `${out}/${name}-${s}.png`, fullPage: true });
      const high = await page.evaluate(() => document.documentElement.scrollHeight);
      let note = '';
      if (keys && KEYS.includes(name)) {
        // The window over the keys, and the browser's own scroll to the field.
        await page.setViewportSize({ width, height: height - keys });
        await page.evaluate(() => scrollTo(0, 0));
        await page.focus('.haggle__field');
        await page.waitForTimeout(80);
        const at = await page.evaluate(() => {
          const b = ['.haggle__field', '.haggle__answer button'].map((q) => document.querySelector(q).getBoundingClientRect());
          return { top: Math.min(...b.map((r) => r.top)), low: Math.max(...b.map((r) => r.bottom)), y: scrollY };
        });
        note = ` keys: ends ${Math.round(at.low)} of ${height - keys}, scrolled ${Math.round(at.y)}`;
        if (at.low > height - keys || at.top < 0) faults.push('under the keys');
        await page.screenshot({ path: `${out}/${name}-keys-${s}.png` });
        await page.setViewportSize({ width, height });
      }
      if (faults.length) bad++;
      console.log(`${s} ${name} ${width}x${high}${note}`, faults.join(' | '));
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  console.log(bad ? `${bad} with faults` : 'no faults');
})();
