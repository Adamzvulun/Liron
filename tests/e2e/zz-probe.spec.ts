import { test, type Page } from '@playwright/test';
import { emailLinkFragment, signedIn, fakeSupabase, fakeSession, FAKE_SUPABASE_URL } from './fake-supabase.ts';

const say = (...a: unknown[]) => console.log('PROBE', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const heading = async (page: Page) => (await page.locator('h1, h2').allInnerTexts()).join(' / ').slice(0, 120);

for (const type of ['invite', 'recovery'] as const)
  for (const delay of [0, 30, 150, 600]) {
    test(`email link ${type} answered after ${delay}`, async ({ page }) => {
      await fakeSupabase(page, []);
      await page.route(`${FAKE_SUPABASE_URL}/auth/v1/user`, async (r) => {
        if (r.request().method() === 'GET') await new Promise((d) => setTimeout(d, delay));
        await r.fallback();
      });
      await page.addInitScript(() => {
        const t = () => Math.round(performance.now());
        addEventListener('hashchange', () => console.log('T hashchange', t(), location.hash.length));
        const seen = new MutationObserver(() => {
          if (!document.getElementById('root')?.firstChild) return;
          console.log('T first render', t(), location.hash.length);
          seen.disconnect();
        });
        seen.observe(document, { subtree: true, childList: true });
      });
      page.on('console', (m) => m.text().startsWith('T ') && say(type, delay, m.text()));
      await page.goto(`/${emailLinkFragment(type)}`);
      await page.waitForTimeout(3000);
      say(type, delay, 'headings', await heading(page));
    });
  }
void fakeSession;

for (const way of ['abort', '404', '500'] as const) {
  test(`a module that failed (${way}) asked again`, async ({ page }) => {
    let asked = 0;
    await page.route('**/probe-mod.js*', (r) => {
      asked++;
      if (asked > 1) return r.fulfill({ contentType: 'text/javascript', body: 'export const ok = 1;' });
      return way === 'abort' ? r.abort() : r.fulfill({ status: Number(way), body: 'no' });
    });
    await page.goto('/welcome/');
    for (const n of [1, 2, 3]) {
      const got = await page.evaluate(async () => {
        const at = '/probe-mod.js';
        try {
          await import(at);
          return 'ok';
        } catch (e) {
          return String(e);
        }
      });
      say(way, 'try', n, got, 'requests', asked);
    }
  });
}

test('guidebook page turn timing', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 3, runs: 2 });
  await page.goto('/guidebook');
  say('anchor', await page.evaluate(() => CSS.supports('overflow-anchor', 'auto')));
  const measure = (tag: string) =>
    page.evaluate((tag) => {
      const h = document.getElementById('guidebook-page-title');
      return `${tag} scrollY=${scrollY} title=${h && Math.round(h.getBoundingClientRect().top)} focus=${document.activeElement?.id} doc=${document.documentElement.scrollHeight}`;
    }, tag);
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name: 'Your House', exact: true }).tap();
  for (const ms of [50, 300, 1500]) {
    await page.waitForTimeout(ms);
    say(await measure(`opened+${ms}`));
  }
  for (const turn of [1, 2, 3]) {
    const next = page.locator('.guidebook button, .guidebook a').filter({ hasText: '→' }).last();
    await next.scrollIntoViewIfNeeded();
    say(await measure(`before turn ${turn}`));
    await next.tap();
    for (const ms of [50, 300, 1500]) {
      await page.waitForTimeout(ms);
      say(await measure(`turn ${turn}+${ms}`));
    }
  }
  console.log(`SHOT turn ${(await page.screenshot({ type: 'jpeg', quality: 35, scale: 'css' })).toString('base64')}`);
});

test('focus scrolls a heading above the view', async ({ page }) => {
  await page.goto('/welcome/');
  say(await page.evaluate(() => {
    document.body.innerHTML = '<h2 tabindex="-1" id="h">Title</h2><div style="height:3000px"></div><button id="b">next</button>';
    scrollTo(0, 2000);
    const before = scrollY;
    document.getElementById('h')!.focus();
    return `plain focus: scrollY ${before} -> ${scrollY}`;
  }));
});
