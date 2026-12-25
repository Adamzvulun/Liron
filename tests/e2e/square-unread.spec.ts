import { expect, test } from './fixtures.ts';
import { box, player } from './square.ts';

// The square with no record to show and large text, on a phone held sideways: there is no dock
// there, so the signs are the only way into a hall (#1296).

test.use({ hasTouch: true });

for (const [width, height, unread] of [
  [667, 320, 'subject_progress*'],
  [844, 390, 'subject_progress*'],
  // The progress itself, so the roads are never read and there is no quests button (#1402).
  [844, 390, '**'],
] as const) {
  test(`at ${width}x${height}, text at 200%, ${unread === '**' ? 'progress' : 'records'} unread: the warning is whole and both halls open`, async ({
    page,
  }) => {
    test.skip(test.info().project.name === 'phone', 'the sizes are set here; one run is enough');
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
    await player(page);
    await page.route(`**/rest/v1/${unread}`, (r) =>
      r.fulfill({ status: 500, json: { message: 'down' } }),
    );
    await page.goto('/');
    const bar = page.locator('.square-next');
    const words = bar.getByText('Your records couldn’t be read. Check your connection.');
    const hall = (name: string) => page.getByRole('link', { name: new RegExp(`^${name}:`) });
    for (const [name, path] of [
      ['Signal Tower', '/signal-tower'],
      ['Caravanserai', '/caravanserai'],
    ] as const) {
      for (const how of ['tap', 'key'] as const) {
        await expect(words).toBeInViewport({ ratio: 1 });
        await expect
          .poll(() => bar.evaluate((el) => el.scrollHeight - el.clientHeight))
          .toBeLessThanOrEqual(0);
        const top = (await box(bar)).y;
        const sign = hall(name).locator('.city__board');
        expect((await box(sign)).bottom, `${name}’s sign is over the bar`).toBeLessThanOrEqual(top);
        if (how === 'tap') await sign.tap();
        else await hall(name).press('Enter');
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await page.goBack();
      }
    }
  });
}
