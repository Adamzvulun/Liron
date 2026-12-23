import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { pathWord, signedIn } from './fake-supabase.ts';

// Windows high contrast (#998): what is on must show without the site's own colors.

const paint = (el: Locator) =>
  el.evaluate((e) => {
    const c = getComputedStyle(e);
    return { background: c.backgroundColor, width: parseFloat(c.width) };
  });

test.beforeEach(({ page }) => page.emulateMedia({ forcedColors: 'active' }));

for (const minutes of [0, 7]) {
  test(`the daily goal’s bar shows ${minutes} of 15 minutes`, async ({ page }) => {
    await signedIn(page, [], [], undefined, [], { today: { minutes } });
    await page.goto('/notice-board');
    const bar = page.getByRole('progressbar', { name: 'Daily goal progress' });
    await expect(bar).toBeVisible();
    const track = await paint(bar);
    const fill = await paint(bar.locator('.hud__fill'));
    expect(fill.background).not.toBe(track.background);
    expect(fill.background).not.toContain(', 0)'); // not see-through
    if (minutes === 0) expect(fill.width).toBe(0);
    else expect(fill.width).toBeGreaterThan(track.width / 3);
  });
}

test('a Morse lesson marks its newest letter', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower?open=koch');
  const letters = page.getByLabel('Letters you have').locator('span');
  await expect(letters).toHaveCount(6);
  expect((await paint(letters.last())).background).not.toBe(
    (await paint(letters.first())).background,
  );
});

test('the sending drill marks the letter to key next', async ({ page }) => {
  await signedIn(page, [], [], { unlocked: 6, runs: 3 });
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  const line = (el: Locator) => el.evaluate((e) => getComputedStyle(e).textDecorationLine);
  expect(await line(page.locator('.send__char.is-current'))).toBe('underline');
});

test('a switch in Settings is the system’s own, so on and off look different', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  const sound = page.getByRole('switch', { name: 'Clicks and chimes' });
  // The painted block loses its colors here; the platform's box draws its own tick.
  await expect(sound).toHaveCSS('appearance', 'auto');
  await expect(sound).toBeChecked();
  const on = await sound.screenshot();
  await sound.click();
  await expect(sound).not.toBeChecked();
  await page.mouse.move(0, 0);
  await sound.blur();
  expect((await sound.screenshot()).equals(on)).toBe(false);
});

const background = (el: Locator) => el.evaluate((e) => getComputedStyle(e).backgroundColor);

// The player's own highlight color, as this browser draws it.
const highlight = (page: Page) =>
  page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });

// A progress bar's fill is a part no computed style reaches, so its pixels are counted.
const filled = async (bar: Locator) => {
  await expect(bar).toBeVisible();
  const png = (await bar.screenshot()).toString('base64');
  const color = await highlight(bar.page());
  const track = await bar.evaluate((e) => getComputedStyle(e).backgroundColor);
  return bar.page().evaluate(
    async ({ png, color, track }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const g = new OffscreenCanvas(img.width, img.height).getContext(
        '2d',
      ) as OffscreenCanvasRenderingContext2D;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, img.width, img.height).data;
      // The highlight can be see-through, so it is looked for as it lands on the track.
      const [h = [], under = []] = [color, track].map((c) =>
        (c.match(/[\d.]+/g) ?? []).map(Number),
      );
      const a = h[3] ?? 1;
      const want = [0, 1, 2].map((c) => a * (h[c] ?? 0) + (1 - a) * (under[c] ?? 0));
      let hits = 0;
      for (let i = 0; i < px.length; i += 4)
        if ([0, 1, 2].every((c) => Math.abs((px[i + c] ?? 0) - (want[c] ?? 0)) < 8)) hits++;
      return hits / (img.width * img.height);
    },
    { png, color, track },
  );
};

test('a trophy’s bar shows how far along it is', async ({ page }) => {
  await signedIn(page, [], [], null, [], { progress: { 'chest-hunter': 4 } });
  await page.goto('/house#trophies');
  const bar = page.getByRole('progressbar', { name: 'Chest Hunter: 4 of 10' });
  expect(await filled(bar)).toBeGreaterThan(0.15);
});

test('the keeper’s road bars show their fill', async ({ page }) => {
  await signedIn(page);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: true }));
  await page.route('**/rest/v1/rpc/admin_players', (route) =>
    route.fulfill({
      json: [
        {
          id: '2',
          name: 'Noa',
          email: 'noa@x.com',
          created_at: '2027-03-01T10:00:00Z',
          last_day: '2027-03-04',
          level: 3,
          gold: 5,
          gems: 1,
          banned: false,
        },
      ],
    }),
  );
  await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
    route.fulfill({ json: [{ subject_id: 'morse', state: { runs: 1 }, last_day: '2027-03-04' }] }),
  );
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'People' }).click();
  await page.getByRole('button', { name: 'Noa' }).click();
  expect(await filled(page.getByRole('progressbar', { name: 'Morse road' }))).toBeGreaterThan(0);
});

test('the sending gauges show the good range, the ideal and what is good', async ({ page }) => {
  await signedIn(page);
  await page.goto('/signal-tower?open=sending');
  await page.getByRole('button', { name: 'Sit at the key' }).click();
  for (const ms of [360, 120, 360]) {
    await page.keyboard.down('Space');
    await page.waitForTimeout(ms);
    await page.keyboard.up('Space');
    await page.waitForTimeout(120);
  }
  await expect(page.locator('.send__read-text')).toHaveText('K');
  await page.getByRole('button', { name: 'Done' }).click();
  const track = page.locator('.send__track').first();
  const good = await background(track.locator('.send__fine'));
  expect(good).not.toBe(await background(track));
  await expect(track.locator('.send__ideal')).toHaveCSS('border-left-width', '3px');
  const marks = await page.locator('.send__you').evaluateAll((els) =>
    els.map((e) => ({
      fine: e.classList.contains('is-fine'),
      style: getComputedStyle(e).borderTopStyle,
    })),
  );
  expect(marks.length).toBeGreaterThan(0);
  for (const m of marks) expect(m.style).toBe(m.fine ? 'solid' : 'dotted');
});

test('the Guidebook marks the open page', async ({ page }) => {
  await signedIn(page);
  await page.goto('/guidebook');
  const entries = page.locator('.guidebook__entry');
  await entries.nth(1).click();
  await page.mouse.move(0, 0);
  const current = page.locator('.guidebook__entry[aria-current="page"]');
  await expect(current).toHaveCount(1);
  expect(await background(current)).toBe(await highlight(page));
});

test('the chat marks which letters you type in', async ({ page }) => {
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } }),
  );
  await signedIn(page, [], [], {
    lesson: 8,
    done: true,
    guest: true,
    ranks: ['guest'],
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  const toggle = page.locator('.arabic__chat-mode button');
  await expect(toggle).toHaveCount(2);
  const on = page.locator('.arabic__chat-mode button[aria-pressed="true"]');
  const off = page.locator('.arabic__chat-mode button[aria-pressed="false"]');
  expect(await background(on)).not.toBe(await background(off));
});

test('the echo well’s ladder marks the pairs done', async ({ page }) => {
  const word = (n: number, arabic: string, latin: string) => {
    const row = pathWord(n, arabic, `word ${n}`);
    return { ...row, data: { ...row.data, pronunciation: latin } };
  };
  const rows = [word(1, 'حسك', 'ɧask'), word(2, 'هسك', 'hask')];
  await signedIn(page, [], [], { lesson: 2, echo: { heard: ['hah-heh'], streak: 0 } }, rows);
  await page.goto('/caravanserai?open=echo');
  const rungs = page.getByRole('list', { name: 'The pairs' }).getByRole('listitem');
  const done = page.locator('.echo__ladder li.is-heard');
  await expect(done).toHaveCount(1);
  expect(await background(done)).not.toBe(await background(rungs.last()));
});
