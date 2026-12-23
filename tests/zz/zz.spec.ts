import { expect, test, type Page } from '@playwright/test';
const S = '/tmp/claude-0/s/317664824994/scratchpad/p1054';
async function open(page: Page, url: string) {
  const log: string[] = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && log.push(m.type() + ' ' + m.text()));
  page.on('pageerror', (e) => log.push('pageerror ' + e.message));
  await page.addInitScript(() => {
    (window as any).csp = [];
    document.addEventListener('securitypolicyviolation', (e) => (window as any).csp.push(e.violatedDirective + ' ' + e.blockedURI));
  });
  const res = await page.goto(url);
  expect(res!.headers()['content-security-policy']).toContain("style-src 'self'");
  return log;
}
const filled = (page: Page, n: number) => expect.poll(() => page.evaluate(() => [...document.querySelectorAll('svg')].filter((s) => s.querySelector('path')).length)).toBe(n);
const state = (page: Page) => page.evaluate(() => ({ csp: (window as any).csp, styleAttrs: document.querySelectorAll('svg [style]').length, ids: document.querySelectorAll('svg [id]').length, bad: [...document.querySelectorAll('svg')].filter((s) => /NaN|undefined|url\(/.test(s.innerHTML)).length }));

for (const [name, url, n, vp] of [
  ['sheet', '?s=sheet', 30, { width: 984, height: 900 }],
  ['build', '?s=matrix&m=build', 36, { width: 1500, height: 900 }],
  ['skin', '?s=matrix&m=skin', 36, { width: 1500, height: 900 }],
  ['hair', '?s=matrix&m=hair', 41, { width: 1500, height: 900 }],
  ['face', '?s=matrix&m=face', 42, { width: 1400, height: 900 }],
  ['scarf', '?s=matrix&m=scarf', 44, { width: 1500, height: 900 }],
  ['joints', '?s=joints', 40, { width: 2000, height: 900 }],
  ['two', '?s=two', 3, { width: 760, height: 300 }],
  ['portraits', '?s=portraits', 36, { width: 1300, height: 900 }],
] as const) {
  test(name, async ({ page }) => {
    await page.setViewportSize(vp);
    const log = await open(page, '/' + url);
    await filled(page, n);
    console.log(name, JSON.stringify(await state(page)), JSON.stringify(log));
    await page.screenshot({ path: S + '/' + name + '.png', fullPage: true });
  });
}

test('eight on a 360 phone', async ({ browser }) => {
  for (const dpr of [2.625, 1]) {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, baseURL: 'http://127.0.0.1:4244' });
    const log = await open(page, '/?s=eight&w=49&h=81');
    await filled(page, 8);
    console.log('eight', JSON.stringify(await state(page)), JSON.stringify(log), 'scrollW', await page.evaluate(() => document.documentElement.scrollWidth));
    await page.screenshot({ path: S + '/eight-' + Math.round(dpr) + '.png', clip: { x: 0, y: 0, width: 360, height: 220 } });
    await page.close();
  }
});

test('first load, second figure, failure and recovery', async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((done) => (release = done));
  const asked: string[] = [];
  await page.route(/assets\/(slim|average|broad|head|pole)-.*\.js/, async (r) => { asked.push(r.request().url().split('/').pop()!); await gate; await r.continue(); });
  const log = await open(page, '/?s=load');
  const fig = page.locator('svg.fig').first();
  await expect.poll(() => asked.length).toBe(2);
  const before = await fig.boundingBox();
  const under0 = await page.getByText('under').boundingBox();
  const empty = await fig.evaluate((s) => s.innerHTML);
  await page.screenshot({ path: S + '/load-empty.png', clip: { x: 0, y: 0, width: 600, height: 320 } });
  // every frame from here: was the figure ever partly there?
  await page.evaluate(() => { const w = window as any; w.counts = new Set(); const tick = () => { w.counts.add(document.querySelector('svg.fig')!.querySelectorAll('path').length); requestAnimationFrame(tick); }; tick(); });
  release();
  await filled(page, 1);
  await page.waitForTimeout(200);
  console.log('load before', JSON.stringify(before), 'after', JSON.stringify(await fig.boundingBox()), 'under', under0!.y, (await page.getByText('under').boundingBox())!.y, 'emptyLen', empty.length, 'pathcounts', await page.evaluate(() => [...(window as any).counts]));
  // second figure in the same clothes: there in the same task as the click
  const sync = await page.evaluate(async () => { document.getElementById('more')!.click(); await Promise.resolve(); await new Promise((r) => queueMicrotask(() => r(0))); return [...document.querySelectorAll('svg.fig')].map((s) => s.querySelectorAll('path').length); });
  console.log('second, right after the click', JSON.stringify(sync), 'files asked', JSON.stringify(asked));
});

for (const [label, how] of [['abort', 'abort'], ['404', '404']] as const) {
  test('a failed load then works again: ' + label, async ({ page }) => {
    let fail = true;
    const asked: string[] = [];
    await page.route(/assets\/(slim|average|broad|head|pole)-.*\.js/, async (r) => {
      const f = r.request().url().split('/').pop()!;
      asked.push(f + (fail && f.startsWith('average') ? ' FAIL' : ''));
      if (fail && f.startsWith('average')) return how === 'abort' ? r.abort('internetdisconnected') : r.fulfill({ status: 404, body: 'no' });
      return r.continue();
    });
    const log = await open(page, '/?s=load');
    await expect.poll(() => log.filter((l) => l.includes('did not load')).length).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    const box0 = await page.locator('svg.fig').boundingBox();
    const n0 = await page.locator('svg.fig path').count();
    fail = false;
    await page.waitForTimeout(1500);
    const stays = await page.locator('svg.fig path').count();
    await page.locator('#remount').click();
    await page.waitForTimeout(2000);
    const n1 = await page.locator('svg.fig path').count();
    await page.locator('#broad').click();
    await page.waitForTimeout(800);
    const nb = await page.locator('svg.fig path').count();
    await page.locator('#avg').click();
    await page.waitForTimeout(1500);
    const n2 = await page.locator('svg.fig path').count();
    await page.reload();
    await filled(page, 1);
    console.log(label, 'box', JSON.stringify(box0), 'paths failed', n0, 'left alone', stays, 'remounted', n1, 'broad', nb, 'back to average', n2, 'reload ok', 'asked', JSON.stringify(asked), 'log', JSON.stringify(log.map((l) => l.slice(0, 200))), 'csp', JSON.stringify((await state(page)).csp));
  });
}

test('screen reader', async ({ page }) => {
  await open(page, '/?s=two');
  await filled(page, 3);
  console.log('a11y tree', await page.locator('body').ariaSnapshot());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Accessibility.enable');
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  console.log('ax', JSON.stringify(nodes.filter((n: any) => !n.ignored).map((n: any) => n.role?.value + ':' + (n.name?.value ?? ''))));
  console.log('figures', JSON.stringify(await page.locator('svg').evaluateAll((s) => s.map((e) => [e.getAttribute('aria-hidden'), e.querySelectorAll('title,desc,text,a,[tabindex]').length, e.querySelectorAll('path').length, e.innerHTML.length]))));
});

test('a new build while on screen', async ({ page }) => {
  await page.route(/assets\/broad-.*\.js/, async (r) => { await new Promise((d) => setTimeout(d, 1000)); await r.continue(); });
  await open(page, '/?s=load');
  await filled(page, 1);
  await page.locator('#broad').click();
  await page.waitForTimeout(300);
  console.log('blink: paths 300ms after choosing broad', await page.locator('svg.fig path').count());
  await filled(page, 1);
});
