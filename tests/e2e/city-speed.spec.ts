import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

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
});
