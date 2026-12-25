import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { go } from './play-lesson.ts';
import { signedIn } from './fake-supabase.ts';

// A throwaway probe: what happens, in which order, and when. One `PROBE` line per test.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** Lines said by the page, stamped with this process's clock: the page's own may be a fake one. */
function watch(page: Page, who: string, lines: string[], t: { from: number }) {
  const add = (m: string) => lines.push(`${Date.now() - t.from} ${who} ${m}`);
  page.on('console', (m) => {
    if (m.text().startsWith('PB ')) add(m.text().slice(3));
    else if (m.type() === 'error') add(`err ${m.text().slice(0, 120)}`);
  });
  page.on('request', (r) => {
    if (r.isNavigationRequest()) add(`nav ${new URL(r.url()).pathname}`);
  });
}

const instrument = () => {
  const log = (m: string) => console.log(`PB ${m}`);
  new BroadcastChannel('sb-127-auth-token').addEventListener('message', (e) =>
    log(`heard ${(e.data as { event: string }).event}`),
  );
  addEventListener('storage', (e) => log(`storage ${String(e.key)} ${e.newValue ? 'set' : 'gone'}`));
  addEventListener('pagehide', () => log('pagehide'));
  const request = LockManager.prototype.request;
  LockManager.prototype.request = function (this: LockManager, ...a: unknown[]) {
    const name = String(a[0]);
    if (name === 'waymark-switch' || name.startsWith('lock:')) {
      log(`lock asked ${name}`);
      const run = a[a.length - 1] as (l: Lock | null) => unknown;
      a[a.length - 1] = (l: Lock | null) => {
        log(`lock granted ${name}`);
        return run(l);
      };
    }
    return (request as (...x: unknown[]) => Promise<unknown>).apply(this, a);
  } as typeof request;
  const open = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number) {
    log(`idb open ${name}`);
    const r = open.call(this, name, version);
    r.addEventListener('success', () => log(`idb opened ${name}`));
    return r;
  };
  const tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a) {
    const t = tx.apply(this, a);
    if (a[1] === 'readwrite') {
      log('idb write');
      t.addEventListener('complete', () => log('idb written'));
    }
    return t;
  };
  // What Settings shows of the two rows, each time it changes.
  let last = '';
  new MutationObserver(() => {
    const now = [...document.querySelectorAll('button.settings__press')]
      .filter((b) => /^(Switch to|Forget)/.test(b.textContent ?? ''))
      .map(
        (b) =>
          `${b.textContent}${(b as HTMLButtonElement).disabled ? '[disabled]' : ''}${b.getAttribute('aria-busy') ? '[busy]' : ''}`,
      )
      .join('|');
    if (now !== last) log(`rows ${(last = now) || 'none'}`);
  }).observe(document, { subtree: true, childList: true, attributes: true });
};

const say = (name: string, result: object, lines: string[]) =>
  console.log(`PROBE ${name} ${JSON.stringify(result)}\n  ${lines.join('\n  ')}`);

// ---- B: does the other tab read a sign-in that is already gone? ----

/**
 * The first tab: says what each read of the stored sign-in found once it has heard. With `lag`, it
 * goes on reading the old one for that many ms after hearing, as a tab whose storage is late.
 */
const reads = (lag: number) => {
  const KEY = 'sb-127-auth-token';
  const get = Storage.prototype.getItem;
  let old: string | null = null;
  let heard = 0;
  let last = '';
  new BroadcastChannel(KEY).addEventListener('message', (e) => {
    if ((e.data as { event: string }).event !== 'SIGNED_OUT') return;
    heard = performance.now();
    console.log(`PB at hearing the store says ${get.call(localStorage, KEY) ? 'present' : 'gone'}`);
  });
  Storage.prototype.getItem = function (this: Storage, k: string) {
    let v = get.call(this, k);
    if (k !== KEY) return v;
    if (!heard) old = v ?? old;
    else {
      if (lag && performance.now() - heard < lag) v = old;
      const now = v ? 'present' : 'gone';
      if (now !== last) console.log(`PB read ${(last = now)}`);
    }
    return v;
  };
};

const look = (page: Page) =>
  page.evaluate(() => ({
    path: location.pathname,
    stored: !!localStorage.getItem('sb-127-auth-token'),
    headings: [...document.querySelectorAll('h1, h2')].map((h) => h.textContent).slice(0, 4),
    signOut: [...document.querySelectorAll('button')].some((b) => b.textContent === 'Sign out'),
  }));

for (const lag of [0, 300]) {
  for (const from of ['/settings', '/']) {
    test(`B ${lag ? 'forced' : 'natural'} ${from}`, async ({ page, context }, info) => {
      test.skip(lag > 0 && info.repeatEachIndex >= 5, 'five forced runs are enough');
      test.setTimeout(150_000);
      const lines: string[] = [];
      const t = { from: Date.now() };
      const other = await context.newPage();
      watch(page, 'first', lines, t);
      await signedIn(page);
      await signedIn(other);
      await page.addInitScript(instrument);
      await page.addInitScript(reads, lag);
      await page.goto('/login');
      await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
      if (from === '/settings') await page.getByRole('link', { name: 'Settings' }).click();
      await other.goto('/login');
      await other.getByRole('link', { name: 'Settings' }).click();
      await expect(button(other, 'Sign out')).toBeVisible();
      let tried = false;
      await page.route(
        (url) => url.pathname === '/',
        (route) => {
          tried = true;
          return route.fallback();
        },
      );
      lines.length = 0;
      t.from = Date.now();
      await button(other, 'Sign out').click();
      await expect
        .poll(() => tried, { timeout: 12_000 })
        .toBe(true)
        .catch(() => {});
      const name = `B ${lag ? 'forced' : 'natural'} ${from}`;
      if (tried) {
        const lagged = lines.some((l) => l.includes('at hearing the store says present'));
        say(name, { stuck: false, lagged }, lag ? lines : []);
        return;
      }
      const at12 = await look(page);
      // Past the sign-in library's 30 s ticker: does it come to on its own?
      await page.waitForTimeout(40_000);
      const at52 = await look(page);
      const healed = tried;
      // What the player can still do there.
      const sent: string[] = [];
      page.on('request', (r) => {
        const u = new URL(r.url());
        if (u.port !== '54321' || r.method() === 'OPTIONS') return;
        const auth = r.headers()['authorization'] ?? '';
        sent.push(
          `${r.method()} ${u.pathname} as ${auth.includes('sb_publishable') ? 'nobody' : 'the player'}`,
        );
      });
      let played = 'not tried';
      if (!healed && from === '/') {
        await go(page, '/signal-tower?open=koch&run=short');
        try {
          await page.getByRole('button', { name: 'Begin' }).click({ timeout: 8000 });
          for (const c of 'KMKMKK')
            await page
              .locator('.lesson__key', { hasText: new RegExp(`^${c}$`) })
              .click({ timeout: 8000 });
          await page.waitForTimeout(8000);
          played = 'round played';
        } catch {
          played = 'round not possible';
        }
      }
      if (!healed && from === '/settings') {
        await button(page, 'Sign out')
          .click({ timeout: 5000 })
          .catch(() => {});
        await page.waitForTimeout(8000);
        played = 'pressed Sign out';
      }
      const after = await look(page).catch(() => null);
      const said = await page
        .locator('[role=status], [role=alert]')
        .allTextContents()
        .catch(() => []);
      say(name, { stuck: true, healed, at12, at52, played, sent, after, said }, lines);
    });
  }
}
