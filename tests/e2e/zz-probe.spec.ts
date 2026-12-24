import { test, type Page } from '@playwright/test';
import { emailLinkFragment, signedIn, fakeSupabase } from './fake-supabase.ts';

const say = (...a: unknown[]) => console.log('PROBE', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
function watch(page: Page, tag: string) {
  const t0 = Date.now();
  const at = () => `${tag} +${Date.now() - t0}`;
  page.on('pageerror', (e) => say(at(), 'pageerror', e.message.slice(0, 140)));
  page.on('console', (m) => say(at(), 'console', m.type(), m.text().slice(0, 160)));
  page.on('request', (r) => r.isNavigationRequest() && say(at(), 'navrequest', r.url().slice(0, 80)));
  page.on('framenavigated', (f) => f === page.mainFrame() && say(at(), 'navigated', f.url().slice(0, 80)));
  page.on('requestfailed', (r) => say(at(), 'requestfailed', r.url().slice(0, 90), r.failure()?.errorText));
}
const state = async (page: Page, tag: string) =>
  say(tag, 'url', page.url().slice(0, 90), 'text', (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 220));
const shot = async (page: Page, name: string) =>
  console.log(`SHOT ${name} ${(await page.screenshot({ type: 'jpeg', quality: 35, scale: 'css' })).toString('base64')}`);

test('features', async ({ page }) => {
  await page.goto('/welcome/');
  say(await page.evaluate(() => ({
    MediaRecorder: typeof MediaRecorder,
    mediaDevices: !!navigator.mediaDevices?.getUserMedia,
    forcedColors: matchMedia('(forced-colors: active)').media,
    forcedAdjust: CSS.supports('forced-color-adjust', 'none'),
    audio: ['audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg'].map((t) => new Audio().canPlayType(t)),
    ua: navigator.userAgent,
  })));
});

for (const clock of [false, true]) {
  test(`timestamps clock=${clock}`, async ({ page }) => {
    if (clock) await page.clock.install();
    await page.goto('/welcome/');
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      document.body.innerHTML = '<button id="b" style="width:200px;height:100px">go</button>';
      const note = (e: Event) =>
        console.log(`ts ${e.type} event=${e.timeStamp} now=${new Event('n').timeStamp} perf=${performance.now()} active=${document.activeElement?.id || document.activeElement?.tagName}`);
      for (const t of ['keydown', 'click', 'touchstart', 'pointerdown']) addEventListener(t, note, true);
    });
    watch(page, `ts${clock}`);
    await page.locator('#b').tap();
    await page.waitForTimeout(600);
    await page.locator('#b').click();
    await page.waitForTimeout(600);
    say('focused after click', await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName));
    await page.locator('#b').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    await page.keyboard.press('Tab');
    say('after Tab', await page.evaluate(() => document.activeElement?.tagName));
  });
}

for (const how of ['plain', 'plain2', 'slowcss', 'slownav']) {
  test(`signout ${how}`, async ({ page }) => {
    await signedIn(page);
    if (how === 'slowcss')
      await page.route('**/assets/AuthScreens-*', async (r) => {
        await new Promise((d) => setTimeout(d, 600));
        await r.continue().catch(() => {});
      });
    if (how === 'slownav')
      await page.route('http://localhost:*/', async (r) => {
        await new Promise((d) => setTimeout(d, 800));
        await r.continue().catch(() => {});
      });
    await page.goto('/settings');
    const out = page.getByRole('button', { name: 'Sign out' });
    await out.waitFor();
    await page.waitForTimeout(1000);
    watch(page, how);
    await out.click();
    for (const ms of [150, 500, 1500, 4000]) {
      await page.waitForTimeout(ms);
      await state(page, `${how} after${ms}`).catch((e) => say(how, String(e).slice(0, 80)));
    }
    await shot(page, `signout-${how}`);
  });
}

for (const type of ['invite', 'recovery'] as const) {
  test(`email link ${type}`, async ({ page }) => {
    await fakeSupabase(page, []);
    watch(page, type);
    page.on('request', (r) => r.url().includes('54321') && say(type, 'req', r.method(), r.url().slice(22, 90)));
    await page.goto(`/${emailLinkFragment(type)}`);
    for (const ms of [2000, 5000]) {
      await page.waitForTimeout(ms);
      await state(page, `${type} ${ms}`);
      say(type, 'hashlen', new URL(page.url()).hash.length, 'keys', await page.evaluate(() => Object.keys(localStorage)));
    }
    await shot(page, `link-${type}`);
  });
}

test('cancelled requests at a reload', async ({ page }) => {
  await signedIn(page);
  await page.addInitScript(() => {
    addEventListener('error', (e) => console.log('INPAGE error', e.message));
    addEventListener('unhandledrejection', (e) => console.log('INPAGE unhandled', String(e.reason)));
  });
  await page.route('http://127.0.0.1:54321/rest/**', async (r) => {
    await new Promise((d) => setTimeout(d, 1500));
    await r.fallback().catch(() => {});
  });
  watch(page, 'cancel');
  await page.goto('/');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForTimeout(4000);
  await state(page, 'cancel end');
});

test('square signs', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  await page.waitForTimeout(4000);
  say(await page.evaluate(() => ({
    w: innerWidth, h: innerHeight,
    view: (() => { const v = document.querySelector('.city__view')!; return [v.scrollLeft, v.scrollTop, v.scrollWidth, v.scrollHeight]; })(),
    signs: [...document.querySelectorAll('.city__plaque')].map((s) => {
      const r = s.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return [s.textContent!.slice(0, 14), s.hasAttribute('data-cut'), getComputedStyle(s).visibility, Math.round(r.x), Math.round(r.y), Math.round(r.width), top?.tagName + '.' + top?.className];
    }),
  })));
  await shot(page, 'square');
  const link = page.locator('a.city__place--caravanserai .city__plaque');
  watch(page, 'square');
  await link.tap({ timeout: 8000 }).catch((e) => say('tap failed', String(e).slice(0, 900)));
  await page.waitForTimeout(1500);
  await state(page, 'after tap');
});

test('guidebook page turn', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  const measure = () =>
    page.evaluate(() => {
      const t = document.activeElement!;
      const scrollers = [...document.querySelectorAll('*')].filter((e) => e.scrollTop > 0).map((e) => [e.tagName + '.' + e.className, e.scrollTop]);
      const r = t.getBoundingClientRect();
      return { focus: t.tagName + ' ' + t.textContent!.slice(0, 30), top: r.y, height: r.height, inner: innerHeight, scrollY, scrollers };
    });
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Your House', exact: true }).click();
  await page.waitForTimeout(1500);
  say('page1', await measure());
  const next = page.getByRole('button', { name: /^Next|The Fellowship/ }).last();
  await next.scrollIntoViewIfNeeded();
  await next.tap();
  await page.waitForTimeout(1500);
  say('page2', await measure());
  await shot(page, 'guide');
});

for (const [path, file] of [['/signal-tower', 'TowerHall'], ['/guidebook', 'Guidebook']]) {
  test(`release removed ${file}`, async ({ page }) => {
    await signedIn(page);
    let loads = 0;
    page.on('request', (r) => r.isNavigationRequest() && loads++);
    await page.route(`**/assets/${file}-*.js`, async (r) => {
      if (loads > 1) return r.continue();
      await r.fulfill({ status: 404, body: 'Not found' });
    });
    watch(page, file!);
    await page.goto(path!);
    await page.waitForTimeout(6000);
    say(file, 'loads', loads);
    await state(page, file!);
  });
}
