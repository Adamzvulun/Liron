import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { cellFeet } from '../../src/core/home/projection.ts';

// The square's frame budget (#123, ADR 0025 amended). The square was slow because small
// animations ran under full-stage blend modes and hovering re-filtered a whole building.
// The first test checks the rules that keep it fast. The second times it against a reference
// scene drawn on the same machine in the same minutes, because a shared CI runner can be slow
// for a whole test, and only a comparison tells the square's cost from the machine's.

async function openSquare(page: Page) {
  await signedIn(page);
  await page.goto('/');
  await page.getByRole('heading', { name: 'Signal Tower' }).waitFor();
}

type Measured = { p95: number; compositor: number; raster: number };

/**
 * How many times the reference's compositor work the square may cost, still and while hovered.
 * Best of three, 4x CPU, reference 99-164 ms/s:
 * - The square: idle 3.5x locally, 2.5-2.8x on CI; hover 5.2x locally, 3.3-4.0x on CI.
 * - The square before #123: idle 7.2x, hover 8.9x (and hover frame p95 50 ms, raster 76 ms/s).
 * Hover's frame gaps are not compared: CI composites in software, so with the mouse moving they
 * show the runner's compositing speed (33-67 ms for the same square), not the square's.
 */
const IDLE_RATIO = 5;
const HOVER_RATIO = 7;
/**
 * The rasteriser's work while hovering, also against the reference's compositor work, because
 * it too slows with the runner. Since #137 the hover pass points at each place in turn and
 * pauses, as a person does, instead of sweeping across the square. Measured that way, locally:
 * - The square: 0.33-0.41 (50-54 ms/s), nearly all of it the gold glow blurred as it appears.
 * - The square before #137: 0.57-0.67 (91-98 ms/s): each hover made the building a layer of its
 *   own and drew it again. (The old sweep read 0.22-0.25 and missed that; the square before
 *   #123 read 0.72 on the sweep.)
 */
const HOVER_RASTER_RATIO = 0.5;
/**
 * Walking in the room (#440), against the same reference: the compositor's work, and the
 * rasteriser's. The room is still pictures with two small drawings moving over them. Measured
 * locally (2026-11-22): compositor 0.38 of the reference, raster 0.15.
 */
const WALK_RATIO = 2;
const WALK_RASTER_RATIO = 0.4;

/**
 * Frame gaps (rAF) and, from a Chrome trace, the compositor's and the rasteriser's work, while
 * `act` runs again and again for `ms`.
 */
async function measure(
  page: Page,
  browser: Browser,
  ms: number,
  act: (i: number) => Promise<void>,
): Promise<Measured> {
  await page.evaluate(() => {
    const w = window as unknown as { gaps: number[]; stop: boolean };
    w.gaps = [];
    w.stop = false;
    let last = performance.now();
    const tick = (t: number) => {
      w.gaps.push(t - last);
      last = t;
      if (!w.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await browser.startTracing(page, {
    categories: ['disabled-by-default-devtools.timeline', 'viz'],
  });
  const start = Date.now();
  for (let i = 0; Date.now() - start < ms; i++) await act(i);
  const wall = Date.now() - start;
  const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents as {
    name: string;
    ph: string;
    dur?: number;
  }[];
  const busy = (name: string) =>
    events.filter((e) => e.ph === 'X' && e.name === name).reduce((t, e) => t + (e.dur ?? 0), 0) /
    wall; // µs per ms of wall time = ms of work per second
  const gaps = await page.evaluate(() => {
    const w = window as unknown as { gaps: number[]; stop: boolean };
    w.stop = true;
    return w.gaps.slice(1).sort((a, b) => a - b);
  });
  const p95 = gaps[Math.floor(gaps.length * 0.95)];
  return { p95, compositor: busy('Display::DrawAndSwap'), raster: busy('RasterTask') };
}

/**
 * A reference scene drawn on the same machine, in the same minutes: a full-window still
 * picture with 16 small layers moving by transform and opacity. That is what the square should
 * cost the compositor, so it measures how fast this machine composites right now. A busy
 * runner slows both alike; the old square's blend modes cost far more than it.
 * (Built with the DOM and Web Animations, which the strict CSP allows.)
 */
const reference = (page: Page, on: boolean, scene = '.city') =>
  page.evaluate(
    ([on, scene]) => {
      const city = document.querySelector<HTMLElement>(scene);
      if (city) city.style.display = on ? 'none' : '';
      document.getElementById('frame-reference')?.remove();
      if (!on) return;
      const ref = document.createElement('div');
      ref.id = 'frame-reference';
      Object.assign(ref.style, {
        position: 'fixed',
        inset: '0',
        background: 'linear-gradient(160deg, #3b2a1a, #b98b4e 40%, #6d4c2c 70%, #1f150c)',
      });
      for (let i = 0; i < 16; i++) {
        const dot = document.createElement('div');
        Object.assign(dot.style, {
          position: 'absolute',
          left: `${(i * 6 + 3) % 96}%`,
          top: `${(i * 23 + 10) % 85}%`,
          width: '60px',
          height: '60px',
          borderRadius: '50%',
          background: 'radial-gradient(#ffd98a, transparent 70%)',
        });
        dot.animate(
          [
            { transform: 'translateY(0)', opacity: 0.6 },
            { transform: 'translateY(-12px)', opacity: 1 },
          ],
          { duration: 1200 + i * 90, iterations: Infinity, direction: 'alternate' },
        );
        ref.append(dot);
      }
      document.body.append(ref);
    },
    [on, scene] as const,
  );

test.describe('the city square stays fast (#123)', () => {
  test('only small sprite layers animate, and nothing blends or filters on hover', async ({
    page,
  }) => {
    await openSquare(page);
    const report = await page.evaluate(() => {
      const city = document.querySelector('.city');
      const stage = document.querySelector('.city__stage');
      if (!city || !stage) throw new Error('no city square');
      // Ambient motion only: one-off transitions (the HUD's XP bar filling in) don't count.
      const ambient = stage
        .getAnimations({ subtree: true })
        .filter((a) => a instanceof CSSAnimation);
      const animations = ambient.map((a) => {
        const effect = a.effect as KeyframeEffect;
        const el = effect.target as Element;
        const props = new Set(
          effect
            .getKeyframes()
            .flatMap((k) =>
              Object.keys(k).filter(
                (p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p),
              ),
            ),
        );
        return {
          sprite: el.classList.contains('city__sprite'),
          insideSvg: !!el.closest('svg'),
          props: [...props],
        };
      });
      const blended = [...city.querySelectorAll('*')].filter(
        (el) => getComputedStyle(el).mixBlendMode !== 'normal',
      ).length;
      return { animations, blended };
    });
    // A touch screen keeps the square still (the next test); a mouse sees it move.
    const still = await page.evaluate(() => matchMedia('(hover: none)').matches);
    if (still) expect(report.animations).toEqual([]);
    else expect(report.animations.length).toBeGreaterThan(5);
    for (const a of report.animations) {
      expect(a.sprite).toBe(true);
      expect(a.insideSvg).toBe(false);
      for (const p of a.props) expect(['transform', 'opacity']).toContain(p);
    }
    expect(report.blended).toBe(0);

    // Hovering is for a mouse; a touch screen's square is still pictures (the next tests).
    if (still) return;
    const place = page.locator('.city__place--caravanserai');
    await place.hover();
    await expect(place.locator('.city__glow')).toHaveCSS('opacity', '1');
    // A layer of its own before the hover, so lifting it never draws the building again (#137).
    expect(await place.evaluate((el) => getComputedStyle(el).willChange)).toBe('transform');
    expect(await place.evaluate((el) => getComputedStyle(el).filter)).toBe('none');
  });

  test('a phone keeps the square still, as one picture: layers crashed Safari on an iPhone', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'a touch screen only');
    await openSquare(page);
    // The phone project is a touch screen that can't hover, as an iPhone is.
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
    const report = await page.evaluate(() => {
      const stage = document.querySelector('.city__stage') as HTMLElement;
      return {
        // Nothing asks for a layer of its own…
        // (a plaque's ::after glow too: missed until 2026-12-15, and it made each place a layer)
        layers: [...stage.querySelectorAll('*')].flatMap((el) =>
          [null, '::before', '::after']
            .filter((pseudo) => getComputedStyle(el, pseudo).willChange !== 'auto')
            .map((pseudo) => `${el.getAttribute('class')}${pseudo ?? ''}`),
        ),
        // …and nothing moves, so nothing is drawn over a moving piece, which in Safari makes a
        // layer of everything above it, each the size of the stage.
        moving: stage
          .getAnimations({ subtree: true })
          .filter((a) => a instanceof CSSAnimation)
          .map((a) => (a as CSSAnimation).animationName),
      };
    });
    expect(report).toEqual({ layers: [], moving: [] });
  });

  test('a phone gets the square as pictures, with no live filters: they crashed Safari too', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'a touch screen only');
    await openSquare(page);
    const report = await page.evaluate(async () => {
      const stage = document.querySelector('.city__stage') as HTMLElement;
      const pictures = [...stage.querySelectorAll<HTMLImageElement>('img.city__picture')];
      await Promise.all(pictures.map((p) => p.decode()));
      return {
        // Each filtered shape kept a full-size buffer in Safari; inside an image it is drawn once.
        filtered: [...stage.querySelectorAll('[filter]')].filter((el) => !el.closest('defs'))
          .length,
        pictures: pictures.length,
        drawn: pictures.every((p) => p.naturalWidth > 0),
      };
    });
    expect(report).toEqual({ filtered: 0, pictures: expect.any(Number), drawn: true });
    expect(report.pictures).toBeGreaterThanOrEqual(8);
    // Each picture carries only the gradients, filters and patterns it uses (defsFor in
    // square.ts). One left out still draws, but with a plain fill, so look for any `#id` a
    // picture points at that it doesn't define.
    const missing = await page.evaluate(async () => {
      const out: string[] = [];
      const imgs = [...document.querySelectorAll<HTMLImageElement>('img.city__picture')];
      for (const img of imgs) {
        const xml = await (await fetch(img.src)).text();
        const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
        const ids = new Set([...doc.querySelectorAll('[id]')].map((el) => el.id));
        for (const [, id] of xml.matchAll(/(?:url\(|href=")#([\w-]+)/g))
          if (!ids.has(id ?? '')) out.push(`${img.parentElement?.className ?? '?'}: #${id}`);
      }
      return [...new Set(out)];
    });
    expect(missing).toEqual([]);
    // A tap on the building itself, not its plaque, still opens it.
    const tower = page.locator('.city__place--tower .city__hit');
    const box = await tower.boundingBox();
    if (!box) throw new Error('no tower');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/signal-tower$/);
  });

  test(
    'frame budget: idle and hovering, with the CPU slowed 4×',
    { tag: '@timing' },
    async ({ page, browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'hovering needs a mouse; one viewport is enough');
      test.setTimeout(120_000);
      await openSquare(page);
      await page.waitForTimeout(500);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

      /** The middle of each place's plaque, where the hover pass points. */
      const spots: { x: number; y: number }[] = [];
      for (const plaque of await page.locator('.city__plaque').all()) {
        const box = await plaque.boundingBox();
        if (box) spots.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      }
      expect(spots.length).toBeGreaterThan(3);

      /** The square's hover pass, as a person does (#137): onto a place, a pause while it
       * lights up, off again. */
      const hoverPass = (hover: boolean) => async (i: number) => {
        const spot = spots[i % spots.length];
        if (hover && spot) {
          await page.mouse.move(spot.x, spot.y, { steps: 3 });
          await page.waitForTimeout(150);
          await page.mouse.move(spot.x, 4, { steps: 3 }); // the sky above it
          await page.waitForTimeout(100);
        } else await page.waitForTimeout(100);
      };

      // Noise on a shared runner only ever adds time, so each figure is the best of five rounds,
      // and the reference is measured in the same rounds, right before the square. (Best of three
      // read the hover raster at 0.38-0.52 of the reference, so it failed now and then against 0.5;
      // best of five reads 0.38-0.43. The square before #123 read 0.57-0.67.)
      const runs = { ref: [] as Measured[], idle: [] as Measured[], hover: [] as Measured[] };
      for (let i = 0; i < 5; i++) {
        await reference(page, true);
        await page.waitForTimeout(500);
        runs.ref.push(await measure(page, browser, 2000, hoverPass(false)));
        await reference(page, false);
        await page.waitForTimeout(1500); // the square repaints once when it comes back
        runs.idle.push(await measure(page, browser, 2000, hoverPass(false)));
        runs.hover.push(await measure(page, browser, 2000, hoverPass(true)));
      }
      const best = (rs: Measured[]) => {
        const min = (k: keyof Measured) => Math.min(...rs.map((r) => r[k] ?? Infinity));
        return { p95: min('p95'), compositor: min('compositor'), raster: min('raster') };
      };
      const [ref, idle, hover] = [best(runs.ref), best(runs.idle), best(runs.hover)];
      console.log(
        `reference ${JSON.stringify(ref)} square idle ${JSON.stringify(idle)} hover ${JSON.stringify(hover)}`,
      );
      // Frame times come in whole frames, but the browser rounds its clock to 0.1 ms, so two
      // frames can read 33.4 against a reference of 16.7 + one frame = 33.37. Half a millisecond
      // of slack absorbs the rounding without letting a second dropped frame through.
      const frame = 1000 / 60;
      expect(idle.p95).toBeLessThanOrEqual(ref.p95 + frame + 0.5);
      expect(idle.compositor).toBeLessThan(ref.compositor * IDLE_RATIO);
      expect(hover.compositor).toBeLessThan(ref.compositor * HOVER_RATIO);
      expect(hover.raster).toBeLessThan(ref.compositor * HOVER_RASTER_RATIO);
    },
  );
});

test.describe('the room in Your House stays fast too (#440)', () => {
  test(
    'frame budget: walking, with the CPU slowed 4×',
    { tag: '@timing' },
    async ({ page, browser }, info) => {
      test.skip(info.project.name !== 'desktop', 'one viewport is enough');
      test.setTimeout(120_000);
      await signedIn(page);
      await page.goto('/house');
      const stage = page.locator('.room__stage');
      await expect(stage).toHaveAttribute('data-at', '0,4');
      await page.locator('.room').scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      const box = await stage.boundingBox();
      if (!box) throw new Error('no room');
      const scale = box.width / 1920;
      // Back and forth along the front row and the middle of the room, never standing still.
      const cells = [cellFeet(9, 4), cellFeet(4, 2), cellFeet(10, 2), cellFeet(3, 4)];
      const walking = async (i: number) => {
        const [x, y] = cells[i % cells.length] ?? [960, 900];
        await page.mouse.click(box.x + x * scale, box.y + y * scale);
        await page.waitForTimeout(700);
      };
      const still = () => page.waitForTimeout(100);

      const runs = { ref: [] as Measured[], walk: [] as Measured[] };
      for (let i = 0; i < 3; i++) {
        await reference(page, true, '.place-screen');
        await page.waitForTimeout(500);
        runs.ref.push(await measure(page, browser, 2000, still));
        await reference(page, false, '.place-screen');
        await page.waitForTimeout(1000);
        runs.walk.push(await measure(page, browser, 2800, walking));
      }
      const best = (rs: Measured[]) => {
        const min = (k: keyof Measured) => Math.min(...rs.map((r) => r[k] ?? Infinity));
        return { p95: min('p95'), compositor: min('compositor'), raster: min('raster') };
      };
      const [ref, walk] = [best(runs.ref), best(runs.walk)];
      console.log(`reference ${JSON.stringify(ref)} room walking ${JSON.stringify(walk)}`);
      const frame = 1000 / 60;
      expect(walk.p95).toBeLessThanOrEqual(ref.p95 + frame + 0.5);
      expect(walk.compositor).toBeLessThan(ref.compositor * WALK_RATIO);
      expect(walk.raster).toBeLessThan(ref.compositor * WALK_RASTER_RATIO);
    },
  );
});
