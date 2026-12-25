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
    log: (window as unknown as { probeLog: string[] }).probeLog.slice(-60),
  });
};

export async function watch(context: BrowserContext, info: TestInfo) {
  await context.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { probeLog: log });
    const now = () => Math.round(performance.now());
    const says = () => document.querySelector('.guide__body')?.textContent?.slice(0, 60) ?? '-';
    let said = '-';
    document.addEventListener(
      'scroll',
      (e) => {
        const el = e.target as Element;
        if (el.classList?.contains('city__view'))
          log.push(`${now()} scrollLeft=${el.scrollLeft} client=${el.clientWidth}x${el.clientHeight}`);
      },
      true,
    );
    new MutationObserver((all) => {
      for (const m of all) {
        const el = m.target as Element;
        if (m.attributeName === 'data-cut' && /caravanserai/.test(el.getAttribute('class') ?? ''))
          log.push(`${now()} caravanserai cut=${el.hasAttribute('data-cut')}`);
      }
      if (says() !== said) log.push(`${now()} ${location.pathname} Nour: ${(said = says())}`);
    }).observe(document, { subtree: true, childList: true, attributeFilter: ['data-cut'] });
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      const view = document.querySelector('.city__view');
      const state = () =>
        `left=${view?.scrollLeft} view=${view?.clientHeight} drawn=${document.querySelector<HTMLElement>('.city__sizer')?.style.height}`;
      const before = state();
      real.call(this, arg);
      if (view) log.push(`${now()} scrollIntoView ${/--(\w+)/.exec(this.className)?.[1]}: ${before} -> ${state()}`);
    };
    for (const type of ['click', 'popstate'])
      addEventListener(type, () => log.push(`${now()} ${type} ${location.pathname}`), true);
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
    // The passing runs' logs too, to set beside a failing one.
    for (const page of context.pages()) {
      if (!info.title.startsWith('a tap on each sign opens, drawn') || info.status !== info.expectedStatus) break;
      if (info.repeatEachIndex > 1) break;
      const sq = await within(3000, page.evaluate(square).catch(() => ''));
      if (sq?.value) console.log(`${at()} PASSED SQUARE ${sq.value}`);
    }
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
