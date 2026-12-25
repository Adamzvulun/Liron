import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { KEEPER_ID, signedIn } from './fake-supabase.ts';
import { ADAM, besideKeeperInHall, held } from './two-accounts.ts';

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

// ---- A: two taps in Settings ----

/**
 * `instance`: the stub as the spec writes it. `kept`: the same, holding on to `navigator.locks`.
 * `proto`: on the prototype.
 */
for (const stub of ['instance', 'kept', 'proto'] as const) {
  test(`A stub-${stub}`, async ({ page }) => {
    const lines: string[] = [];
    const t = { from: Date.now() };
    watch(page, 'tab', lines, t);
    await page.clock.install();
    await besideKeeperInHall(page);
    await page.addInitScript(instrument);
    await page.addInitScript((stub) => {
      const locks = navigator.locks;
      const real = LockManager.prototype.query;
      const fake = () =>
        new Promise<LockManagerSnapshot>((done) => {
          console.log('PB stub asked');
          Object.assign(window, { answer: () => void real.call(navigator.locks).then(done) });
        });
      if (stub === 'proto') LockManager.prototype.query = fake;
      else navigator.locks.query = fake;
      Object.assign(window, { fake });
      if (stub === 'kept') Object.assign(window, { keptLocks: locks });
    }, stub);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
    await page.clock.pauseAt(Date.now() + 60_000);
    const ours = () =>
      page.evaluate(() => navigator.locks.query === (window as unknown as { fake: unknown }).fake);
    const stubbed = await ours();
    await button(page, 'Switch to Keeper').click();
    lines.push(`${Date.now() - t.from} test tapped Switch`);
    const forgot = await button(page, 'Forget Keeper')
      .click({ timeout: 3000 })
      .then(
        () => true,
        () => false,
      );
    lines.push(`${Date.now() - t.from} test Forget click ${forgot ? 'done' : 'not possible'}`);
    const before = await held(page).catch(() => null);
    const answered = await page.evaluate(() => {
      const w = window as unknown as { answer?: () => void };
      w.answer?.();
      return !!w.answer;
    });
    await page.waitForTimeout(3000);
    const after = await held(page).catch(() => null);
    say(`A stub-${stub}`, { stubbed, forgot, answered, before, after }, lines);
  });
}

/** As a person: no fake clock, no stub. The second tap goes to where Forget was, `gap` ms later. */
for (const slow of [0, 600]) {
  test(`A person slow-${slow}`, async ({ page }, info) => {
    const gap = [0, 60, 150, 400][info.repeatEachIndex % 4];
    const lines: string[] = [];
    const t = { from: Date.now() };
    watch(page, 'tab', lines, t);
    await besideKeeperInHall(page);
    await page.addInitScript(instrument);
    // A slow answer about other tabs, so the second tap lands while the app still looks.
    if (slow)
      await page.addInitScript((slow) => {
        const real = LockManager.prototype.query;
        LockManager.prototype.query = async function (this: LockManager) {
          await new Promise((done) => setTimeout(done, slow));
          return real.call(this);
        };
      }, slow);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeFocused();
    const forget = button(page, 'Forget Keeper');
    await forget.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const at = (await forget.boundingBox())!;
    const to = (await button(page, 'Switch to Keeper').boundingBox())!;
    await page.touchscreen.tap(to.x + to.width / 2, to.y + to.height / 2);
    lines.push(`${Date.now() - t.from} test tapped Switch`);
    if (gap) await page.waitForTimeout(gap);
    const under = await page
      .evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest('.settings__row')?.textContent?.slice(0, 40),
        [at.x + at.width / 2, at.y + at.height / 2],
      )
      .catch(() => 'left');
    await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
    lines.push(`${Date.now() - t.from} test tapped Forget's spot, under: ${String(under)}`);
    await page.waitForTimeout(3000);
    const after = await held(page).catch(() => null);
    const kept = JSON.stringify(after) === JSON.stringify([KEEPER_ID, ADAM]);
    say(`A person slow-${slow}`, { gap, under, kept, after }, lines);
  });
}

// ---- B: signed out in one tab, the other can't leave ----

for (const clock of [true, false]) {
  for (const from of ['/settings', '/']) {
    test(`B ${clock ? 'clock' : 'noclock'} ${from}`, async ({ page, context }) => {
      test.setTimeout(90_000);
      const lines: string[] = [];
      const t = { from: Date.now() };
      if (clock) await page.clock.install();
      const other = await context.newPage();
      watch(page, 'first', lines, t);
      watch(other, 'second', lines, t);
      await signedIn(page);
      await signedIn(other);
      await page.addInitScript(instrument);
      await other.addInitScript(instrument);
      await page.goto('/login');
      await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
      if (from === '/settings') await page.getByRole('link', { name: 'Settings' }).click();
      await other.goto('/login');
      await other.getByRole('link', { name: 'Settings' }).click();
      await expect(button(other, 'Sign out')).toBeVisible();
      let tried: number | null = null;
      await page.route(
        (url) => url.pathname === '/',
        (route) => {
          tried = Date.now() - t.from;
          return route.abort('aborted');
        },
      );
      const seen = await page.evaluate(() => document.visibilityState);
      lines.length = 0;
      t.from = Date.now();
      await button(other, 'Sign out').click();
      lines.push(`${Date.now() - t.from} test tapped Sign out`);
      await expect
        .poll(() => tried, { timeout: 30_000 })
        .not.toBeNull()
        .catch(() => {});
      if (clock) await page.clock.fastForward(10_000);
      const form = await expect(page.getByRole('heading', { name: 'Sign in' }))
        .toBeVisible({ timeout: clock ? 5000 : 20_000 })
        .then(
          () => Date.now() - t.from,
          () => null,
        );
      say(`B ${clock ? 'clock' : 'noclock'} ${from}`, { seen, tried, form }, lines);
    });
  }
}
