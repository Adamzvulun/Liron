import type { Browser, BrowserContext, Locator, Page, Route } from '@playwright/test';
import { FURNITURE_PIECES, ROOF_STARTER, STARTER } from '../../src/core/home/layout.ts';
import { hangs, lift, pointOn } from './decorating.ts';
import { wireRelay } from './fake-realtime.ts';
import { expect, test } from './fixtures.ts';
import { fakeSession, friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { overFigure, roundTheRoof, SMALL_PHONES } from './over-figure.ts';
import { fromTheSquare } from './opening.ts';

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

test('an ordinary player who sets the flag by hand sees no samples', async ({ page }) => {
  await keeper(page, false);
  await page.addInitScript(
    (id) => localStorage.setItem(`waymark:samples:${id}`, '1'),
    fakeSession().user.id,
  );
  const asked = page.waitForResponse('**/rest/v1/rpc/admin_listed');
  await page.goto('/arena');
  await asked;
  await expect(emptyArena(page)).toBeVisible();
  await page.goto('/house#fellowship');
  await expect(page.getByText(/No friends here yet/)).toBeVisible();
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

for (const saved of [true, false]) {
  test(`a Wardrobe left open drops ${saved ? 'saved' : 'unsaved'} samples taken away in another tab`, async ({
    page,
    context,
  }) => {
    const updates: unknown[] = [];
    const extras: Extras = { owned: ['cloak'] };
    await keeper(page, true, extras, updates);
    await unlock(page);
    await page.goto('/house#wardrobe');
    await page.locator('label', { hasText: 'Merchant cloak' }).click();
    await page.locator('label', { hasText: 'Red tarboosh' }).click();
    await page.locator('label[title="Rose dye"]').click();
    await page.locator('label', { hasText: 'Map scroll' }).click();
    const save = page.getByRole('button', { name: 'Save my look' });
    if (saved) {
      await save.click();
      await expect(page.getByRole('status').filter({ hasText: 'Samples aren’t' })).toBeVisible();
      // The fake database doesn't keep a look: hand it back what was sent.
      extras.avatar = (updates[0] as { avatar: unknown }).avatar;
    }

    const other = await context.newPage();
    await keeper(other, true);
    await other.goto('/admin');
    await other.getByRole('tab', { name: 'Tools' }).click();
    await other.getByRole('button', { name: 'Take the samples away' }).click();
    await other.close();

    await expect(page.getByText(/^Sample$/)).toHaveCount(0);
    for (const name of ['Plain', 'Teal (undyed)'])
      await expect(page.getByRole('radio', { name }).last()).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Teal (undyed)' })).toBeChecked();
    for (const slot of ['head', 'hand'])
      await expect(page.locator(`input[name="gear-${slot}"]`).first()).toBeChecked();
    // A real choice not yet saved is still there.
    await expect(page.getByRole('radio', { name: 'Merchant cloak' })).toBeChecked();
    await expect(page.getByText('The city sees your new look.')).toHaveCount(0);
    if (saved) await expect(save).toBeDisabled();
    else {
      await save.click();
      await expect(page.getByText('The city sees your new look.')).toBeVisible();
      expect(updates).toEqual([
        { avatar: expect.objectContaining({ gear: { torso: 'tunic', back: 'cloak' } }) },
      ]);
    }
  });
}

test('an ordinary player on the keeper’s browser gets no sample gear or title', async ({
  page,
}) => {
  await keeper(page, false);
  await page.addInitScript((id) => {
    const tried = JSON.stringify({ gear: { head: 'tarboosh' }, title: 'the Quick-Eared' });
    for (const account of [id, 'the-keeper']) {
      localStorage.setItem(`waymark:samples:${account}`, '1');
      localStorage.setItem(`waymark:samples:${account}:tried`, tried);
    }
  }, fakeSession().user.id);
  await page.goto('/house#wardrobe');
  await expect(page.getByRole('radio', { name: 'Traveler’s tunic' })).toBeChecked();
  await expect(page.getByRole('radio', { name: /tarboosh/ })).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await page.goto('/');
  await expect(page.locator('.hud__title')).toHaveText('Wanderer');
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

const switchAgain = (page: Page) =>
  page.evaluate((id) => localStorage.setItem(`waymark:samples:${id}`, '2'), fakeSession().user.id);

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
const inThisRoom = (page: Page) => page.getByRole('navigation', { name: 'In this room' });
const thing = (page: Page, name: string) =>
  inThisRoom(page).getByRole('button', { name: new RegExp(`^${name}:`) });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const roofRoom = (page: Page) => page.getByRole('group', { name: /^Your roof/ });
const cozyLine = (page: Page) => page.locator('.room-cozy__line');
const roofNote = (page: Page) =>
  tray(page).getByText(
    'This roof is a sample. What you set out here stays on this device, and friends don’t see it.',
  );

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
  await tapCell(page, 8, 4);
  await isDown(page, 'travel chest');
  // The real plant stands on a sample rug.
  await place(page, 'kilim', 5, 1);
  await place(page, 'plant', 5, 1);
  await place(page, 'cushion', 4, 4);
  await test.step('a sample turns', async () => {
    await place(page, 'window seat', 5, 8);
    await tapCell(page, 5, 8);
    await isHeld(page, 'window seat');
    await page.getByRole('button', { name: /^Turn the window seat\b/ }).click();
    await expect(said(page)).toContainText('facing the wall');
    await tapCell(page, 5, 8);
    await isDown(page, 'window seat');
  });
  await test.step('a sample is put away, and is a sample still', async () => {
    await place(page, 'bench', 5, 3);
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

test('sample furniture is the keeper’s own to see, and goes with the samples, in an open tab too', async ({
  page,
  context,
  browser,
}) => {
  const owned = ['home-bench'];
  const extras: Extras = { owned, gold: 500 };
  await keeper(page, true, extras);
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house');
  await decorate(page);
  await place(page, 'bench', 5, 1);
  await place(page, 'chair', 4, 4);
  await place(page, 'cushion', 7, 4);
  await done(page);
  await expect(inScene(page, 'home-chair')).toBeVisible();

  await test.step('a friend sees the real room: what the server got', async () => {
    const elsewhere = await browser.newContext();
    const friend = await elsewhere.newPage();
    const adam = fakeSession().user.id;
    await signedIn(friend, [], [], null, [], {
      me: { id: '00000000-0000-0000-0000-0000000000b2', name: 'Basma' },
      fellowship: { friends: [friendCard(adam, 'Adam')], homes: { [adam]: extras.home } },
    });
    await friend.goto(`/house/visit/${adam}`);
    await button(friend, 'In this room').click();
    await expect(thing(friend, 'Bench')).toBeVisible();
    await expect(thing(friend, 'Chair')).toHaveCount(0);
    await expect(thing(friend, 'Cushion')).toHaveCount(0);
    await elsewhere.close();
  });
  await test.step('the Market still sells the chair: a sample isn’t owned', async () => {
    await page.goto('/market');
    const wares = page.getByRole('region', { name: 'Today’s wares' });
    await expect(wares.getByRole('button', { name: 'Buy Chair for 60 gold' })).toBeEnabled();
    await expect(wares.getByRole('button', { name: /Buy Scholar.s robe for 180/ })).toBeVisible();
    await expect(wares.getByText(/Sample/)).toHaveCount(0);
  });
  await test.step('the corner view’s old address shows the same room', async () => {
    await page.goto('/house?view=corner');
    await expect(page.locator('.corner__scene image[data-piece="home-chair"]')).toBeVisible();
  });
  await test.step('no longer a keeper, the same browser shows the real room', async () => {
    const no = (route: Route) => route.fulfill({ json: false });
    await page.route('**/rest/v1/rpc/admin_listed', no);
    const answered = page.waitForResponse('**/rest/v1/rpc/admin_listed');
    await page.goto('/house');
    await answered;
    await expect(inScene(page, 'home-bench')).toBeVisible();
    await expect(inScene(page, 'home-chair')).toHaveCount(0);
    await decorate(page);
    await expect(tray(page)).toContainText('Everything you own is in the room.');
    await expect(page.getByText(/Sample/)).toHaveCount(0);
    await page.unroute('**/rest/v1/rpc/admin_listed', no);
  });

  await page.goto('/house');
  await expect(inScene(page, 'home-chair')).toBeVisible();
  await takeAwayElsewhere(context);
  // The tab left open, without a reload.
  await expect(inScene(page, 'home-chair')).toHaveCount(0);
  await expect(inScene(page, 'home-cushion')).toHaveCount(0);
  await expect(inScene(page, 'home-bench')).toBeVisible();
  await decorate(page);
  await expect(tray(page)).toContainText('Everything you own is in the room.');
  await expect(page.getByText(/Sample/)).toHaveCount(0);

  // Unlocked again: a fresh start, the real room with the samples in the tray.
  await switchAgain(page);
  await page.goto('/house');
  await decorate(page);
  await expect(tray(page).getByRole('button', { name: sampled('chair') })).toBeVisible();
  await expect(tray(page).getByRole('button', { name: sampled('cushion') })).toBeVisible();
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

test('a sample wallpaper is marked, stays at home, counts for nothing and goes', async ({
  page,
  context,
}) => {
  const owned = ['floor-terracotta'];
  await keeper(page, true, { owned });
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house');
  const cozy = page.locator('.room-cozy__line');
  const before = await cozy.innerText();
  await decorate(page);
  const wallpaper = tray(page).getByLabel('Wallpaper');
  await expect(wallpaper.locator('option[value="zellige"]')).toHaveText(/\(Sample\)$/);
  await expect(tray(page).getByLabel('Floor').locator('option[value="terracotta"]')).not.toHaveText(
    /Sample/,
  );
  await wallpaper.selectOption('zellige');
  await done(page);
  await expect(cozy).toHaveText(before, { useInnerText: true });

  await decorate(page);
  await expect(wallpaper).toHaveValue('zellige');
  await takeAwayElsewhere(context);
  await expect(wallpaper).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  const saving = page.waitForRequest('**/rpc/save_home');
  await done(page);
  expect((await saving).postDataJSON()).toMatchObject({ p_layout: { wallpaper: 'plaster' } });
  expect(sent.filter((s) => s.includes('"zellige"'))).toEqual([]);
});

test('two quick saves on a slow network end with the last, and name no sample', async ({
  page,
}) => {
  const owned = ['home-bench'];
  await keeper(page, true, { owned });
  // A server that takes each save as it arrives, and is slow to answer the first.
  let kept: unknown = null;
  const saves: string[] = [];
  let answer = () => {};
  const slow = new Promise<void>((go) => (answer = go));
  await page.route('**/rest/v1/rpc/save_home', async (route) => {
    kept = (route.request().postDataJSON() as { p_layout: unknown }).p_layout;
    if (saves.push(route.request().postData() ?? '') === 1) await slow;
    await route.fulfill({ json: null });
  });
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    (route.request().postDataJSON() as { p_room?: string }).p_room === 'roof'
      ? route.fallback()
      : route.fulfill({ json: kept }),
  );
  await switchOn(page);
  await page.goto('/house');
  await decorate(page);
  await place(page, 'cushion', 4, 4);
  await place(page, 'bench', 5, 1);
  await button(page, 'Done').click();
  await expect.poll(() => saves.length).toBe(1);

  // Out and back while it is still on its way: the room waits for it, then another change.
  const out = page.getByRole('link', { name: /Back to the square/ });
  await out.click();
  // Still saving, so the first press says so; by key the second, or it's a double tap's (#1387).
  await expect(page.locator('.deco__say')).toContainText('is still being saved');
  await out.press('Enter');
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  await expect(button(page, 'Decorate')).toHaveCount(0);
  answer();
  await decorate(page);
  await tapCell(page, 4, 4);
  await isHeld(page, 'cushion');
  await tapCell(page, 7, 1);
  await isDown(page, 'cushion');
  await tapCell(page, 5, 1);
  await isHeld(page, 'bench');
  await tapCell(page, 5, 4);
  await isDown(page, 'bench');
  await done(page);
  await expect.poll(() => saves.length).toBe(2);

  await page.reload();
  await decorate(page);
  await tapCell(page, 7, 1);
  await isHeld(page, 'cushion');
  await button(page, 'Put it back').click();
  await tapCell(page, 5, 4);
  await isHeld(page, 'bench');
  expect(unowned(saves, owned)).toEqual([]);
});

test('a keeper climbs to a sample roof without paying, and it goes with the samples', async ({
  page,
  context,
}) => {
  const owned = ['home-plant'];
  // Too few gems to open a roof.
  const extras: Extras = { owned, gems: 2 };
  await keeper(page, true, extras);
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house');
  await page.getByRole('button', { name: /^Up to the roof\b/ }).click();
  await expect(roofRoom(page)).toBeVisible();
  await expect(page.getByText(/\bSample\b/).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'The roof…' })).toHaveCount(0);
  await expect(page.getByText(/15 gems/)).toHaveCount(0);

  // In place of the coziness line: nothing set out up there counts.
  await expect(cozyLine(page)).toHaveText(
    'Sample roof. It isn’t open yet: what you set out here stays on this device.',
  );

  await decorate(page);
  await expect(roofNote(page)).toBeVisible();
  await expect(tray(page).getByRole('button', { name: sampled('bench') })).toBeVisible();
  await expect(button(page, offered('plant'))).toBeVisible();
  await expect(button(page, offered('travel chest'))).toHaveCount(0);
  await place(page, 'bench', 5, 2);
  await place(page, 'plant', 8, 2); // the real one
  await done(page);
  await expect(roofRoom(page)).toBeVisible();
  await page.goto('/house#roof');
  await page.reload();
  await expect(roofRoom(page)).toBeVisible();
  await expect(inScene(page, 'home-bench')).toBeVisible();
  // A piece stands in one room at a time, a sample too.
  await page.getByRole('button', { name: 'Down to your room' }).click();
  await decorate(page);
  await expect(tray(page).getByRole('button', { name: sampled('chair') })).toBeVisible();
  await expect(
    tray(page).getByRole('button', { name: /^Pick up the (bench|plant)\b/ }),
  ).toHaveCount(0);
  await button(page, 'Cancel').click();

  // Taken away while the sample roof is being decorated, with a sample in hand.
  await page.getByRole('button', { name: /^Up to the roof\b/ }).click();
  await decorate(page);
  await tapCell(page, 5, 2);
  await isHeld(page, 'bench');
  await takeAwayElsewhere(context);
  await expect(page.getByRole('button', { name: 'The roof…' })).toBeVisible();
  await expect(roofRoom(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Up to the roof\b/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'The roof…' }).click();
  await expect(page.getByRole('group', { name: 'Open the roof' })).toContainText(
    'It opens for 15 gems, once; you have 2.',
  );
  // The real plant is not lost with the roof it stood on.
  await decorate(page);
  await expect(button(page, offered('plant'))).toBeVisible();
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await done(page);
  expect(sent.filter((s) => /open_roof|buy_item|save_home.*"p_room":"roof"/.test(s))).toEqual([]);
  expect(unowned(sent, owned)).toEqual([]);
});

test('on a roof the keeper really has, only the real pieces are saved', async ({ page }) => {
  const owned = ['home-plant'];
  const extras: Extras = { owned, roof: ROOF_STARTER };
  await keeper(page, true, extras);
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house#roof');
  await expect(roofRoom(page)).toBeVisible();
  // It is theirs: nothing marks it.
  await expect(page.getByText(/\bSample\b/)).toHaveCount(0);
  await decorate(page);
  await expect(tray(page).getByText(/What’s marked “Sample”/)).toBeVisible();
  await expect(roofNote(page)).toHaveCount(0);
  await place(page, 'bench', 5, 2);
  await place(page, 'plant', 8, 2);
  const saving = page.waitForRequest('**/rpc/save_home');
  await done(page);
  const body = (await saving).postDataJSON() as {
    p_room: string;
    p_layout: { pieces: { id: string }[] };
  };
  expect(body.p_room).toBe('roof');
  expect(body.p_layout.pieces.map((p) => p.id)).toEqual(['home-plant']);
  await page.reload();
  await expect(inScene(page, 'home-bench')).toBeVisible();
  expect(unowned(sent, owned)).toEqual([]);
});

test('sample furniture is tried out and goes, and Done saves only the real piece', async ({
  page,
  context,
}) => {
  const owned = ['home-chair'];
  await keeper(page, true, { owned });
  const sent = sends(page);
  await switchOn(page);
  await page.goto('/house?view=corner');
  await decorate(page);
  await expect(button(page, offered('chair'))).toBeVisible();
  for (const name of ['plant', 'bench', 'clock', 'kilim'])
    await expect(tray(page).getByRole('button', { name: sampled(name) })).toBeVisible();
  await place(page, 'plant', 5, 7);
  await place(page, 'window seat', 5, 8);
  await diamond(page, 5, 8).click();
  await page.getByRole('button', { name: /^Turn the window seat\b/ }).click();
  await expect(said(page)).toContainText('facing the wall');
  await diamond(page, 5, 8).click();
  await isDown(page, 'window seat');
  await place(page, 'bench', 9, 7);
  await diamond(page, 9, 7).click();
  await page.getByRole('button', { name: /^Store the bench\b/ }).click();
  await expect(tray(page).getByRole('button', { name: sampled('bench') })).toBeVisible();
  await place(page, 'chair', 8, 6);
  const reads = () => sent.filter((s) => s.includes('my_home')).length;
  const before = reads();
  await done(page);
  await expect(inScene(page, 'home-plant')).toBeVisible();
  // Read again after a round with samples, so one taken away meanwhile isn't put back.
  await expect.poll(reads).toBeGreaterThan(before);

  // The room kept on screen, in a tab left open.
  await takeAwayElsewhere(context);
  await expect(inScene(page, 'home-plant')).toHaveCount(0);
  await expect(inScene(page, 'home-window-seat')).toHaveCount(0);

  // And in the middle of Decorate, with one set out and one in hand.
  await switchAgain(page);
  await page.goto('/house?view=corner');
  await decorate(page);
  await place(page, 'plant', 5, 7);
  // The real chair, down since the first Done, moves.
  await tapCell(page, 8, 6);
  await isHeld(page, 'chair');
  await tapCell(page, 9, 6);
  await isDown(page, 'chair');
  await pickUp(page, 'cushion');
  await isHeld(page, 'cushion');
  await takeAwayElsewhere(context);
  await expect(inScene(page, 'home-plant')).toHaveCount(0);
  await expect(inScene(page, 'home-chair')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Put it back' })).toHaveCount(0);
  await expect(
    tray(page).getByRole('button', { name: /^Pick up the (plant|cushion)\b/ }),
  ).toHaveCount(0);
  await expect(page.getByText(/Sample/)).toHaveCount(0);
  await done(page);
  await expect(inScene(page, 'home-chair')).toBeVisible();
  await expect(inScene(page, 'home-cushion')).toHaveCount(0);
  const saves = sent.filter((s) => s.includes('save_home'));
  // One for each Done, the furniture in each the real chair alone.
  expect(
    saves.map((body) => {
      const { p_layout } = JSON.parse(body.slice(body.indexOf(' ') + 1)) as {
        p_layout: { pieces: { id: string; at?: number[] }[] };
      };
      return p_layout.pieces.filter((p) => p.id.startsWith('home-')).map((p) => [p.id, p.at]);
    }),
  ).toEqual([[['home-chair', [8, 6]]], [['home-chair', [9, 6]]]]);
  expect(unowned(sent, owned)).toEqual([]);
});

test('an ordinary player who sets the flag by hand keeps their own room and roof offer', async ({
  page,
}) => {
  await keeper(page, false, { gems: 2 });
  await page.addInitScript(
    (id) => localStorage.setItem(`waymark:samples:${id}`, '1'),
    fakeSession().user.id,
  );
  const asked = page.waitForResponse('**/rest/v1/rpc/admin_listed');
  await page.goto('/house');
  await asked;
  await page.getByRole('button', { name: 'The roof…' }).click();
  await expect(page.getByRole('group', { name: 'Open the roof' })).toContainText(
    'It opens for 15 gems, once; you have 2.',
  );
  await expect(page.getByRole('button', { name: /^Up to the roof\b/ })).toHaveCount(0);
  for (const path of ['/house', '/house?view=corner']) {
    await page.goto(path);
    await decorate(page);
    await expect(tray(page)).toContainText('Everything you own is in the room.');
    await expect(page.getByText(/Sample/)).toHaveCount(0);
  }
});

// ---- What a tab left open does (review of #1249) ----

const roomRead = (page: Page, room: 'home' | 'roof') =>
  page.waitForResponse(
    (r) => r.url().endsWith('/rpc/my_home') && !!r.request().postData()?.includes(`"${room}"`),
  );

/** Holds the next request to `url` until it is let go. */
const holdNext = async (page: Page, url: string) => {
  let go = () => {};
  const held = new Promise<void>((done) => (go = done));
  let asked = () => {};
  const arrived = new Promise<void>((done) => (asked = done));
  await page.route(
    url,
    async (route) => {
      asked();
      await held;
      await route.fallback();
    },
    { times: 1 },
  );
  return { arrived, go: () => go() };
};

for (const where of ['house', 'roof'] as const)
  test(`a save still on its way when the samples go brings none back, in the ${where}`, async ({
    page,
    context,
  }) => {
    await keeper(page, true, { owned: ['home-plant'], roof: ROOF_STARTER });
    await switchOn(page);
    await page.goto(where === 'roof' ? '/house#roof' : '/house');
    await decorate(page);
    await place(page, 'chair', 7, 2);
    if (where === 'house') await tray(page).getByLabel('Wallpaper').selectOption('zellige');
    const save = await holdNext(page, '**/rest/v1/rpc/save_home');
    await button(page, 'Done').click();
    await save.arrived;
    const reread = roomRead(page, 'home');
    await takeAwayElsewhere(context);
    // The tab has heard; the room’s fresh read waits for the save.
    await expect(tray(page).getByRole('button', { name: /Sample/ })).toHaveCount(0);
    save.go();
    await reread;
    await expect(button(page, 'Decorate')).toBeVisible();
    await expect(inScene(page, 'home-chair')).toHaveCount(0);
    // And the next Done is taken.
    await decorate(page);
    if (where === 'house') await expect(tray(page).getByLabel('Wallpaper')).toHaveCount(0);
    await done(page);
  });

/**
 * A keeper with a friend who is over, watching: what she sees, and every room she was told of.
 */
const watched = async (browser: Browser, page: Page, roof?: unknown, home?: unknown) => {
  const relay = wireRelay();
  const basma = '00000000-0000-0000-0000-0000000000b2';
  const context = await browser.newContext();
  const friend = await context.newPage();
  await relay.connect(page);
  await relay.connect(friend);
  await keeper(page, true, { roof, home, fellowship: { friends: [friendCard(basma, 'Basma')] } });
  await switchOn(page);
  const adam = fakeSession().user.id;
  await signedIn(friend, [], [], null, [], {
    me: { id: basma, name: 'Basma' },
    fellowship: { friends: [friendCard(adam, 'Adam')] },
  });
  await friend.goto(`/house/visit/${adam}`);
  return {
    sees: friend.locator('.corner__scene'),
    told: () => relay.sent.map((m) => (m.payload as { r?: string }).r),
    said: () => relay.sent.map((m) => m.payload as { c?: number[]; q?: unknown }),
  };
};
/** Down the stairs and a step: what she sees next was said after anything from the roof. */
const climbDown = async (page: Page, sees: Locator) => {
  await button(page, 'Down to your room').click();
  await expect(sees).toHaveAttribute('data-host', 'live:0,4');
  await page.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
  await expect(sees).toHaveAttribute('data-host', 'live:1,4');
};

test('friends are never told of a sample roof, also as it is taken away', async ({
  page,
  context,
  browser,
}) => {
  const { sees, told } = await watched(browser, page);
  await page.goto('/house');
  await expect(sees).toHaveAttribute('data-host', 'live:0,4');
  await page.getByRole('button', { name: /^Up to the roof\b/ }).click();
  await roofRoom(page).press('ArrowRight');
  await climbDown(page, sees);
  await page.getByRole('button', { name: /^Up to the roof\b/ }).click();
  // Taken away while standing there, the roof’s new answer slow to come.
  const read = await holdNext(page, '**/rest/v1/rpc/my_home');
  await takeAwayElsewhere(context);
  await read.arrived;
  read.go();
  await expect(page.getByRole('button', { name: 'The roof…' })).toBeVisible();
  await page.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
  await expect(sees).toHaveAttribute('data-host', 'live:1,4');
  expect(told()).not.toContain('roof');
});

test('a sample roof stays marked and unsaid when one read of it failed', async ({
  page,
  browser,
}) => {
  const { sees, told } = await watched(browser, page);
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    (route.request().postDataJSON() as { p_room?: string }).p_room === 'roof' &&
    new URL(page.url()).pathname === '/market'
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );
  // The Market waits for the player’s records; the house is opened from them, not loaded anew.
  await page.goto('/market');
  await expect(page.getByRole('region', { name: 'Today’s wares' })).toBeVisible();
  await page.evaluate(() => {
    history.pushState(null, '', '/house');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByRole('button', { name: /^Up to the roof\b/ }).click();
  await expect(page.getByText(/^Sample roof/)).toBeVisible();
  await climbDown(page, sees);
  expect(told()).not.toContain('roof');
});

test('after #roof and down the stairs, a change of samples elsewhere leaves you downstairs', async ({
  page,
  context,
}) => {
  await keeper(page, true, { roof: ROOF_STARTER });
  await switchOn(page);
  await page.goto('/house#roof');
  await button(page, 'Down to your room').click();
  const read = roomRead(page, 'roof');
  await takeAwayElsewhere(context);
  await read;
  await decorate(page);
  await expect(page.getByRole('group', { name: /^Your room/ })).toBeVisible();
  await expect(roofRoom(page)).toHaveCount(0);
});

test('a save whose room can’t be read back leaves the screen as it is', async ({
  page,
  context,
}) => {
  await keeper(page, true);
  await switchOn(page);
  await page.goto('/house');
  await decorate(page);
  await place(page, 'chair', 7, 2);
  // Every read after the server took the save fails.
  let saved = false;
  await page.route('**/rest/v1/rpc/save_home', (route) => {
    saved = true;
    return route.fallback();
  });
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    saved ? route.fulfill({ status: 500, json: { message: 'boom' } }) : route.fallback(),
  );
  const failed = page.waitForResponse((r) => r.url().endsWith('/rpc/my_home') && !r.ok());
  await done(page);
  await failed;
  await expect(inScene(page, 'home-chair')).toHaveCount(1);
  await expect(button(page, 'Decorate')).toBeVisible();
  await expect(page.getByText(/couldn’t be loaded/)).toHaveCount(0);
  // A later read is right: the samples go, and the sample chair with them.
  saved = false;
  await takeAwayElsewhere(context);
  await expect(inScene(page, 'home-chair')).toHaveCount(0);
});

test('sitting on a sample taken away, you stand up', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await keeper(page, true, { home: STARTER });
  await switchOn(page);
  // A sample bench, as an earlier Done left it.
  await page.addInitScript((id) => {
    if (sessionStorage.getItem('bench')) return;
    sessionStorage.setItem('bench', '1');
    const bench = { id: 'home-bench', at: [4, 2], facing: 'right' };
    localStorage.setItem(
      `waymark:samples:${id}:tried`,
      JSON.stringify({ gear: {}, rooms: { home: { pieces: [bench] } } }),
    );
  }, fakeSession().user.id);
  await page.goto('/house');
  await button(page, 'In this room').click();
  await button(page, 'Bench: sit down').click();
  const seated = page.locator('[data-seated="true"]');
  await expect(seated).toHaveCount(1);
  await takeAwayElsewhere(context);
  await expect(seated).toHaveCount(0);
  await expect(page.getByRole('button', { name: /bench/i })).toHaveCount(0);
});

test('in a friend’s house on the corner view, nothing of your samples shows', async ({ page }) => {
  const basma = '00000000-0000-0000-0000-0000000000b2';
  const chair = { id: 'home-chair', at: [3, 4], facing: 'right' } as const;
  await keeper(page, true, {
    home: STARTER,
    fellowship: {
      friends: [friendCard(basma, 'Basma')],
      homes: { [basma]: { ...STARTER, pieces: [...STARTER.pieces, chair] } },
    },
  });
  await switchOn(page);
  // A sample bench in your own room, as an earlier Done left it.
  await page.addInitScript((id) => {
    const bench = { id: 'home-bench', at: [4, 2], facing: 'right' };
    localStorage.setItem(
      `waymark:samples:${id}:tried`,
      JSON.stringify({ gear: {}, rooms: { home: { pieces: [bench] } } }),
    );
  }, fakeSession().user.id);
  await page.goto('/house?view=corner');
  await button(page, 'In this room').click();
  await expect(thing(page, 'Bench')).toBeVisible();
  await page.goto(`/house/visit/${basma}?view=corner`);
  await expect(page.getByRole('group', { name: /^Basma’s room/ })).toBeVisible();
  await button(page, 'In this room').click();
  await expect(thing(page, 'Chair')).toBeVisible();
  await expect(thing(page, 'Bench')).toHaveCount(0);
  await expect(page.getByText(/sample/i)).toHaveCount(0);
  await expect(button(page, 'Decorate')).toHaveCount(0);
});

test('friends are told where you stand, not that you sit on a sample', async ({
  page,
  context,
  browser,
}) => {
  const sit = async (name: string) => {
    await button(page, 'In this room').click();
    await button(page, `${name}: sit down`).click();
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { sees, said } = await watched(browser, page, undefined, STARTER);
  await page.addInitScript((id) => {
    const bench = { id: 'home-bench', at: [4, 2], facing: 'right' };
    localStorage.setItem(
      `waymark:samples:${id}:tried`,
      JSON.stringify({ gear: {}, rooms: { home: { pieces: [bench] } } }),
    );
  }, fakeSession().user.id);
  await page.goto('/house');
  await expect(sees).toHaveAttribute('data-host', /^live:/);
  // Away from the door, where your friend stands.
  const moved = () => said().filter((m) => m.c?.join() !== '0,4');
  await sit('Bench');
  await expect(page.locator('[data-seated="true"]')).toHaveCount(1);
  await expect.poll(() => moved().length).toBeGreaterThan(0);
  expect(moved().filter((m) => m.q)).toEqual([]);
  // Taken away while you sit, the room’s new answer slow to come: still no seat.
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    await held;
    await route.fallback();
  });
  const asked = page.waitForRequest((r) => r.url().endsWith('/rpc/my_home'));
  await takeAwayElsewhere(context);
  await asked;
  answer();
  await expect(page.locator('[data-seated="true"]')).toHaveCount(0);
  expect(moved().filter((m) => m.q)).toEqual([]);
  // Your own bed: the seat is said.
  await sit('Bed');
  await expect.poll(() => moved().some((m) => m.q)).toBe(true);
});

test('a failed read of the room is forgotten by a good one, and keeps it', async ({
  page,
  context,
}) => {
  await keeper(page, true, {
    owned: ['home-chair'],
    home: {
      ...STARTER,
      pieces: [...STARTER.pieces, { id: 'home-chair', at: [3, 4], facing: 'right' }],
    },
  });
  await switchOn(page);
  let failing = true;
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    failing && !route.request().postData()?.includes('roof')
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );
  const notRead = page.getByText(/couldn’t be (loaded|read)/);
  await page.goto('/house');
  await expect(notRead).toBeVisible();
  failing = false;
  await takeAwayElsewhere(context);
  await button(page, 'In this room').click();
  await expect(thing(page, 'Chair')).toBeVisible();
  await expect(notRead).toHaveCount(0);
  await expect(button(page, 'Decorate')).toBeVisible();
  // And a later read that fails leaves the room that was read.
  failing = true;
  const failed = page.waitForResponse((r) => r.url().endsWith('/rpc/my_home') && !r.ok());
  const other = await context.newPage();
  await keeper(other, true);
  await other.goto('/privacy');
  await switchAgain(other);
  await failed;
  await expect(thing(page, 'Chair')).toBeVisible();
  await expect(notRead).toHaveCount(0);
  await expect(button(page, 'Decorate')).toBeVisible();
});

// ---- The corner view’s roof (#1027) ----

const up = async (page: Page) => {
  await button(page, 'Up to the roof').click();
  await expect(page.getByRole('group', { name: /^Your roof/ })).toBeVisible();
};

test('in the corner view a keeper tries the sample roof, and friends hear nothing of it', async ({
  page,
  browser,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { told } = await watched(browser, page, undefined, STARTER);
  const sent = sends(page);
  await page.goto('/house?view=corner');
  await up(page);
  await expect(button(page, 'The roof…')).toHaveCount(0);
  await expect(cozyLine(page)).toHaveText(
    'Sample roof. It isn’t open yet: what you set out here stays on this device.',
  );
  await decorate(page);
  await expect(roofNote(page)).toBeVisible();
  await expect(tray(page).getByRole('button', { name: sampled('bench') })).toBeVisible();
  await place(page, 'bench', 6, 3);
  await pickUp(page, 'clock');
  await page.locator('[data-slot]').first().click();
  await isDown(page, 'clock');
  await done(page);
  await expect(inScene(page, 'home-clock')).toBeVisible();
  await button(page, 'In this room').click();
  await button(page, 'Bench: sit down').click();
  await expect(page.locator('[data-seated="true"]')).toHaveCount(1);
  // Still said after a walk.
  await roofRoom(page).press('ArrowRight');
  await roofRoom(page).press('ArrowDown');
  await expect(page.getByText(/^Sample roof/)).toBeVisible();
  const before = told().length;
  await button(page, 'Down to your room').click();
  await page.getByRole('group', { name: /^Your room/ }).press('ArrowRight');
  await expect.poll(() => told().length).toBeGreaterThan(before);
  expect(told()).not.toContain('roof');
  expect(sent.filter((s) => s.includes('save_home'))).toEqual([]);
  expect(unowned(sent, [])).toEqual([]);
});

for (const size of [...SMALL_PHONES, [568, 320, 200] as const])
  test(`at ${size[0]}x${size[1]}, text at ${size[2]}%, the sample roof’s line hides no figure`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone’s screens');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await keeper(page, true, { home: STARTER });
    await switchOn(page);
    await page.goto('/house?view=corner');
    await up(page);
    await expect(page.getByText(/^Sample roof/)).toBeVisible();
    const figure = page.locator('.corner__scene g[data-facing]:not([data-friend])');
    await roundTheRoof(page, figure, roofRoom(page), size);
  });

// Nothing else says it, so it is never heard only (#1332).
test('at 320x400, text at 200%, the sample roof’s line is still written', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone’s screens');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await keeper(page, true, { home: STARTER });
  await switchOn(page);
  await page.goto('/house?view=corner');
  await up(page);
  await page.setViewportSize({ width: 320, height: 400 });
  await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
  await expect
    .poll(async () => (await page.getByText(/^Sample roof/).boundingBox())?.width)
    .toBeGreaterThan(100);
  await expect
    .poll(() => overFigure(page.locator('.corner__scene g[data-facing]:not([data-friend])')))
    .toEqual([]);
});

test('the sample roof taken away, up there or decorating there, leaves you in your room', async ({
  page,
  context,
}) => {
  await keeper(page, true, { gems: 2 });
  await switchOn(page);
  await page.goto('/house?view=corner');
  const room = page.getByRole('group', { name: /^Your room/ });
  await up(page);
  await takeAwayElsewhere(context);
  await expect(room).toBeVisible();
  await expect(button(page, 'The roof…')).toBeVisible();

  await switchAgain(page);
  await page.goto('/house?view=corner');
  await up(page);
  await decorate(page);
  await takeAwayElsewhere(context);
  await expect(room).toBeVisible();
  await expect(tray(page)).toHaveCount(0);
  await expect(button(page, 'The roof…')).toBeVisible();
});

test('on the corner view’s roof, a good read of your room clears a failed one', async ({
  page,
  context,
}) => {
  await keeper(page, true, { home: STARTER, roof: ROOF_STARTER });
  await switchOn(page);
  let failing = true;
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    failing && !route.request().postData()?.includes('roof')
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );
  const notRead = page.getByText('Your room couldn’t be read, so the roof can’t be decorated.');
  await page.goto('/house?view=corner#roof');
  await expect(notRead).toBeVisible();
  failing = false;
  await takeAwayElsewhere(context);
  await expect(button(page, 'Decorate')).toBeVisible();
  await expect(page.getByText(/couldn’t be read/)).toHaveCount(0);
  // And a later read that fails leaves it so.
  failing = true;
  const failed = page.waitForResponse((r) => r.url().endsWith('/rpc/my_home') && !r.ok());
  const other = await context.newPage();
  await keeper(other, true);
  await other.goto('/privacy');
  await switchAgain(other);
  await failed;
  // Down the stairs: the room that was read, not the starter’s.
  await button(page, 'Down to your room').click();
  await expect(button(page, 'Decorate')).toBeVisible();
  await expect(page.getByText(/couldn’t be read/)).toHaveCount(0);
});

test('a sample roof that comes while its offer is open takes the offer away', async ({
  page,
  context,
}) => {
  await keeper(page, true);
  await page.goto('/house');
  await button(page, 'The roof…').click();
  const offer = button(page, 'Not now');
  await expect(offer).toBeVisible();

  const other = await context.newPage();
  await keeper(other, true);
  await unlock(other);

  await expect(button(page, 'Up to the roof')).toBeVisible();
  await expect(offer).toHaveCount(0);
});

/** Sets the samples on from a second tab. */
const unlockElsewhere = async (context: BrowserContext) => {
  const other = await context.newPage();
  await keeper(other, true);
  await unlock(other);
  await other.close();
};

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

test('samples switched on while a #roof link is still reading wait at the doors, then take you up', async ({
  page,
  context,
}) => {
  await keeper(page, true, { roof: ROOF_STARTER });
  let answer = () => {};
  const slow = new Promise<void>((go) => (answer = go));
  let asked = 0;
  await page.route('**/rest/v1/rpc/my_home', async (route) => {
    if (route.request().postData()?.includes('roof')) {
      asked++;
      await slow;
    }
    await route.fallback();
  });
  await fromTheSquare(page, '/house#roof');
  await expect(page.getByText('Opening the doors…')).toBeVisible();
  // The words can come before the read: without this the switch could be the only one to ask.
  await expect.poll(() => asked).toBe(1);
  await unlockElsewhere(context);
  await expect.poll(() => asked).toBe(2);
  // No room to decorate, and so none to be taken out of, until the roof is read.
  await expect(button(page, 'Decorate')).toHaveCount(0);
  answer();
  await expect(roofRoom(page)).toBeVisible();
});

test('a good read of the roof clears a failed one’s line', async ({ page, context }) => {
  await keeper(page, true, { roof: ROOF_STARTER });
  let fail = true;
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    fail && route.request().postData()?.includes('roof')
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );
  await page.goto('/house');
  const line = page.getByText(/^Couldn’t read your roof/);
  await expect(line).toBeVisible();
  fail = false;
  await unlockElsewhere(context);
  await expect(button(page, 'Up to the roof')).toBeVisible();
  await expect(line).toHaveCount(0);
});

test('a roof first read after a failure takes nobody out of Decorate', async ({
  page,
  context,
}) => {
  await keeper(page, true, { roof: ROOF_STARTER });
  let fail = true;
  await page.route('**/rest/v1/rpc/my_home', (route) =>
    fail && route.request().postData()?.includes('roof')
      ? route.fulfill({ status: 500, json: { message: 'boom' } })
      : route.fallback(),
  );
  await page.goto('/house#roof');
  await expect(page.getByText(/^Couldn’t read your roof/)).toBeVisible();
  await decorate(page);
  fail = false;
  const read = roomRead(page, 'roof');
  await unlockElsewhere(context);
  await read;
  await button(page, 'Cancel').click();
  await expect(button(page, 'Up to the roof')).toBeVisible();
  await expect(roofRoom(page)).toHaveCount(0);
});

test('coziness keeps what the server counts, and counts nothing on a sample roof', async ({
  page,
}) => {
  await keeper(page, true, {
    owned: ['home-bench'],
    held: ['home:plant', 'home:table', 'wallpaper:zellige'],
  });
  await switchOn(page);
  await page.goto('/house');
  const line = page.locator('.room-cozy__line');
  await expect(line).toBeVisible();
  const before = (await line.textContent()) ?? '';
  await decorate(page);
  await done(page);
  await expect(line).toHaveText(before);
  await button(page, 'Up to the roof').click();
  await decorate(page);
  await place(page, 'bench', 4, 2);
  await done(page);
  // Up there the sample roof's line stands in its place.
  await button(page, 'Down to your room').click();
  await expect(line).toHaveText(before);
});
