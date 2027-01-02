// node shoot.cjs <folder of a pages.cjs> <out> [size,...] [state,...]: each state at each size, with what a look can miss.
// Sizes: 320, 390, 1280, and 320L, 390L, where the reader set the browser's text to twice its size.
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '../../../..'), [dir, out, sizes, names] = process.argv.slice(2);
const P = require(path.resolve(dir, 'pages.cjs')); fs.mkdirSync(out, { recursive: true });
const url = (f) => (f.startsWith('@') ? path.join(ROOT, 'node_modules', f) : f);
const read = (f) => fs.readFileSync(f, 'utf8').replace(/url\((['"]?)(?!data:|#|file:)(.+?)\1\)/g, (_, q, u) => `url('file://${u.startsWith('@') ? url(u) : path.resolve(path.dirname(f), u)}')`);
const face = (family, file, weight) => `@font-face{font-family:'${family}';src:url('file://${ROOT}/node_modules/@fontsource/${file}.woff2');font-weight:${weight}}`;
const css = [500, 700, 800].map((w) => face('Alegreya Sans', `alegreya-sans/files/alegreya-sans-latin-${w}-normal`, w)).join('') + face('Noto Naskh Arabic', 'noto-naskh-arabic/files/noto-naskh-arabic-arabic-600-normal', '100 900')
  + ['theme.css', 'ui/button.css', 'ui/panel.css', ...(P.app || [])].map((f) => read(path.join(ROOT, 'src/core', f))).join('\n') + '.visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}' + P.css.map((f) => read(path.join(P.dir, f))).join('\n') + (P.extra || '');
const SIZES = { 320: [320, 568], 390: [390, 844], 1280: [1280, 800], '320L': [320, 568, 32], '390L': [390, 844, 32], 1024: [1024, 768], 1920: [1920, 1080], 768: [768, 1024], '1280L': [1280, 800, 32], 844: [844, 390] };
(async () => {
  const br = await chromium.launch(); let bad = 0;
  for (const s of (sizes || '320,390,1280,320L,390L,1280L,844,768,1024,1920').split(',')) {
    const [width, height, font] = SIZES[s], ctx = await br.newContext({ viewport: { width, height }, deviceScaleFactor: width > 800 ? 1.5 : 2 });
    for (const [name, [, html]] of Object.entries(P.STATES)) {
      if (names && !names.split(',').includes(name)) continue;
      const p = await ctx.newPage(), tmp = path.join(out, `.${s}-${name}.html`);
      fs.writeFileSync(tmp, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Waymark</title><style>${css}</style><body>${html}`);
      if (font) await (await ctx.newCDPSession(p)).send('Page.setFontSizes', { fontSizes: { standard: font, fixed: font } });
      await p.goto('file://' + tmp); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(120);
      const faults = await p.evaluate(() => {
        const o = [], W = document.documentElement.clientWidth, say = (e) => (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 28);
        if (document.documentElement.scrollWidth > W) o.push(`scrolls sideways: ${document.documentElement.scrollWidth}`);
        const seen = (e) => e.checkVisibility() && !e.closest('.visually-hidden,[hidden]') && getComputedStyle(e.closest('.panel__head') ?? e).clipPath === 'none' && getComputedStyle(e).clipPath === 'none';
        for (const e of document.querySelectorAll('button,a,input')) { if (!seen(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 44) o.push(`small ${Math.round(r.width)}x${Math.round(r.height)}: ${say(e)}`); if (e.scrollWidth > e.clientWidth + 1) o.push(`cut: ${say(e)}`); }
        // every word of text: inside the window, and inside the board or button it stands on
        const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const t = w.currentNode, e = t.parentElement; if (!t.data.trim() || !seen(e) || getComputedStyle(e).position === 'absolute') continue;
          const g = document.createRange(); g.selectNodeContents(t); const home = e.closest('button,a,.dice__sign,li,.panel'), h = home?.getBoundingClientRect();
          for (const r of g.getClientRects()) if (r.right > W + 1 || r.left < -1 || (h && h.width > 2 && (r.right > h.right + 1 || r.left < h.left - 1 || r.bottom > h.bottom + 3))) { o.push(`out: ${t.data.trim().slice(0, 28)}`); break; }
        }
        const gold = document.querySelector('.dice__sign')?.getBoundingClientRect(); if (gold && gold.bottom > innerHeight) o.push(`the gold-only line ends at ${Math.round(gold.bottom)} of ${innerHeight}`);
        return [...new Set(o)];
      });
      // A dialog scrolls in itself: a window as tall as it shows it whole.
      const board = await p.evaluate(() => document.querySelector('.dialog__board')?.scrollHeight);
      if (board) { await p.screenshot({ path: path.join(out, `${name}-open-${s}.png`) }); await p.setViewportSize({ width, height: Math.max(height, board + 160) }); }
      await p.screenshot({ path: path.join(out, `${name}-${s}.png`), fullPage: true });
      const high = await p.evaluate(() => document.documentElement.scrollHeight); if (faults.length) bad++;
      console.log(`${s} ${name} ${width}x${high}`, faults.join(' | ')); if (board) await p.setViewportSize({ width, height }); await p.close(); fs.rmSync(tmp);
    }
    await ctx.close();
  }
  await br.close(); console.log(bad ? `${bad} with faults` : 'no faults');
})();
