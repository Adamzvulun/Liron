import type { BrowserContext, Page } from '@playwright/test';
import { FURNITURE_PIECES, STARTER } from '../../src/core/home/layout.ts';
import { aMoment, hangs, lift, pointOn } from './decorating.ts';
import { expect, test } from './fixtures.ts';
import { fakeSession, signedIn, type Extras } from './fake-supabase.ts';

// "Unlock everything" shows the keeper sample friends and challenges (#1216), and every piece of
// furniture and the roof (#1249).
const SAMPLE = '5a3b1e00-0000-0000-0000-';

const keeper = async (page: Page, listed: boolean, extras?: Extras, updates?: unknown[]) => {
  await signedIn(page, updates, [], null, [], extras);
  await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: listed }));
  await page.route('**/rest/v1/rpc/admin_listed', (route) => route.fulfill({ json: listed }));
  /** Every request that named a sample: there must be none. */
  const leaked: string[] = [];
  page.on('request', (r) => {
    if (`${r.url()} ${r.postData() ?? ''}`.includes(SAMPLE) && r.url().includes(':54321'))
      leaked.push(r.url());
  });
  return leaked;
};

const testTab = async (page: Page) => {
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Tools' }).click();
};

const unlock = async (page: Page) => {
  await testTab(page);
  await page.getByRole('button', { name: 'Unlock everything' }).click();
  await expect(
    page.getByText(/Sample friends, challenges, achievements, titles.*gear.*will show too/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'for you only' })).toBeVisible();
};

const emptyArena = (page: Page) =>
  page.getByText('Add a friend first: send them your friend code, or type in theirs.');

test('a keeper with no friends unlocks everything, finds the Arena full, and empties it again', async ({
  page,
}) => {
  const leaked = await keeper(page, true);
  await page.goto('/arena');
  await expect(emptyArena(page)).toBeVisible();

  await unlock(page);
  await page.goto('/arena');
  const forYou = page.getByRole('region', { name: 'For you' });
  await expect(forYou).toContainText('Sample Basma challenges you to a callsign rush: 18');
  await expect(forYou).toContainText('Sample Omar challenges you to a Codebook round: 9');
  await expect(page.getByRole('region', { name: 'Yours' })).toContainText(
    'You challenged Sample Lina',
  );
  const done = page.getByRole('region', { name: 'Done' });
  await expect(done).toContainText('That was your best yet.');
  await expect(done).toContainText('Sample Omar let it go.');
  await expect(done).toContainText('no answer in time.');
  await forYou.getByRole('button', { name: 'Let it go' }).first().click();
  await expect(done).toContainText('Sample Basma’s rush challenge to you: you let it go.');

  await page.goto('/house#fellowship');
  await expect(page.getByRole('list', { name: 'Your friends' })).toContainText('Sample Basma');
  await expect(page.getByText('it isn’t in your wardrobe')).toBeVisible();
  await page.goto('/notice-board');
  for (const name of ['Together this week', 'This week’s league'])
    await expect(page.getByRole('region', { name })).toContainText('no gold is paid for it');
  await expect(page.getByText(/top 3 earn/)).toHaveCount(0);
  await expect(page.getByText(/Everyone who helps gets/)).toHaveCount(0);
  await page.goto('/house#fellowship');
  await page.getByRole('link', { name: 'Visit Sample Basma’s house' }).click();
  await expect(page.getByRole('heading', { name: 'Sample Basma’s house' })).toBeVisible();
  await button(page, 'In this room').click();
  await button(page, 'Letterbox: leave a note').click();
  const letterbox = page.getByRole('dialog', { name: 'Sample Basma’s letterbox' });
  await expect(letterbox).toContainText(
    'Sample Basma is only a sample, so nothing you leave here is sent.',
  );
  await letterbox.getByRole('button', { name: /The tea is very hot/ }).click();
  await expect(letterbox.getByRole('status')).toHaveText(
    'Sample Basma is only a sample, so nothing was sent.',
  );
  await letterbox.getByRole('button', { name: 'Back to the room' }).click();
  await button(page, 'Letterbox: leave a note').click();
  await expect(letterbox.getByRole('status')).toHaveText(
    'Sample Basma is only a sample, so nothing was sent.',
  );

  await testTab(page);
  await page.getByRole('button', { name: 'Take the samples away' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'the samples are gone' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unlock everything' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Take the samples away' })).toHaveCount(0);
  await page.goto('/arena');
  await expect(emptyArena(page)).toBeVisible();
  expect(leaked).toEqual([]);
});

test('an ordinary player who sets the flags by hand gets no sample friends, gear, title or furniture', async ({
  page,
}) => {
  await keeper(page, false, { gems: 2 });
  await page.addInitScript((id) => {
    const tried = JSON.stringify({ gear: { head: 'tarboosh' }, title: 'the Quick-Eared' });
    for (const account of [id, 'the-keeper']) {
      localStorage.setItem(`waymark:samples:${account}`, '1');
      localStorage.setItem(`waymark:samples:${account}:tried`, tried);
    }
  }, fakeSession().user.id);
  const asked = page.waitForResponse('**/rest/v1/rpc/admin_listed');
  await page.goto('/arena');
  await asked;
  await expect(emptyArena(page)).toBeVisible();
  await page.goto('/house#fellowship');
  await expect(page.getByText(/No friends here yet/)).toBeVisible();
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await page.goto('/');
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('radio', { name: 'Traveler’s tunic' })).toBeChecked();
  await expect(page.getByRole('radio', { name: /tarboosh/ })).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.hud__title')).toHaveText('Wanderer');
  await page.goto('/house');
  await page.getByRole('button', { name: 'The roof…' }).click();
  await expect(page.getByRole('group', { name: 'Open the roof' })).toContainText(
    'It opens for 15 gems, once; you have 2.',
  );
  await expect(page.getByRole('button', { name: /^Up to the roof\b/ })).toHaveCount(0);
  await page.goto('/house?view=corner');
  await decorate(page);
  await expect(tray(page)).toContainText('Everything you own is in the room.');
  await expect(page.getByText(/Sample/)).toHaveCount(0);
});

test('a keeper tries on sample gear and a sample title, and none of it is ever sent', async ({
  page,
}) => {
  const updates: unknown[] = [];
  await keeper(page, true, { earned: ['first-light'], owned: ['cloak'] }, updates);
  /** Every body sent to the server that could carry a look or a title. */
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes(':54321') && r.method() !== 'GET')
      sent.push(`${r.url()} ${r.postData() ?? ''}`);
  });
  await unlock(page);

  await page.goto('/house#wardrobe');
  const tarboosh = page.locator('label', { hasText: 'Red tarboosh' });
  await expect(tarboosh).toContainText('Sample');
  await expect(page.locator('label', { hasText: 'Merchant cloak' })).not.toContainText('Sample');
  await expect(page.getByText(/still to find/)).toHaveCount(0);
  await tarboosh.click();
  await page.locator('label[title="Rose dye"]').click();
  await page.locator('label', { hasText: 'Merchant cloak' }).click();
  await page.getByRole('button', { name: 'Save my look' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Saved. Samples aren’t sent, so friends don’t see them.' }),
  ).toBeVisible();
  expect(updates).toEqual([
    { avatar: expect.objectContaining({ gear: { torso: 'tunic', back: 'cloak' } }) },
  ]);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Red tarboosh Sample' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Rose dye Sample' })).toBeChecked();

  // A change of hash alone doesn't turn the house to another panel: leave it first.
  await page.goto('/');
  await page.goto('/house#trophies');
  const wall = page.getByRole('region', { name: 'Achievements' });
  await expect(wall.getByText('1 of 25 earned. The other 24 are shown as samples.')).toBeVisible();
  await expect(wall.getByRole('listitem').filter({ hasText: 'Overspeed' })).toContainText(
    'Sample: not earned yet',
  );
  await wall.locator('label', { hasText: 'the Quick-Eared (Sample)' }).click();
  await expect(wall.getByRole('radio', { name: 'the Quick-Eared (Sample)' })).toBeChecked();
  await page.reload();
  await expect(wall.getByRole('radio', { name: 'the Quick-Eared (Sample)' })).toBeChecked();
  await page.goto('/');
  const title = page.locator('.hud__title');
  await expect(title).toHaveText('the Quick-Eared (Sample)');
  // The mark makes the line longer: the level stays on a phone’s screen.
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('.hud__level')).toBeInViewport({ ratio: 1 });

  // Taken away from the keeper's room, over the square: everything goes back at once.
  await page.getByRole('button', { name: /keeper’s room/i }).click();
  await page.getByRole('tab', { name: 'Tools' }).click();
  await page.getByRole('button', { name: 'Take the samples away' }).click();
  await page.getByRole('button', { name: 'Close the keeper’s room' }).click();
  await expect(title).toHaveText('Wanderer');
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('radio', { name: 'Red tarboosh' })).toHaveCount(0);
  await expect(page.getByText(/^Sample$/)).toHaveCount(0);
  expect(sent.filter((s) => /tarboosh|rose-dye|Quick-Eared|set_title/.test(s))).toEqual([]);
});

// ---- Furniture and the roof (#1249) ----

/**
 * The samples on from the first page load, as the button leaves them (the first journey presses
 * it). Once per tab, so a later load doesn’t switch them back on after they were taken away.
 */
const switchOn = (page: Page) =>
  page.addInitScript((id) => {
    if (sessionStorage.getItem('switched')) return;
    sessionStorage.setItem('switched', '1');
    localStorage.setItem(`waymark:samples:${id}`, '1');
  }, fakeSession().user.id);

/** A real piece’s button in Decorate’s tray. */
const offered = (name: string) => `Pick up the ${name}`;
/** A sample’s: the same words, marked as the Wardrobe marks gear. */
const sampled = (name: string) => new RegExp(`^Pick up the ${name}\\W+Sample\\)?$`);

/** Every body the page sends to the server. */
const sends = (page: Page) => {
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes(':54321') && r.method() !== 'GET')
      sent.push(`${r.url()} ${r.postData() ?? ''}`);
  });
  return sent;
};
/** The furniture not really owned that was named to the server: there must be none. */
const unowned = (sent: string[], owned: string[]) =>
  FURNITURE_PIECES.filter(
    (d) => !owned.includes(d.id) && sent.some((s) => s.includes(`"${d.id}"`)),
  ).map((d) => d.id);

const tray = (page: Page) => page.getByRole('region', { name: 'Decorate' });
const said = (page: Page) => tray(page).getByRole('status');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

const decorate = async (page: Page) => {
  await button(page, 'Decorate').click();
  await expect(tray(page)).toBeVisible();
};
const pickUp = (page: Page, name: string) =>
  tray(page)
    .getByRole('button', { name: new RegExp(`^Pick up the ${name}\\b`) })
    .click();
const isDown = (page: Page, name: string) =>
  expect(said(page)).toHaveText(new RegExp(`^Set down the ${name}\\b`));
const isHeld = (page: Page, name: string) =>
  expect(said(page)).toHaveText(new RegExp(`^Holding the ${name}\\b`));

const inScene = (page: Page, id: string) =>
  page.locator(`.corner__scene image[data-piece="${id}"]`);
const diamond = (page: Page, col: number, row: number) =>
  page.locator(`[data-cell="${col},${row}"]`);
const tapCell = (page: Page, col: number, row: number) => diamond(page, col, row).click();
const wallPlace = (page: Page, slot: number) => page.locator(`[data-slot="${slot}"]`);
/** From the tray to a square of the floor. */
const place = async (page: Page, name: string, col: number, row: number) => {
  await pickUp(page, name);
  await tapCell(page, col, row);
  await isDown(page, name);
};
/** Done, over once the room is walked in again. */
const done = async (page: Page) => {
  await button(page, 'Done').click();
  await expect(button(page, 'Decorate')).toBeVisible();
};

/** Takes the samples away in a second tab, which leaves the first one as it is. */
const takeAwayElsewhere = async (context: BrowserContext) => {
  const other = await context.newPage();
  await keeper(other, true);
  await testTab(other);
  await other.getByRole('button', { name: 'Take the samples away' }).click();
  await expect(other.getByRole('status').filter({ hasText: 'the samples are gone' })).toBeVisible();
  await other.close();
};

test('a keeper places, turns and stores sample furniture; the room keeps it, the server never gets it', async ({
  page,
  isMobile,
}) => {
  const owned = ['home-plant'];
  const extras: Extras = { owned };
  await keeper(page, true, extras);
  const sent = sends(page);
  await testTab(page);
  await page.getByRole('button', { name: 'Unlock everything' }).click();
  // The question says all that will show.
  const asked = page.getByText(/will show too/);
  await expect(asked).toContainText(/furniture/i);
  await expect(asked).toContainText(/roof/i);
  await page.getByRole('button', { name: 'Yes, do it' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'for you only' })).toBeVisible();

  await page.goto('/house');
  await decorate(page);
  await test.step('the tray has every piece: the real one plain, the rest marked Sample', async () => {
    for (const d of FURNITURE_PIECES)
      await expect(
        tray(page).getByRole('button', {
          name: owned.includes(d.id) ? offered(d.name) : sampled(d.name),
          exact: true,
        }),
      ).toBeVisible();
    await expect(tray(page).getByRole('button', { name: /^Pick up/ })).toHaveCount(
      FURNITURE_PIECES.length,
    );
  });
  await test.step('on a narrow phone the marked pieces still fit', async () => {
    const was = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 700 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
      .toBeLessThanOrEqual(0);
    const outside = await tray(page)
      .getByRole('button', { name: /^Pick up/ })
      .evaluateAll((all) =>
        all
          .filter((b) => {
            const { left, right, width } = b.getBoundingClientRect();
            return !width || left < 0 || right > 320;
          })
          .map((b) => b.textContent),
      );
    expect(outside).toEqual([]);
    if (was) await page.setViewportSize(was);
  });

  // A real change, to be saved as chosen: the travel chest moves.
  await tapCell(page, 9, 4);
  // The square beside it, this soon, would be a double tap’s second.
  await aMoment(page);
  await tapCell(page, 8, 4);
  await isDown(page, 'travel chest');
  // The real plant stands on a sample rug.
  await place(page, 'kilim', 5, 1);
  await place(page, 'plant', 5, 1);
  await place(page, 'cushion', 4, 4);
  await test.step('a sample turns', async () => {
    await place(page, 'window seat', 5, 8);
    await aMoment(page);
    await tapCell(page, 5, 8);
    await isHeld(page, 'window seat');
    await page.getByRole('button', { name: /^Turn the window seat\b/ }).click();
    await expect(said(page)).toContainText('facing the wall');
    await tapCell(page, 5, 8);
    await isDown(page, 'window seat');
  });
  await test.step('a sample is put away, and is a sample still', async () => {
    await place(page, 'bench', 5, 3);
    await aMoment(page);
    await tapCell(page, 5, 3);
    await page.getByRole('button', { name: /^Store the bench\b/ }).click();
    await expect(tray(page).getByRole('button', { name: sampled('bench') })).toBeVisible();
  });
  await test.step('a sample hangs where a real picture did', async () => {
    await lift(page, isMobile, STARTER, 'home:picture');
    await page.getByRole('button', { name: /^Store the picture\b/ }).click();
    await pickUp(page, 'clock');
    await wallPlace(page, 0).click();
    await isDown(page, 'clock');
  });

  // A save that fails says so, and keeps what was set out.
  await page.route(
    '**/rest/v1/rpc/save_home',
    (route) => route.fulfill({ status: 500, json: { message: 'boom' } }),
    { times: 1 },
  );
  await button(page, 'Done').click();
  await expect(said(page)).toHaveText('Couldn’t save your room. Try again in a moment.');
  const saving = page.waitForRequest('**/rpc/save_home');
  await done(page);
  const { p_layout } = (await saving).postDataJSON() as {
    p_layout: { pieces: { id: string }[] };
  };
  expect(p_layout.pieces).toContainEqual({ id: 'home:chest', at: [8, 3], facing: 'right' });
  expect(p_layout.pieces).toContainEqual(expect.objectContaining({ id: 'home-plant', at: [5, 1] }));
  expect(p_layout.pieces.map((p) => p.id)).not.toContain('home:picture');

  const shows = async () => {
    await expect(inScene(page, 'home-cushion')).toBeVisible();
    await expect(inScene(page, 'home-window-seat')).toBeVisible();
    await expect(inScene(page, 'home-bench')).toHaveCount(0);
    await hangs(page, 'home-clock', 0);
    const hung = { ...STARTER, pieces: [{ id: 'home-clock', slot: 0 }] };
    await page.mouse.click(...(await pointOn(page, isMobile, hung, 'home-clock')));
    await expect(
      page.getByRole('status').filter({ hasText: 'It ticks a little slow.' }),
    ).toBeVisible();
  };
  await shows();
  await page.reload();
  await shows();
  // Where they were put, too.
  await decorate(page);
  await tapCell(page, 4, 4);
  await isHeld(page, 'cushion');
  expect(unowned(sent, owned)).toEqual([]);
});

test('Decorate left open drops sample furniture taken away in another tab, keeping the real change', async ({
  page,
  context,
}) => {
  const owned = ['home-bench'];
  await keeper(page, true, { owned });
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house');
  await decorate(page);
  await place(page, 'cushion', 4, 4);
  await done(page);
  await decorate(page);
  await place(page, 'chair', 7, 2);
  await place(page, 'bench', 5, 1); // real, not saved yet
  // A saved sample in hand: putting it back must not bring it back.
  await tapCell(page, 4, 4);
  await isHeld(page, 'cushion');

  await takeAwayElsewhere(context);
  await expect(page.getByRole('button', { name: /^Store the cushion\b/ })).toHaveCount(0);
  await expect(
    tray(page).getByRole('button', { name: /^Pick up the (chair|cushion)\b/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  const saving = page.waitForRequest('**/rpc/save_home');
  await done(page);
  const { p_layout } = (await saving).postDataJSON() as {
    p_layout: { pieces: { id: string }[] };
  };
  expect(p_layout.pieces).toContainEqual(expect.objectContaining({ id: 'home-bench', at: [4, 1] }));
  await expect(inScene(page, 'home-bench')).toBeVisible();
  await expect(inScene(page, 'home-chair')).toHaveCount(0);
  await expect(inScene(page, 'home-cushion')).toHaveCount(0);
  expect(unowned(sent, owned)).toEqual([]);
});

test('samples taken away mid-round never send a wallpaper you didn’t choose', async ({
  page,
  context,
}) => {
  await keeper(page, true, {
    home: { ...STARTER, wallpaper: 'sea-wash' },
    owned: ['wallpaper-sea-wash', 'home-bench'],
  });
  await switchOn(page);
  await page.goto('/house');
  await decorate(page);
  await page.getByLabel('Wallpaper').selectOption('zellige');
  await done(page);
  await decorate(page);
  // The room is read again, slowly.
  let answer = () => {};
  const slow = new Promise<void>((go) => (answer = go));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await slow;
    await route.fallback();
  });
  await takeAwayElsewhere(context);
  await expect(page.getByLabel('Wallpaper').locator('option', { hasText: 'Sample' })).toHaveCount(
    0,
  );
  await place(page, 'bench', 4, 2);
  const sent = sends(page);
  await button(page, 'Done').click();
  await expect(said(page)).toHaveText(
    'Your room hasn’t loaded yet. Try Done again in a moment, or press Cancel and reload the page.',
  );
  expect(sent.filter((s) => s.includes('save_home'))).toEqual([]);

  const read = page.waitForResponse('**/rest/v1/rpc/my_home');
  answer();
  await (await read).finished();
  await expect(page.getByLabel('Wallpaper')).toHaveValue('sea-wash');
  const req = page.waitForRequest('**/rpc/save_home');
  await done(page);
  expect(((await req).postDataJSON() as { p_layout: unknown }).p_layout).toMatchObject({
    wallpaper: 'sea-wash',
  });
});
