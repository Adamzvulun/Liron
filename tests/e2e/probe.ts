// PROBE (#981, throwaway): what each page is doing while a test on WebKit waits.
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import { within } from './hang.ts';

/** How long one animation frame takes to come, and what else may hold an action up. */
const ask = () =>
  new Promise<string>((done) => {
    const t = performance.now();
    const say = (frame: string) =>
      done(
        `frame=${frame} vis=${document.visibilityState} path=${location.pathname}${location.hash} ` +
          `anims=${document.getAnimations().filter((a) => a.playState === 'running').length}`,
      );
    requestAnimationFrame(() => say(`${Math.round(performance.now() - t)}ms`));
    setTimeout(() => say('NONE in 3s'), 3000);
  });

/** The square’s view and signs, and every scroll that moved something. */
const square = () => {
  const view = document.querySelector('.city__view');
  if (!view) return '';
  const r = (e: Element) => {
    const b = e.getBoundingClientRect();
    return `${b.left.toFixed(1)}..${b.right.toFixed(1)} y${b.top.toFixed(1)}`;
  };
  return JSON.stringify({
    scrollLeft: view.scrollLeft,
    client: view.clientWidth,
    scroll: view.scrollWidth,
    inner: innerWidth,
    view: r(view),
    reduce: matchMedia('(prefers-reduced-motion: reduce)').matches,
    signs: [...view.querySelectorAll('.city__plaque')].map(
      (s) =>
        `${/--(\w+)/.exec(s.className)?.[1]} ${r(s)}${s.hasAttribute('data-cut') ? ' CUT' : ''}`,
    ),
    log: (window as unknown as { probeLog: string[] }).probeLog.slice(-25),
  });
};

export async function watch(context: BrowserContext, info: TestInfo) {
  await context.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { probeLog: log });
    document.addEventListener(
      'scroll',
      (e) => {
        const el = e.target as Element;
        if (el.classList?.contains('city__view'))
          log.push(`${Math.round(performance.now())} scrollLeft=${el.scrollLeft}`);
      },
      true,
    );
  });
  const t0 = Date.now();
  const tag = `[${info.title.slice(0, 28)} #${info.repeatEachIndex}]`;
  const at = () => `${tag} t=${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const state = async (page: Page, i: number) => {
    if (page.url() === 'about:blank') return;
    const s = Date.now();
    const got = await within(
      6000,
      page.evaluate(ask).catch((e: unknown) => `gone: ${String(e).slice(0, 80)}`),
    );
    console.log(`${at()} page${i} eval=${Date.now() - s}ms ${got?.value ?? 'NO ANSWER in 6s'}`);
  };
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    await Promise.all(context.pages().map(state));
    busy = false;
  }, 4000);
  return async () => {
    clearInterval(timer);
    if (info.status === info.expectedStatus) return;
    console.log(`${at()} FAILED, pages=${context.pages().length}`);
    for (const [i, page] of context.pages().entries()) {
      await state(page, i);
      const sq = await within(3000, page.evaluate(square).catch(() => ''));
      if (sq?.value) console.log(`${at()} SQUARE ${sq.value}`);
      const s = Date.now();
      const shot = await within(8000, page.screenshot({ timeout: 8000 }).catch(() => null));
      console.log(`${at()} page${i} screenshot ${shot?.value ? 'ok' : 'FAILED'} ${Date.now() - s}ms`);
    }
  };
}
