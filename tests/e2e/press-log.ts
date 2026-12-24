import type { Page, TestInfo } from '@playwright/test';

/**
 * Where a press went (#1335's test lost one on "Next" on GitHub only, run 51641220018): the page
 * notes every press, Next's place each frame, what moved and what changed, and `pressLog` prints
 * the last of it when the test has failed. Call before `goto`.
 */
export async function watchPresses(page: Page) {
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { pressLog: log });
    const name = (n: unknown) =>
      n instanceof Element
        ? `${n.tagName}.${n.getAttribute('class') ?? ''}"${(n.textContent ?? '').replace(/\s+/g, ' ').slice(0, 24)}"`
        : n instanceof Node
          ? `text"${(n.textContent ?? '').replace(/\s+/g, ' ').slice(0, 24)}"`
          : String(n);
    const box = (r?: DOMRectReadOnly) =>
      r ? [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10).join(',') : '-';
    const next = () =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Next');
    const add = (line: string) => {
      log.push(`${performance.now().toFixed(1)} ${line}`);
      if (log.length > 250) log.shift();
    };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
      const note = (where: string) => (e: MouseEvent) =>
        add(
          `${where} ${type} ${name(e.target)} at=${e.clientX},${e.clientY} detail=${e.detail} ` +
            `stamp=${e.timeStamp.toFixed(1)} prevented=${e.defaultPrevented} next=${box(next()?.getBoundingClientRect())}`,
        );
      // First to hear it, and after React: a press stopped on the way has no second line.
      window.addEventListener(type, note('window'), true);
      document.addEventListener(type, note('document'));
    }
    addEventListener('focusin', (e) => add(`focus ${name(e.target)}`), true);
    addEventListener('scroll', () => add(`scroll ${scrollY}`), true);
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const { value, sources } = e as unknown as {
          value: number;
          sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
        };
        const moved = sources.map(
          (s) => `${name(s.node)} ${box(s.previousRect)}>${box(s.currentRect)}`,
        );
        add(`shift ${value.toFixed(3)} from=${e.startTime.toFixed(1)} ${moved.join(' | ')}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
    let was = '';
    const frame = () => {
      const now = `next=${box(next()?.getBoundingClientRect())} scroll=${scrollY}`;
      if (now !== was) add(`frame ${(was = now)}`);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    new MutationObserver((records) => {
      for (const r of records) {
        const at = r.target instanceof Element ? r.target : r.target.parentElement;
        if (!at?.closest('section.lesson') && r.target !== document.body) continue;
        const what =
          r.type === 'childList'
            ? `+[${[...r.addedNodes].map(name).join(' ')}] -[${[...r.removedNodes].map(name).join(' ')}]`
            : (r.attributeName ?? 'text');
        add(`dom ${name(r.target).slice(0, 60)} ${what.slice(0, 200)}`);
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributeFilter: ['disabled', 'class', 'style'],
    });
  });
}

/** Prints and attaches the page's notes. */
export async function pressLog(page: Page, testInfo: TestInfo) {
  try {
    const body = await page.evaluate(() =>
      (window as unknown as { pressLog: string[] }).pressLog.join('\n'),
    );
    console.log(`PRESS LOG of "${testInfo.title}"\n${body}`);
    await testInfo.attach('press-log', { body, contentType: 'text/plain' });
  } catch (error) {
    console.log(`no press log: ${String(error)}`);
  }
}
