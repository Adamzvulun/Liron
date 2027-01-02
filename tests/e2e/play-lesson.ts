import type { Page } from '@playwright/test';
import { expect, pastDoubleTap } from './fixtures.ts';

/** Changes screen as the app does, without loading the page again. */
export const go = (page: Page, path: string) =>
  page.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/**
 * A lesson at the scribe's table, to its end; returns once its save is on its way. One with new
 * letters meets them first; a later one builds on what that one couldn't save.
 */
export async function playLesson(
  page: Page,
  open: () => Promise<unknown> = () => go(page, '/caravanserai?open=lesson'),
) {
  await open();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const practice = page.getByRole('button', { name: 'Practice', exact: true });
  await expect(next.or(practice)).toBeVisible();
  if (await next.isVisible()) {
    const start = page.getByRole('button', { name: 'Start practice', exact: true });
    // A press on “Next” that comes too soon turns no card (#1412), so it is pressed again.
    while (!(await start.isVisible())) await next.click();
    await pastDoubleTap(page);
    await start.click();
  } else await practice.click();
  const sent = page.waitForRequest('**/rest/v1/rpc/save_session_on', { timeout: 20_000 });
  const done = page.getByText('Session done');
  const choice = page.getByRole('group', { name: 'Choices' }).getByRole('button').first();
  const aloud = page.getByRole('button', { name: '▶ Hear it', exact: true });
  while (!(await done.isVisible())) {
    // A question is picked from its choices, or read aloud and marked by the player.
    await expect(choice.or(aloud)).toBeVisible();
    if (await aloud.isVisible()) {
      await aloud.click();
      await page.getByRole('button', { name: 'I read it right' }).click();
    } else await choice.click();
    await next.click();
  }
  await sent;
}
