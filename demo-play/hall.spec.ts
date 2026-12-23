import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { appendFileSync } from 'node:fs';

const OUT = '/tmp/claude-0/s/317664824994/scratchpad/play1002';
const SHOTS = `${OUT}/shots`;
const sizes = [
  { n: '360', viewport: { width: 360, height: 640 }, touch: true, clear: { top: 117, bottom: 142 } },
  { n: '412', viewport: { width: 412, height: 839 }, touch: true, clear: { top: 117, bottom: 114 } },
  { n: '1280', viewport: { width: 1280, height: 720 }, touch: false, clear: { top: 76, bottom: 104 } },
];

const measure = (page: Page) =>
  page.evaluate(() => {
    const r = (e: Element) => {
      const b = e.getBoundingClientRect();
      return [Math.round(b.x), Math.round(b.y), Math.round(b.right), Math.round(b.bottom)];
    };
    const all = (s: string) => [...document.querySelectorAll(s)];
    const line = document.querySelector('.hall-next__line')!;
    return {
      top: all('.hall-frame__top > :not(.hall-frame__slot), .hall-frame__rank').map(r),
      bar: r(document.querySelector('.hall-next')!),
      vh: innerHeight,
      scroll: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
      line: [line.scrollWidth - line.clientWidth, line.scrollHeight - line.clientHeight],
      chapter: (() => {
        const c = document.querySelector('.hall-next__name')!;
        return [c.scrollWidth - c.clientWidth, c.scrollHeight - c.clientHeight];
      })(),
      signs: all('.hall-sign').map((s) => ({
        t: s.querySelector('.hall-sign__title')!.textContent,
        box: r(s),
        titleH: Math.round(s.querySelector('.hall-sign__title')!.getBoundingClientRect().height),
        noteH: Math.round(s.querySelector('.hall-sign__note')!.getBoundingClientRect().height),
        fs: [
          getComputedStyle(s.querySelector('.hall-sign__title')!).fontSize,
          getComputedStyle(s.querySelector('.hall-sign__note')!).fontSize,
        ],
      })),
      small: all('.hall-frame *')
        .filter((e) =>
          [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()),
        )
        .map((e) => [e.textContent!.slice(0, 20), parseFloat(getComputedStyle(e).fontSize)])
        .filter((x) => (x[1] as number) < 14),
    };
  });

const axe = async (page: Page) =>
  (
    await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze()
  ).violations.map((v) => `${v.id}:${v.nodes.map((n) => n.target).join('|')}`);

const focused = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement;
    return `${e.tagName}.${e.className} "${e.textContent?.slice(0, 40)}"`;
  });

for (const s of sizes) {
  test(`play ${s.n}`, async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({
      baseURL,
      viewport: s.viewport,
      hasTouch: s.touch,
      isMobile: s.touch,
      deviceScaleFactor: s.touch ? 2 : 1,
    });
    const page = await ctx.newPage();
    const log: string[] = [];
    const say = (k: string, v: unknown) => log.push(`[${s.n}] ${k}: ${JSON.stringify(v)}`);
    const errors: string[] = [];
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    const shot = (name: string) =>
      page.screenshot({ path: `${SHOTS}/${s.n}-${name}.png`, animations: 'disabled' });
    const press = async (l: import('@playwright/test').Locator) =>
      s.touch ? l.tap() : l.click();
    const dialog = page.getByRole('dialog');
    const opened = page.getByTestId('opened');
    try {
      await page.goto('/demo.html');
      await expect(page.locator('.place-picture img')).toHaveClass(/--in/);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(400);
      await shot('yard');
      say('measure yard', await measure(page));
      say('clearArea', s.clear);
      say('axe yard', await axe(page));
      say('aria', (await page.locator('.hall-frame').ariaSnapshot()).split('\n'));

      // switch by tap
      await press(page.getByRole('tab', { name: /Common room/ }));
      await expect(page.getByRole('tab', { name: /Common room/ })).toHaveAttribute('aria-selected', 'true');
      await shot('inn');
      say('tabs on inn', await page.getByRole('tablist').ariaSnapshot());
      say('measure inn', await measure(page));
      say('axe inn', await axe(page));
      await press(page.getByRole('tab', { name: /Courtyard/ }));

      // arrows
      await page.getByRole('tab', { name: /Courtyard/ }).focus();
      const moves: string[] = [];
      for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'End', 'Home', 'ArrowDown', 'ArrowUp', 'Control+ArrowRight', 'Meta+ArrowRight', 'Alt+ArrowRight']) {
        await page.keyboard.press(k);
        moves.push(`${k} -> ${await focused(page)}`);
      }
      say('arrows', moves);

      // open station
      await press(page.getByRole('button', { name: /The slate/ }));
      say('opened after slate', await opened.textContent());
      // locked: tap, Escape
      const well = page.getByRole('button', { name: /The echo well/ });
      await press(well);
      await expect(dialog).toBeVisible();
      await page.waitForTimeout(500);
      await shot('locked');
      say('locked dialog', await dialog.innerText());
      say('locked focus', await focused(page));
      say('axe locked', await axe(page));
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      say('after escape focus', await focused(page));
      await press(well);
      await press(dialog.getByRole('button', { name: 'Close' }));
      say('after close focus', await focused(page));
      say('opened after locked', await opened.textContent());
      // keyboard on locked: Enter and Space
      await well.focus();
      await page.keyboard.press('Space');
      say('space opens', await dialog.count());
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      say('trap focus', await focused(page));
      await page.keyboard.press('Enter');
      say('enter closes', [await dialog.count(), await focused(page)]);
      // hurried: double press each locked sign
      for (const [tab, name] of [['Courtyard', /The echo well/], ['Common room', /innkeeper/], ['Common room', /singer/]] as const) {
        await press(page.getByRole('tab', { name: new RegExp(tab) }));
        const b = page.getByRole('button', { name });
        if (s.touch) { const bb = (await b.boundingBox())!; await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(80); await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); }
        else await b.dblclick();
        await page.waitForTimeout(500);
        say(`double ${name} dialog open`, await dialog.count());
        if (await dialog.count()) {
          await page.keyboard.press('Escape');
          say(`escape after double`, [await dialog.count(), await focused(page)]);
          if (await dialog.count()) await press(dialog.getByRole('button', { name: 'Close' }));
        }
      }
      // beside the board
      await press(page.getByRole('button', { name: /singer/ }));
      await page.mouse.click(4, 4);
      say('click beside: still open', await dialog.count());
      await page.keyboard.press('Escape');
      say('escape after click beside', await dialog.count());
      await press(page.getByRole('tab', { name: /Courtyard/ }));

      // story and rank
      const chapter = page.getByRole('button', { name: /Chapter 1/ });
      await press(chapter);
      await page.waitForTimeout(500);
      await shot('story');
      say('story', await dialog.innerText());
      say('axe story', await axe(page));
      await page.keyboard.press('Escape');
      say('story escape focus', await focused(page));
      const rank = page.getByRole('button', { name: /Your rank/ });
      await press(rank);
      await page.waitForTimeout(500);
      await shot('rank');
      say('rank', await dialog.innerText());
      say('axe rank', await axe(page));
      await press(dialog.getByRole('button', { name: 'Close' }));
      say('rank close focus', await focused(page));
      await press(page.getByRole('button', { name: 'Go' }));
      say('opened', await opened.textContent());

      // tab through from the top
      await page.reload();
      await expect(page.locator('.place-picture img')).toHaveClass(/--in/);
      await page.waitForTimeout(300);
      const order: string[] = [];
      for (let i = 0; i < 11; i++) {
        await page.keyboard.press('Tab');
        order.push(await focused(page));
        const bb = await page.evaluate(() => {
          const e = document.activeElement!.getBoundingClientRect();
          return { x: e.x, y: e.y, w: e.width, h: e.height };
        });
        const x = Math.max(0, bb.x - 14), y = Math.max(0, bb.y - 14);
        const w = Math.min(s.viewport.width - x, bb.w + 28), h = Math.min(s.viewport.height - y, bb.h + 28);
        if (w > 0 && h > 0) await page.screenshot({ path: `${SHOTS}/${s.n}-focus-${String(i).padStart(2, '0')}.png`, clip: { x, y, width: w, height: h }, animations: 'disabled' });
      }
      say('tab order', order);
      // hover
      if (!s.touch) {
        await page.getByRole('button', { name: /The fountain/ }).hover();
        await shot('hover');
      }
      // back
      await page.getByRole('link', { name: /Square/ }).click();
      say('back url', page.url());
    } finally {
      say('console', errors);
      appendFileSync(`${OUT}/log-${s.n}.txt`, log.join('\n') + '\n');
      await ctx.close();
    }
  });
}

test('the next step at many widths, long words, forced colors', async ({ page }) => {
  const log: string[] = [];
  const LINE80 = 'Learn the greetings at the coffee corner, then say each one back to the innkeeper.';
  log.push(`len ${LINE80.length}`);
  for (const [w, h] of [[320, 640], [360, 640], [375, 667], [390, 844], [411, 823], [412, 839], [599, 900], [600, 900], [640, 900], [768, 1024], [899, 700], [900, 700], [1024, 768], [1280, 720], [1920, 1080]]) {
    await page.setViewportSize({ width: w!, height: h! });
    for (const [label, q] of [['plain', ''], ['wide-words', `line=${encodeURIComponent('Now warm up with Mama Wahida, who minds the storyteller’s own mat by the window.')}`], ['rank-ghost', 'rank=Ghost%20of%20the%20Ether'], ['rank-tele', 'rank=Telegraphist'], ['rank-story', 'rank=Storyteller']]) {
      await page.goto(`/demo.html?${q}`);
      await page.evaluate(() => document.fonts.ready);
      const m = await measure(page);
      const barFromBottom = m.vh - m.bar[1]!;
      const topMax = Math.max(...m.top.map((t) => t[3]!));
      const clear = w! >= 600 ? { top: 76, bottom: 104 } : { top: 117, bottom: w! < 412 ? 142 : 114 };
      log.push(`${w}x${h} ${label}: bar ${barFromBottom}/${clear.bottom}${barFromBottom > clear.bottom ? ' OVER' : ''} top ${topMax}/${clear.top}${topMax > clear.top ? ' OVER' : ''} line-clip ${m.line} scroll ${m.scroll}`);
    }
  }
  // long story and long chapter on the smallest phone
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(`/demo.html?storylen=30&chapter=${encodeURIComponent('Chapter 12: The Long Night of the Caravan at the Far Dunes')}`);
  await page.screenshot({ path: `${SHOTS}/360-longchapter.png` });
  log.push('chapter ' + JSON.stringify((await measure(page)).chapter));
  await page.getByRole('button', { name: /Chapter 12/ }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/360-longstory.png` });
  log.push('axe longstory ' + JSON.stringify(await axe(page)));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(400);
  log.push('story scroll by keys ' + (await page.locator('.dialog__board').evaluate((e) => [e.scrollTop, e.scrollHeight, e.clientHeight].join())));
  await page.goto(`/demo.html?nogo=1&nostory=1&nroom=inn`);
  await page.screenshot({ path: `${SHOTS}/360-nogo.png` });
  log.push('nogo aria ' + (await page.locator('.hall-frame').ariaSnapshot()));
  log.push('axe nogo ' + JSON.stringify(await axe(page)));
  await page.emulateMedia({ forcedColors: 'active' });
  await page.goto('/demo.html');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/360-forced.png` });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
  await page.goto('/demo.html?color=var(--teal)&nroom=inn');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/1280-teal-dot.png` });
  appendFileSync(`${OUT}/log-widths.txt`, log.join('\n') + '\n');
});
