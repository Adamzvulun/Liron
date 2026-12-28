// Throwaway (#1780, never merged): what the opening drawing does, over time, on WebKit beside
// Chromium. It asserts nothing; it prints a table and leaves pictures and notes in probe-out/.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectCrash, test } from './fixtures.ts';
import { emailLinkFragment, fakeSupabase, signedIn } from './fake-supabase.ts';
import { APP_SCRIPT, APP_STYLES, hold, seen, skipTo, watch } from './opening.ts';

test.use({ paintOpening: true });

const OUT = 'probe-out';
mkdirSync(OUT, { recursive: true });

/** In the page: a line to the console at every change of what a player could see. */
function sampler({ every }: { every: number }) {
  const sample = () => {
    const root = document.getElementById('root');
    const o = document.querySelector('.opening');
    const s = o && getComputedStyle(o);
    const stage = o?.querySelector('.stage');
    const mid = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const vis = (e: Element | null | undefined) => (e ? getComputedStyle(e).visibility : '-');
    const h1 = root?.querySelector('h1, h2');
    return {
      url: location.pathname + location.hash.slice(0, 14),
      html: Object.keys(document.documentElement.dataset).join(',') || '-',
      drawing:
        o && s
          ? `${s.visibility}/${s.display === 'none' ? 'NONE/' : ''}op${s.opacity} ${s.animationName}:${s.animationPlayState} [${[...o.attributes].map((a) => a.name).filter((n) => n !== 'class')}] stage${Math.round(stage?.getBoundingClientRect().width ?? -1)}`
          : 'gone',
      middle: mid ? (mid.closest('.opening') ? 'drawing' : mid.tagName) : 'nothing',
      root: `${vis(root)} child:${vis(root?.firstElementChild)} h:${vis(h1)} "${(root?.textContent ?? '').slice(0, 45)}"`,
      flags:
        [
          root?.querySelector('[class*="__loading"], .place-wait__line') && 'loading',
          root?.querySelector('[role="alert"]') && 'alert',
          root?.querySelector('.city') && 'city',
          root?.querySelector('.city .place-picture--in') && 'picIn',
          getComputedStyle(document.body).marginTop !== '0px' && 'BARE',
          root?.querySelector('dialog[open]') && 'dialog',
        ]
          .filter(Boolean)
          .join(',') || '-',
      anims: o
        ? document
            .getAnimations()
            .filter((a) => (a.effect as KeyframeEffect).target === o)
            .map(
              (a) =>
                `${(a as CSSAnimation).animationName}:${a.playState}@${Math.round(Number(a.currentTime))}`,
            )
            .join(' ')
        : '',
    };
  };
  const say = (what: object) =>
    console.log(`PROBE ${JSON.stringify({ t: Math.round(performance.now()), ...what })}`);
  Object.assign(window, { probeSample: sample });
  let last = '';
  const look = () => {
    if (!document.body) return;
    const now = sample();
    // The animation's clock runs on; it is no change.
    const key = JSON.stringify({ ...now, anims: now.anims.replace(/@-?\d+/g, '') });
    if (key !== last) say(now);
    last = key;
  };
  if (every) setInterval(look, every);
  let frames = 0;
  const count = () => {
    frames++;
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
  Object.assign(window, { probeFrames: () => frames });
  for (const type of ['animationstart', 'animationend', 'animationcancel'])
    addEventListener(type, (e) => {
      const a = e as AnimationEvent;
      const target = a.target as Element;
      if (!a.animationName.startsWith('opening-')) return;
      if (!target.matches('.opening, #root, #root *:not(.stage *)')) return;
      say({
        event: `${type} ${a.animationName} ${target.id || target.getAttribute('class')} elapsed ${a.elapsedTime}`,
      });
    });
  addEventListener('DOMContentLoaded', () => say({ event: 'DOMContentLoaded' }));
  addEventListener('load', () => say({ event: 'load' }));
}

/** The end of a visit, and whether a change under #root wakes a drawing that stayed. */
const ending = (page: Page) =>
  page.evaluate(async () => {
    const w = window as unknown as { probeSample: () => object; probeFrames: () => number };
    const o = document.querySelector('.opening');
    const matching: string[] = [];
    if (o)
      for (const sheet of document.styleSheets)
        if (sheet.href?.includes('/opening'))
          for (const rule of sheet.cssRules) {
            const sel = (rule as CSSStyleRule).selectorText;
            if (!sel?.includes('#root')) continue;
            try {
              const root = document.getElementById('root') as Element;
              matching.push(
                `${sel.slice(-60)} => drawing ${o.matches(sel)} root ${root.matches(sel)}`,
              );
            } catch (error) {
              matching.push(String(error));
            }
          }
    const end: Record<string, unknown> = {
      sample: w.probeSample(),
      frames: w.probeFrames(),
      has: CSS.supports('selector(:has(*))'),
      paint: performance
        .getEntriesByType('paint')
        .map((e) => `${e.name} ${Math.round(e.startTime)}`),
      sheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map(
        (l) =>
          `${l.parentElement?.tagName} ${l.getAttribute('href')} ${!!(l as HTMLLinkElement).sheet}`,
      ),
      matching,
    };
    if (o?.isConnected) {
      document.getElementById('root')?.setAttribute('data-probe', '');
      await new Promise((done) => setTimeout(done, 800));
      end['after an attribute on #root'] = w.probeSample();
      document.getElementById('root')?.append(document.createElement('i'));
      await new Promise((done) => setTimeout(done, 800));
      end['after a child in #root'] = w.probeSample();
    }
    return end;
  });

interface Visit {
  name: string;
  /** No sampling and no pictures until the end: looking itself has the styles worked out. */
  quiet?: boolean;
  ms?: number;
  harness?: boolean;
}

/** One load of `go`, watched for some seconds; the notes and pictures are kept and printed. */
async function visit(page: Page, go: () => Promise<unknown>, v: Visit) {
  expectCrash(); // about:blank between visits has no storage; errors are noted instead
  const notes: Record<string, unknown>[] = [];
  const started = Date.now();
  const hear = (m: { text: () => string }) => {
    if (m.text().startsWith('PROBE '))
      notes.push(JSON.parse(m.text().slice(6)) as Record<string, unknown>);
  };
  const broke = (e: Error) =>
    notes.push({ t: Date.now() - started, event: `pageerror ${e.message}` });
  page.on('console', hear);
  page.on('pageerror', broke);
  const trouble: string[] = [];
  const going = go().catch((error: unknown) => trouble.push(String(error).slice(0, 300)));
  const ms = v.ms ?? 8_000;
  for (const at of v.quiet ? [ms] : [300, 1_000, 2_000, 4_000, ms]) {
    await new Promise((done) => setTimeout(done, Math.max(0, started + at - Date.now())));
    await page
      .screenshot({ path: `${OUT}/${v.name}-${at}.jpg`, type: 'jpeg', quality: 40, timeout: 3_000 })
      .catch((error: unknown) => trouble.push(`picture ${at}: ${String(error).slice(0, 100)}`));
  }
  await going;
  const end = await ending(page).catch((error: unknown) => ({ failed: String(error) }));
  const watched = v.harness
    ? await seen(page).catch((error: unknown) => ({ failed: String(error) }))
    : undefined;
  page.off('console', hear);
  page.off('pageerror', broke);
  writeFileSync(`${OUT}/${v.name}.json`, JSON.stringify({ notes, end, watched, trouble }, null, 1));
  const rows = notes
    .slice(0, 45)
    .map((n) =>
      n.event
        ? `${String(n.t).padStart(6)}  * ${String(n.event)}`
        : `${String(n.t).padStart(6)}  ${String(n.url)} <${String(n.html)}> ${String(n.drawing)} | mid ${String(n.middle)} | root ${String(n.root)} | ${String(n.flags)} | ${String(n.anims)}`,
    );
  console.log(
    [
      `=== ${v.name} (${notes.length} notes)`,
      ...rows,
      `  end ${JSON.stringify(end)}`,
      ...(watched ? [`  watch() ${JSON.stringify(watched)}`] : []),
      ...(trouble.length ? [`  trouble ${trouble.join('; ')}`] : []),
    ].join('\n'),
  );
}

const member = (page: Page) => signedIn(page);
const stranger = async (page: Page) => {
  await fakeSupabase(page);
  await page.route('**/api/join', (route) => route.fulfill({ json: { open: true } }));
};
const PATHS = {
  square: ['/', member],
  lesson: ['/signal-tower?open=koch', member],
  settings: ['/settings', member],
  reset: [`/${emailLinkFragment('recovery')}`, stranger],
  invite: [`/join#${'ab'.repeat(32)}`, stranger],
  login: ['/login', stranger],
} as const;

const slow = (page: Page, url: string | RegExp, ms: number) =>
  page.route(url, async (route) => {
    await new Promise((done) => setTimeout(done, ms));
    await route.fallback();
  });

const open = (page: Page, path: string) => () => page.goto(path, { waitUntil: 'commit' });

for (const [name, [path, who]] of Object.entries(PATHS))
  for (const mode of ['plain', 'slow', 'behind', 'quiet'] as const) {
    if (mode === 'quiet' && !['square', 'lesson', 'reset'].includes(name)) continue;
    test(`${name} ${mode}`, async ({ page, context }) => {
      await who(page);
      const quiet = mode === 'quiet';
      const harness = mode === 'plain' || mode === 'behind';
      await context.addInitScript(sampler, { every: quiet ? 0 : 60 });
      if (harness) await watch(page);
      if (mode === 'slow') await slow(page, /\/assets\/(?!first-)[^/]+\.(js|css|avif)$/, 1_500);
      for (const time of ['first', 'return']) {
        const app = mode === 'behind' ? await hold(page, APP_SCRIPT) : undefined;
        await visit(
          page,
          async () => {
            await open(page, path)();
            if (!app) return;
            await app.asked();
            await new Promise((done) => setTimeout(done, 700));
            await app.arrive();
          },
          { name: `${name}-${mode}-${time}`, quiet, harness },
        );
        if (who === stranger)
          await page.evaluate(() => {
            for (const key of Object.keys(localStorage))
              if (key.startsWith('sb-')) localStorage.removeItem(key);
          });
        await page.unroute(APP_SCRIPT);
        await page.goto('about:blank');
      }
    });
  }

// Each thing a failed test held back, held for 4 s.
const HELD: [name: string, path: keyof typeof PATHS, url: string, clock?: boolean][] = [
  ['reset-code-held', 'reset', '**/assets/AuthScreens-*.js'],
  ['reset-code-held-clock', 'reset', '**/assets/AuthScreens-*.js', true],
  ['reset-answer-held', 'reset', '**/auth/v1/user*'],
  ['lesson-code-held-clock', 'lesson', '**/assets/TowerHall-*.js', true],
  ['picture-held', 'square', '**/assets/square-*.avif'],
  ['styles-held', 'square', APP_STYLES],
  ['styles-held-login', 'login', APP_STYLES],
];
for (const [name, to, url, clock] of HELD)
  test(name, async ({ page, context }) => {
    const [path, who] = PATHS[to];
    await who(page);
    await context.addInitScript(sampler, { every: 60 });
    await watch(page);
    if (clock) await page.clock.install();
    const held = await hold(page, url);
    await visit(
      page,
      async () => {
        await open(page, path)();
        await new Promise((done) => setTimeout(done, 4_000));
        await held.arrive();
      },
      { name, harness: true },
    );
  });

test('styles-fail-once', async ({ page, context }) => {
  await member(page);
  await context.addInitScript(sampler, { every: 60 });
  let asked = 0;
  await page.route(/\/assets\/main-[\w-]+\.css$/, (route) => {
    asked++;
    console.log(`styles-fail-once: request ${asked}`);
    return asked === 1 ? route.abort() : route.fallback();
  });
  await visit(page, open(page, '/settings'), { name: 'styles-fail-once' });
  console.log(`styles-fail-once: ${asked} requests in all`);
});

for (const [name, path, url, who] of [
  ['place-code-404', '/market', '**/assets/placeViews-*.js', member],
  ['sign-in-code-404', '/login', '**/assets/AuthScreens-*.js', stranger],
] as const)
  test(name, async ({ page, context }) => {
    expectCrash();
    await who(page);
    await context.addInitScript(sampler, { every: 60 });
    await watch(page);
    await page.route(url, (route) => route.fulfill({ status: 404, body: 'Not found' }));
    await visit(page, open(page, path), { name, harness: true });
  });

test('try-again', async ({ page, context }) => {
  await stranger(page);
  await context.addInitScript(sampler, { every: 60 });
  await watch(page);
  const app = await hold(page, APP_SCRIPT);
  await visit(
    page,
    async () => {
      await open(page, PATHS.invite[0])();
      await app.asked();
      await new Promise((done) => setTimeout(done, 1_000));
      await skipTo(page, 10_500);
      await new Promise((done) => setTimeout(done, 500));
      app.open();
      await page.getByRole('button', { name: 'Try again' }).click({ timeout: 3_000 });
    },
    { name: 'try-again', harness: true },
  );
});

// The fade tests' own listener: stops the fade halfway, then lets it go on.
test('fade-paused', async ({ page, context }) => {
  await member(page);
  await context.addInitScript(sampler, { every: 60 });
  await page.addInitScript(() => {
    addEventListener('animationstart', (e) => {
      if (e.animationName !== 'opening-fade') return;
      const found = document
        .getAnimations()
        .filter((a) => (a as CSSAnimation).animationName === 'opening-fade');
      console.log(
        `PROBE ${JSON.stringify({ t: Math.round(performance.now()), event: `fade listener found ${found.length}` })}`,
      );
      for (const a of found) {
        a.pause();
        a.currentTime = 1650;
        setTimeout(() => a.play(), 1_000);
      }
    });
  });
  await hold(page, '**/assets/square-*.avif');
  await visit(page, open(page, '/'), { name: 'fade-paused' });
});

// The "no :has()" test's own fake: does the reload take the changed styles?
test('no-has-fake', async ({ page, context }) => {
  await member(page);
  await context.addInitScript(sampler, { every: 60 });
  const app = await hold(page, APP_SCRIPT);
  await visit(page, open(page, '/'), { name: 'no-has-before', ms: 2_000 });
  let routed = 0;
  await page.route('**/*.css', async (route) => {
    routed++;
    const response = await route.fetch();
    const css = (await response.text()).replaceAll(':has(', ':lacks-has(');
    await route.fulfill({ response, body: css });
  });
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
    CSS.supports = (...args: string[]) => !args.join().includes(':has(') && supports(...args);
  });
  await visit(page, () => page.reload({ waitUntil: 'commit' }), {
    name: 'no-has-after',
    ms: 2_000,
  });
  const rules = await page.evaluate(() =>
    [...document.styleSheets]
      .filter((s) => s.href?.includes('/opening'))
      .map((s) => {
        const text = [...s.cssRules].map((r) => r.cssText).join('');
        return `${s.href} lacks-has ${text.includes('lacks-has')} has ${text.includes(':has(')} @supports ${/@supports not[^{]*/.exec(text)?.[0]}`;
      }),
  );
  console.log(`no-has-fake: ${routed} stylesheets routed; ${rules.join('; ')}`);
  app.open();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});
