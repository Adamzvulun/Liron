import type { Browser, Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';
import { floorPoint } from '../../src/core/home/corner/grid.ts';
import { onScreen } from './decorating.ts';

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
 * The ceilings were set for the painted square, which moved and glowed; the one picture
 * (#1041) is far under them (hover 2 ms/s against a reference of 560).
 * Hover's frame gaps are not compared: CI composites in software, so with the mouse moving they
 * show the runner's compositing speed (33-67 ms for the same square), not the square's.
 */
const IDLE_RATIO = 5;
const HOVER_RATIO = 7;
/**
 * The rasteriser's work while hovering, also against the reference's compositor work, because
 * it too slows with the runner. The hover pass points at each place in turn and pauses, as a
 * person does (#137); a sign's ring is all there is to draw.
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
  test('the square is one still picture: nothing but its small life moves, blends, filters or has a layer', async ({
    page,
  }, info) => {
    await openSquare(page);
    await expect(page.locator('.city__stage .place-picture--in')).toBeAttached();
    // With a mouse the windows breathe and smoke rises (#1042): that life and nothing else, by
    // opacity and transform. A touch screen has none of it.
    const mouse = info.project.name !== 'phone';
    if (mouse) await expect(page.locator('.square-life__glow')).toHaveCount(4);
    const report = await page.evaluate(() => {
      const stage = document.querySelector('.city__stage');
      if (!stage) throw new Error('no city square');
      const all = [...stage.querySelectorAll('*')];
      return {
        // Each moving piece was a layer of its own, and in Safari everything drawn over one
        // becomes a layer too: that crashed an iPhone (2026-11-21).
        // Counted by what moves: one puff too many, or a friend that smokes, fails.
        moving: stage
          .getAnimations({ subtree: true })
          .filter((a) => a instanceof CSSAnimation)
          .flatMap((a) => {
            const effect = a.effect as KeyframeEffect;
            const props = effect
              .getKeyframes()
              .flatMap((frame) =>
                Object.keys(frame).filter(
                  (k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k),
                ),
              );
            const who = effect.target?.getAttribute('class');
            return [...new Set(props)].map(
              (k) => `${who} ${(a as CSSAnimation).animationName} ${k}`,
            );
          })
          .reduce<Record<string, number>>((n, key) => ({ ...n, [key]: (n[key] ?? 0) + 1 }), {}),
        layers: all.flatMap((el) =>
          [null, '::before', '::after']
            .filter((pseudo) => getComputedStyle(el, pseudo).willChange !== 'auto')
            .map((pseudo) => `${el.getAttribute('class')}${pseudo ?? ''}`),
        ),
        blended: [...document.querySelectorAll('.city, .city *')].filter(
          (el) => getComputedStyle(el).mixBlendMode !== 'normal',
        ).length,
        // The people's own shading is theirs (#1039 redraws them).
        filtered: all.filter(
          (el) =>
            (el.matches('[filter]') || getComputedStyle(el).filter !== 'none') &&
            !el.closest('.city__avatar, .city__friend, .city__nour'),
        ).length,
        pictures: stage.querySelectorAll('img').length,
      };
    });
    expect(report).toEqual({
      // Three puffs for the one chimney.
      moving: mouse
        ? {
            'square-life__glow square-glow opacity': 4,
            'square-life__puff square-smoke opacity': 3,
            'square-life__puff square-smoke transform': 3,
          }
        : {},
      layers: [],
      blended: 0,
      filtered: 0,
      // The square's own, and with a mouse the four lit cut-outs.
      pictures: mouse ? 5 : 1,
    });

    // Nor when a place answers: a filtered building was drawn again on every hover (#123).
    if (info.project.name === 'phone') return;
    const filters = (place: Locator) =>
      place.evaluate((link) => [
        ...new Set([link, ...link.querySelectorAll('*')].map((el) => getComputedStyle(el).filter)),
      ]);
    const places = await page.locator('a.city__place').all();
    expect(places).toHaveLength(6);
    for (const place of places) {
      await place.locator('h2').hover();
      expect(await filters(place), 'under the mouse').toEqual(['none']);
      await page.mouse.move(2, 2);
      await place.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(place).toBeFocused();
      expect(await filters(place), 'in focus').toEqual(['none']);
    }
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
      const stage = page.locator('.corner__scene');
      await expect(stage).toHaveAttribute('data-at', '0,4');
      await page.waitForTimeout(500);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      // Back and forth across the room, never standing still. On a wide screen the view doesn't
      // move, so each square's point on the screen is found once.
      const cells = [
        [9, 6],
        [4, 8],
        [10, 9],
        [3, 7],
      ] as const;
      const points: (readonly [number, number])[] = [];
      for (const [col, row] of cells)
        points.push(await onScreen(page, floorPoint(col + 0.5, row + 0.5)));
      const walking = async (i: number) => {
        const [x, y] = points[i % points.length] ?? [0, 0];
        await page.mouse.click(x, y);
        await page.waitForTimeout(700);
      };
      const still = () => page.waitForTimeout(100);

      const runs = { ref: [] as Measured[], walk: [] as Measured[] };
      for (let i = 0; i < 3; i++) {
        await reference(page, true, '.corner');
        await page.waitForTimeout(500);
        runs.ref.push(await measure(page, browser, 2000, still));
        await reference(page, false, '.corner');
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
