import { appendFileSync } from 'node:fs';
import { expect, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

const OUT = '/tmp/claude-0/s/317664824994/scratchpad/play1002';

test('play the wardrobe padlock', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await signedIn(page, [], [], null, [], { owned: ['cloak', 'sand-cat'] });
  await page.goto('/house#wardrobe');
  const head = page.getByRole('group', { name: 'Head', exact: true });
  await head.getByText(/^\d+ still to find$/).click();
  await head.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await head.screenshot({ path: `${OUT}/shots/real-${info.project.name}-wardrobe.png`, animations: 'disabled' });
  const locks = await page.locator('svg.wardrobe__lock').evaluateAll((l) =>
    l.map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)} ${getComputedStyle(e).color}`; }),
  );
  appendFileSync(`${OUT}/log-real.txt`, `${info.project.name} locks ${locks.length} ${[...new Set(locks)]} errors ${JSON.stringify(errors)}\n`);
});

test('play the keeper tabs', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await signedIn(page);
  await page.route('**/rest/v1/rpc/is_admin', (r) => r.fulfill({ json: true }));
  await page.route('**/rest/v1/rpc/admin_overview', (r) =>
    r.fulfill({ json: { players: 1, joined_7d: 0, active_today: 0, active_7d: 0, active_30d: 0, minutes_7d: 0, days: [] } }),
  );
  await page.goto('/admin');
  const tabs = page.getByRole('tab');
  await expect(tabs.first()).toBeVisible();
  const state = () => page.evaluate(() => {
    const sel = document.querySelector('[role=tab][aria-selected=true]')?.textContent;
    return `${sel}/${document.activeElement?.textContent?.slice(0, 20)}`;
  });
  if (info.project.name === 'phone') await tabs.nth(1).tap(); else await tabs.nth(1).click();
  const log = [`tap: ${await state()}`];
  await page.evaluate(() => addEventListener('keydown', (e) => ((window as unknown as { last: boolean }).last = e.defaultPrevented)));
  for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'End', 'ArrowRight', 'ArrowLeft', 'Home', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Control+ArrowRight', 'Meta+ArrowRight', 'Control+End', 'Meta+ArrowLeft', 'Shift+ArrowRight']) {
    await page.keyboard.press(k);
    log.push(`${k}: ${await state()} prevented=${await page.evaluate(() => (window as unknown as { last: boolean }).last)}`);
  }
  await page.getByRole('tab', { selected: true }).focus();
  await page.screenshot({ path: `${OUT}/shots/real-${info.project.name}-keeper.png`, animations: 'disabled' });
  appendFileSync(`${OUT}/log-real.txt`, `${info.project.name}\n${log.join('\n')}\nerrors ${JSON.stringify(errors)}\n`);
});
