import AxeBuilder from '@axe-core/playwright';
import type { Page, TestInfo } from '@playwright/test';
import { expect } from './fixtures.ts';

// What the full check's sweep (#979) measures on a screen, and at which sizes. Kept out of
// sweep.spec.ts: the sweep sets its own sizes and runs in the desktop project only, so it has
// no phone half for tests/phone-specs.test.ts to guard.

/** A finger: (hover: none) and (pointer: coarse) hold, as on a phone. */
const PHONE = { hasTouch: true, isMobile: true };
const MOUSE = { hasTouch: false, isMobile: false };
export const SMALLEST = { name: '320', width: 320, height: 640, use: PHONE };
export const SIZES = [
  SMALLEST,
  { name: '390', width: 390, height: 844, use: PHONE },
  { name: '412', width: 412, height: 915, use: PHONE },
  { name: '768', width: 768, height: 1024, use: MOUSE },
  { name: '1280', width: 1280, height: 800, use: MOUSE },
  { name: 'side', width: 839, height: 412, use: PHONE },
  // 200% zoom on a 1280 × 800 window.
  { name: 'zoom', width: 640, height: 400, use: MOUSE },
];
export type Size = (typeof SIZES)[number];

/** The page the proofs put their faults on. */
export const proofPage = (body: string) =>
  `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>proof</title><style>body{margin:0;font:16px sans-serif}
  button{border:1px solid;padding:0;background:#fff;color:#000}</style><main><h1>Proof</h1>${body}</main>`;

export const desktopOnly = (info: TestInfo) => info.project.name === 'desktop';

export async function sizeTo(page: Page, size: Size) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.emulateMedia({ reducedMotion: 'reduce' });
}

export interface Finding {
  kind:
    'sideways' | 'small-target' | 'spill' | 'overlap' | 'broken-word' | 'cut' | 'axe' | 'console';
  what: string;
}

/** Collects console errors and crashes from now on; read the array when the screen is measured. */
export function listen(page: Page): Finding[] {
  const found: Finding[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = m.location().url;
    // Only here: no Realtime server behind the fake database, no Vercel script on a preview.
    if (m.text().startsWith('WebSocket connection to') || url.includes('/_vercel/')) return;
    const what = m.text().startsWith('Failed to load resource') ? `${m.text()} ${url}` : m.text();
    found.push({ kind: 'console', what: what.slice(0, 200) });
  });
  page.on('pageerror', (e) => found.push({ kind: 'console', what: `uncaught: ${e.message}` }));
  return found;
}

/** Lets the screen come to rest; a screen held loading never goes idle, so that is waited for briefly. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch((e: unknown) => {
    if (!String(e).includes('Timeout')) throw e;
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(400);
}

/** How much the page and its tallest scrolling panel hold below their folds. */
const below = () => {
  const inner = [...document.querySelectorAll('body *')]
    .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.clientHeight > 100)
    .map((el) => el.scrollHeight - el.clientHeight);
  return Math.max(0, ...inner) + Math.max(0, document.documentElement.scrollHeight - innerHeight);
};

/**
 * A picture of the whole screen. Where the page or a panel scrolls, the window is made taller
 * for it, then put back to be measured. What is sized by the window's height stretches in that
 * one, so the first screen as a player sees it is kept too, as `<name>-first.png`, and what still lies below as `<name>-end.png`.
 *
 * Never Playwright's `fullPage`: on a page taller than the window, Chromium drops the touch
 * emulation while capturing, so a phone's picture and measurements were a desktop's.
 */
export async function picture(page: Page, size: Size, path: string) {
  let more = await page.evaluate(below);
  const tall = more > 4;
  if (tall)
    await page.screenshot({ path: path.replace(/\.png$/, '-first.png'), animations: 'disabled' });
  // More than once: what is sized by the window's height grows with it.
  for (let height = size.height, i = 0; more > 4 && height < 10_000 && i < 6; i++) {
    height = Math.min(height + more, 10_000);
    await page.setViewportSize({ width: size.width, height });
    more = await page.evaluate(below);
  }
  await page.screenshot({ path, animations: 'disabled' });
  // A strip that grows as the window does (100vh and a bit) is never inside it: its own picture.
  if (more > 4) {
    const was = await page.evaluate(() => {
      const y = scrollY;
      scrollTo(0, document.documentElement.scrollHeight);
      return y;
    });
    await page.screenshot({ path: path.replace(/\.png$/, '-end.png'), animations: 'disabled' });
    await page.evaluate((y) => {
      scrollTo(0, y);
    }, was);
  }
  if (!tall) return;
  await sizeTo(page, size);
  await settle(page);
}

/** Fails if the page's pointer is no longer the size's: a phone read as a desktop, or back. */
export async function samePointer(page: Page, size: Size) {
  const finger = await page.evaluate(
    () => matchMedia('(hover: none) and (pointer: coarse)').matches,
  );
  expect(finger, `a finger's pointer at ${size.name}`).toBe(size.use.hasTouch);
}

/** Every finding on the page as it stands: layout in the browser, then axe. */
export async function measure(page: Page): Promise<Finding[]> {
  const layout = await page.evaluate(measureLayout);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const axe = violations.flatMap((v) =>
    v.nodes.map((n): Finding => ({
      kind: 'axe',
      what: `${v.id} (${v.impact}): ${n.target.join(' ')}`,
    })),
  );
  return [...layout, ...axe];
}

/** Runs in the page. */
function measureLayout(): Finding[] {
  const found = new Map<string, Finding>();
  const vw = document.documentElement.clientWidth;
  const name = (el: Element) => {
    const cls = [...el.classList].slice(0, 2).join('.');
    const text = (el.getAttribute('aria-label') ?? el.textContent ?? '')
      .trim()
      .replace(/\s+/g, ' ');
    return `${el.tagName.toLowerCase()}${cls && `.${cls}`} “${text.slice(0, 40)}”`;
  };
  const add = (kind: Finding['kind'], what: string) => found.set(`${kind} ${what}`, { kind, what });
  const style = (el: Element) => getComputedStyle(el);
  const seen = (el: Element) =>
    el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  /** Hidden from the eye but read out (the sr-only pattern). */
  const readOnly = (el: Element) => {
    for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
      const s = style(a);
      const r = a.getBoundingClientRect();
      // Under 2, not 1: inside a tilted card the pattern's 1px measures a hair more.
      if (s.overflow !== 'visible' && (r.width < 2 || r.height < 2)) return true;
      // A table ignores the 1px of the pattern, so its clip is what says it.
      if (s.clipPath === 'inset(50%)' || /^rect\(0(px)?, 0(px)?, 0(px)?, 0(px)?\)$/.test(s.clip))
        return true;
    }
    return false;
  };
  // Behind an open dialog the page is out of reach: only the dialog is looked at.
  const root = document.querySelector('dialog[open], [aria-modal="true"]') ?? document.body;

  // Sideways: the page, then boxes inside it that scroll sideways.
  const over = document.documentElement.scrollWidth - vw;
  if (over > 1) {
    const wide = [...document.body.querySelectorAll('*')].filter(
      (el) =>
        seen(el) &&
        el.getBoundingClientRect().right > vw + 1 &&
        (el.parentElement?.getBoundingClientRect().right ?? 0) <= vw + 1,
    );
    add('sideways', `the page, by ${over}px: ${wide.slice(0, 3).map(name).join('; ')}`);
  }
  // The city, the two halls and the rooms are panned on purpose.
  const pans = '.city__view, .tower__view, .khan__view, .room--pan';
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el === document.body || el.matches(pans)) continue;
    if (!/auto|scroll/.test(style(el).overflowX) || !seen(el)) continue;
    const by = el.scrollWidth - el.clientWidth;
    if (by > 4 && el.clientWidth > 1) add('sideways', `inside ${name(el)}, by ${by}px`);
  }

  // Text: spilling out of its box, cut off, broken mid-word, or on top of other text.
  interface Line {
    node: Node;
    el: Element;
    text: string;
    r: DOMRect;
  }
  const lines: Line[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    const text = node.textContent ?? '';
    if (!el || !text.trim() || el.closest('svg, script, style, noscript, option')) continue;
    if (!seen(el) || readOnly(el)) continue;

    for (const m of text.matchAll(/[^\s\-‐–—/]+/g)) {
      const word = m[0];
      // Addresses and names from code may break anywhere; a player's words may not.
      if (word.length < 2 || word.length > 24 || /[@_]|[a-z][A-Z]/.test(word)) continue;
      if (el.closest('code, pre')) continue;
      range.setStart(node, m.index);
      range.setEnd(node, m.index + word.length);
      const rects = [...range.getClientRects()].filter((r) => r.width > 1);
      const mids = rects.map((r) => r.top + r.height / 2);
      const tall = Math.max(0, ...rects.map((r) => r.height));
      if (Math.max(...mids) - Math.min(...mids) > tall * 0.7)
        add('broken-word', `“${word}” in ${name(el)}`);
    }

    // The box the words belong to: a control, or anything with an edge or a fill.
    let box: Element | null = el;
    let placed = false;
    while (box && box !== document.body) {
      const s = style(box);
      if (
        box.matches('button, a, [role="button"], [role="tab"]') ||
        parseFloat(s.borderTopWidth) > 0 ||
        s.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
        s.backgroundImage !== 'none'
      )
        break;
      // Placed on purpose outside its parent (a badge, a plaque): not a spill.
      if (s.position === 'absolute' || s.position === 'fixed') placed = true;
      box = box.parentElement;
    }
    let block: Element = el;
    while (block.parentElement && style(block).display.startsWith('inline'))
      block = block.parentElement;

    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.width < 2) continue;
      for (const [holder, slackY] of [
        [placed || box === document.body ? null : box, Math.max(4, rect.height * 0.3)],
        [block, Infinity],
      ] as const) {
        if (!holder) continue;
        const h = holder.getBoundingClientRect();
        const by = Math.max(
          h.left - rect.left,
          rect.right - h.right,
          h.top - rect.top - slackY + 2,
          rect.bottom - h.bottom - slackY + 2,
        );
        if (by > 2 && !/auto|scroll|hidden|clip/.test(style(holder).overflow)) {
          add('spill', `“${text.trim().slice(0, 40)}” out of ${name(holder)}`);
          break;
        }
      }
      // What is left to see of the line after every ancestor that clips it.
      let { left, right, top, bottom } = rect;
      let scrolls = false;
      let cutBy: Element | null = null;
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const s = style(a);
        if (s.overflow === 'visible') continue;
        const c = a.getBoundingClientRect();
        const hides = /hidden|clip/.test(s.overflow);
        if (/auto|scroll/.test(s.overflow)) scrolls = true;
        if (
          hides &&
          !scrolls &&
          (c.left - left > 3 || right - c.right > 3 || c.top - top > 4 || bottom - c.bottom > 4)
        )
          cutBy = a;
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      // Wholly out of view sideways, or by no clipping box: put away on purpose. A line wholly
      // below a fixed height or a line clamp is cut-off text like any other.
      const gone = bottom - top < 2;
      if (right - left < 2 || (gone && !cutBy)) continue;
      if (cutBy) add('cut', `“${text.trim().slice(0, 40)}” by ${name(cutBy)}`);
      else if (!scrolls && (right > vw + 2 || left < -2))
        add('cut', `“${text.trim().slice(0, 40)}” by the screen’s edge`);
      if (gone) continue;
      lines.push({
        node,
        el,
        text: text.trim(),
        r: new DOMRect(left, top, right - left, bottom - top),
      });
    }
  }

  /** Whether `el` sits on a filled layer of its own below `top`: it covers, rather than collides. */
  const layer = (el: Element, top: Element) => {
    let placed = false;
    let filled = false;
    for (let a: Element | null = el; a && a !== top; a = a.parentElement) {
      const s = style(a);
      placed ||= /absolute|fixed|sticky/.test(s.position);
      filled ||= s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none';
    }
    return placed && filled;
  };
  /** Text passing under a pinned bar once something is scrolled isn't a collision. */
  const under = (text: Element, bar: Element) => {
    let scrolled = window.scrollY > 0;
    for (let a: Element | null = text; a; a = a.parentElement) scrolled ||= a.scrollTop > 0;
    for (let a: Element | null = bar; a; a = a.parentElement)
      if (/fixed|sticky/.test(style(a).position)) return scrolled;
    return false;
  };
  lines.forEach((a, i) => {
    for (const b of lines.slice(i + 1)) {
      if (a.node === b.node) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      // A fifth off the top and bottom of each: line boxes touch where the letters don't.
      const h =
        Math.min(a.r.bottom - a.r.height / 5, b.r.bottom - b.r.height / 5) -
        Math.max(a.r.top + a.r.height / 5, b.r.top + b.r.height / 5);
      if (w <= 3 || h <= 2) continue;
      let top: Element = a.el;
      while (!top.contains(b.el)) top = top.parentElement ?? document.body;
      if (layer(a.el, top) !== layer(b.el, top)) continue;
      if (under(a.el, b.el) || under(b.el, a.el)) continue;
      add('overlap', `“${a.text.slice(0, 30)}” and “${b.text.slice(0, 30)}”`);
    }
  });
  // Tap targets under 24px, last as it scrolls. A link with plain words beside it is exempt (WCAG 2.5.8),
  // and a small box whose tap area is stretched (a ::after over its row) is not small.
  const targets =
    'a[href], button, input, select, textarea, summary, [role="button"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"]';
  for (const el of root.querySelectorAll(targets)) {
    if ((el as HTMLInputElement).type === 'hidden') continue;
    // A radio hidden inside its label is pressed by the label.
    const hit = el.closest('label') ?? el;
    if (!seen(hit) || readOnly(hit)) continue;
    const r = hit.getBoundingClientRect();
    if (r.width === 0 || (r.width >= 23.5 && r.height >= 23.5)) continue;
    const inSentence =
      el.tagName === 'A' &&
      style(el).display === 'inline' &&
      [...(el.parentElement?.childNodes ?? [])].some(
        (n) => n.nodeType === Node.TEXT_NODE && /\p{L}/u.test(n.textContent ?? ''),
      );
    if (inSentence) continue;
    hit.scrollIntoView({ block: 'center', inline: 'center' });
    const now = hit.getBoundingClientRect();
    const x = now.left + now.width / 2;
    const y = now.top + now.height / 2;
    const stretched = [-11.5, 11.5].every((d) =>
      [document.elementFromPoint(x + d, y), document.elementFromPoint(x, y + d)].every((at) =>
        hit.contains(at),
      ),
    );
    if (!stretched)
      add('small-target', `${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }

  return [...found.values()];
}
