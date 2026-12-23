// THROWAWAY BRANCH, never merged: the journey of challenges.spec.ts:92 on the phone, many times,
// to see where it stands when the Arena stays at "Opening the gates…".
/* eslint-disable @typescript-eslint/no-restricted-imports -- its own browsers, throwaway */
import {
  chromium,
  devices,
  expect,
  test as base,
  type Browser,
  type Request,
} from '@playwright/test';
import { signedIn } from './fake-supabase.ts';

const PORT = Number(process.env.E2E_PORT ?? 4173);
const SWITCH = '--disable-best-effort-tasks';
// Side by side: every shard gets all three, in turn.
const VARIANTS = [
  { name: 'before-1135 switch-on', port: PORT + 1, args: [SWITCH] },
  { name: 'dev switch-on', port: PORT, args: [SWITCH] },
  { name: 'dev switch-off', port: PORT, args: [] as string[] },
];
const GOES = Number(process.env.GOES ?? 350);

// One browser per variant for the worker's whole life, as in the run that failed.
const test = base.extend<object, { browsers: Map<string, Browser> }>({
  browsers: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the fixtures from this.
    async ({}, use) => {
      const browsers = new Map<string, Browser>();
      await use(browsers);
      await Promise.all([...browsers.values()].map((b) => b.close()));
    },
    { scope: 'worker' },
  ],
});

/** A page that doesn't answer must not take the report with it. */
const within = <T>(p: Promise<T>, ms = 5000): Promise<T | string> =>
  Promise.race([
    p.catch((e: unknown) => `failed: ${String(e)}`),
    new Promise<string>((done) => setTimeout(() => done(`no answer in ${ms} ms`), ms)),
  ]);

for (let go = 1; go <= GOES; go++) {
  for (const variant of VARIANTS) {
    test(`${variant.name} #${go}`, async ({ browsers }, info) => {
      test.setTimeout(60_000);
      let browser = browsers.get(variant.name);
      if (!browser) {
        browser = await chromium.launch({ args: variant.args });
        browsers.set(variant.name, browser);
      }
      const context = await browser.newContext({
        ...devices['Pixel 7'],
        baseURL: `http://localhost:${variant.port}`,
      });
      const page = await context.newPage();
      try {
        // As on CI (fixtures.ts).
        const cdp = await context.newCDPSession(page);
        await cdp.send('Debugger.enable').catch((e: unknown) => console.log(String(e)));

        const t0 = Date.now();
        const now = () => Date.now() - t0;
        const requests = new Map<Request, { at: number; end?: string }>();
        const said: string[] = [];
        page.on('request', (r) => requests.set(r, { at: now() }));
        page.on('response', (r) => {
          const seen = requests.get(r.request());
          if (seen) seen.end = `${r.status()} answered at ${now()}`;
        });
        page.on('requestfinished', (r) => {
          const seen = requests.get(r);
          if (seen) seen.end += `, finished at ${now()}`;
        });
        page.on('requestfailed', (r) => {
          const seen = requests.get(r);
          if (seen) seen.end = `FAILED ${r.failure()?.errorText} at ${now()}`;
        });
        page.on('console', (m) => said.push(`${now()} ${m.type()}: ${m.text().slice(0, 300)}`));
        page.on('pageerror', (e) => said.push(`${now()} uncaught: ${e.message}`));

        await signedIn(page);
        await page.goto('/');
        const sign = page.getByRole('link', { name: 'The Arena' });
        await sign.scrollIntoViewIfNeeded();
        const clicked = now();
        await sign.click({ force: true });
        await expect(page).toHaveURL(/\/arena$/);
        await expect(page.getByRole('heading', { name: 'The Arena', level: 1 })).toBeVisible();
        const text = page.getByText(/The Arena is for friends\./);
        try {
          await expect(text).toBeVisible();
        } catch {
          const failedAt = now();
          const look = () =>
            within(
              page.evaluate(async () => ({
                waiting: [...document.querySelectorAll('main p')].map(
                  (p) => `${p.className}: ${p.textContent?.slice(0, 80)}`,
                ),
                visibility: document.visibilityState,
                locks: await navigator.locks.query(),
                resources: performance
                  .getEntriesByType('resource')
                  .map((e) => e as PerformanceResourceTiming)
                  .filter((e) => /assets\/|\/rest\/|\/auth\//.test(e.name))
                  .map(
                    (e) =>
                      `${e.name.split('/').pop()} start ${Math.round(e.startTime)} end ${Math.round(e.responseEnd)}`,
                  ),
                links: [...document.querySelectorAll('link[href*="assets/"]')].map((l) => {
                  const link = l as HTMLLinkElement;
                  return `${link.rel} ${link.href.split('/').pop()}${
                    link.rel === 'stylesheet' ? ` loaded=${link.sheet !== null}` : ''
                  }`;
                }),
              })),
            );
          const at5 = await look();
          const openAt5 = [...requests]
            .filter(([, v]) => !v.end?.includes('finished'))
            .map(([r, v]) => `${v.at} ${r.url()} ${v.end ?? 'NOT ANSWERED'}`);
          const came = await text
            .waitFor({ timeout: 20_000 })
            .then(() => `came ${now() - failedAt} ms after the 5 s`)
            .catch(() => 'NEVER by 25 s');
          const all = [...requests].map(
            ([r, v]) => `${v.at} ${r.url()} ${v.end ?? 'NOT ANSWERED'}`,
          );
          const asked = (part: string) =>
            all.filter((l) => l.includes(part)).join(' ; ') || 'NEVER ASKED';
          console.log(
            [
              `STOOD ${variant.name} #${go} worker ${info.workerIndex}: ${came}`,
              `clicked at ${clicked}, 5 s wait ended at ${failedAt}`,
              `placeViews: ${asked('placeViews')}`,
              `my_challenges: ${asked('rpc/my_challenges')}`,
              `friends: ${asked('rpc/fellowship')}`,
              `at 5 s: ${JSON.stringify(at5, null, 1)}`,
              `open at 5 s:\n${openAt5.join('\n') || 'none'}`,
              `console:\n${said.join('\n') || 'none'}`,
              `requests since the click:\n${all.filter((l) => parseInt(l) >= clicked).join('\n') || 'none'}`,
              `at the end: ${JSON.stringify(await look())}`,
            ].join('\n'),
          );
          throw new Error(`STOOD ${variant.name}: ${came}`);
        }
      } finally {
        await within(context.close());
      }
    });
  }
}
