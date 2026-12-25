import type { Locator, Page } from '@playwright/test';
import { at, ground, pixels, ratio, type Rgb } from './contrast.ts';
import { expect, test } from './fixtures.ts';
import { FAKE_SUPABASE_URL, friendCard, pathWord, signedIn } from './fake-supabase.ts';

const BASMA = '00000000-0000-0000-0000-0000000000b2';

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

// WCAG 1.4.11: what shows a state is at least 3:1 against what is beside it.
const stands = (what: string, a: Rgb, b: Rgb) => {
  const r = ratio(a, b);
  if (process.env.RATIOS) console.log(`RATIO ${what} ${r.toFixed(2)}`);
  expect.soft(r, `${what}: ${a} on ${b}`).toBeGreaterThanOrEqual(3);
};

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} scheme`, () => {
    test.beforeEach(({ page }) =>
      page.emulateMedia({ forcedColors: 'active', colorScheme: scheme }),
    );

    test(`the daily goal’s and the level’s bars stand out (${scheme})`, async ({ page }) => {
      await signedIn(page, [], [], undefined, [], { today: { minutes: 7 } });
      await page.goto('/notice-board');
      const goal = page.getByRole('progressbar', { name: 'Daily goal progress' });
      await expect(goal).toBeVisible();
      stands(`${scheme} goal bar`, await at(goal, 0.1), await at(goal, 0.9));
      await page.goto('/');
      const level = page.getByRole('progressbar', { name: /^Level \d+ progress$/ });
      await expect(level).toBeVisible();
      stands(`${scheme} level bar`, await at(level, 0.1), await at(level, 0.9));
    });

    test(`a trophy’s bar stands out from its track (${scheme})`, async ({ page }) => {
      await signedIn(page, [], [], null, [], { progress: { 'chest-hunter': 5 } });
      await page.goto('/house#trophies');
      const bar = page.getByRole('progressbar', { name: 'Chest Hunter: 5 of 10' });
      await expect(bar).toBeVisible();
      stands(`${scheme} trophy bar`, await at(bar, 0.2), await at(bar, 0.8));
    });

    test(`the keeper’s road bar stands out from its track (${scheme})`, async ({ page }) => {
      await signedIn(page);
      await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: true }));
      const noa = {
        id: '2',
        name: 'Noa',
        email: 'noa@x.com',
        created_at: '2027-03-01T10:00:00Z',
        last_day: '2027-03-04',
        level: 3,
        gold: 5,
        gems: 1,
        banned: false,
      };
      await page.route('**/rest/v1/rpc/admin_players', (route) => route.fulfill({ json: [noa] }));
      await page.route('**/rest/v1/rpc/admin_player_progress', (route) =>
        route.fulfill({
          json: [{ subject_id: 'morse', state: { runs: 1 }, last_day: '2027-03-04' }],
        }),
      );
      await page.goto('/admin');
      await page.getByRole('tab', { name: 'People' }).click();
      await page.getByRole('button', { name: 'Noa' }).click();
      const bar = page.getByRole('progressbar', { name: 'Morse road' });
      await expect(bar).toBeVisible();
      const real = await pixels(bar);
      // One step of many is a sliver at the left, too thin to sample: half is measured.
      await bar.evaluate((e) =>
        e.setAttribute('value', String((e as HTMLProgressElement).max / 2)),
      );
      const fill = await at(bar, 0.2);
      stands(`${scheme} road bar`, fill, await at(bar, 0.8));
      expect(
        real.data.some((_, i) => i % 4 === 0 && real.data.slice(i, i + 3).join() === fill.join()),
        'the player’s own value shows',
      ).toBe(true);
    });

    test(`the keeper’s usage bars stand out in every state (${scheme})`, async ({ page }) => {
      await signedIn(page);
      await page.route('**/rest/v1/rpc/is_admin', (route) => route.fulfill({ json: true }));
      await page.route('**/rest/v1/rpc/admin_usage', (route) =>
        route.fulfill({
          json: {
            songs_spent_micro: 2500000,
            groq_used: 40,
            groq_cap: 1500,
            speech_at_cap: 0,
            speech_cap: 100,
            song_at_cap: 0,
            song_cap: 30,
            testing_requests: 45,
            testing_cap: 50,
            db_bytes: 524288000,
            db_cap_bytes: 524288000,
          },
        }),
      );
      await page.goto('/admin');
      await page.getByRole('tab', { name: 'Health' }).click();
      const track = await at(page.locator('.admin-usage__meter--ok').first(), 0.9);
      for (const level of ['ok', 'warn', 'full']) {
        const meter = page.locator(`.admin-usage__meter--${level}`).first();
        await expect(meter).toBeVisible();
        stands(`${scheme} usage bar ${level}`, await at(meter, 0.1), track);
        expect(await background(meter.locator('.admin-usage__bar'))).toBe(await highlight(page));
      }
    });

    test(`the Fellowship’s rope stands out (${scheme})`, async ({ page }) => {
      const quest = {
        id: 'inn-talk',
        metric: 'event',
        subject: 'arabic',
        target: 10,
        gold: 40,
        week: '2026-11-02',
        total: 7,
        mine: 3,
        collected: false,
      };
      await signedIn(page, [], [], { unlocked: 20, runs: 3 }, [], {
        fellowship: { friends: [friendCard(BASMA, 'Basma')], quest },
      });
      await page.goto('/notice-board');
      const rope = page
        .getByRole('region', { name: 'Together this week' })
        .getByRole('progressbar');
      stands(`${scheme} rope`, await at(rope, 0.2), await at(rope, 0.9));
    });

    test(`the Tower’s chosen speed stands out (${scheme})`, async ({ page }) => {
      await signedIn(page, [], [], { unlocked: 5, met: [...'KMUR'] });
      await page.goto('/signal-tower');
      await page.getByRole('button', { name: /^Your rank:/ }).click();
      const dial = page.getByRole('group', { name: 'Letter speed in words per minute' });
      const chosen = dial.locator('button[aria-pressed="true"]');
      await expect(chosen).toHaveText('Auto');
      expect(await background(chosen)).toBe(await highlight(page));
      expect(await background(dial.locator('button[aria-pressed="false"]').first())).not.toBe(
        await highlight(page),
      );
    });

    test(`the sending gauges’ range, ideal and dot stand out (${scheme})`, async ({ page }) => {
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
      const gauge = page.locator('.send__gauge', { has: page.locator('.send__you.is-fine') });
      const first = gauge.first();
      await expect(first).toBeVisible();
      const good = first.locator('.send__fine');
      const dot = first.locator('.send__you');
      await expect(first.locator('.send__ideal')).toHaveCSS('border-left-width', '3px');
      await expect(dot).toHaveCSS('border-top-style', 'solid');
      // The dot's ring, against the good range it sits on.
      const ring = await at(dot, 0.08);
      await dot.evaluate((e) => (e.style.visibility = 'hidden'));
      const range = await at(good, 0.2);
      const track = first.locator('.send__track');
      stands(`${scheme} gauge range on track`, range, await at(track, 0.03));
      stands(`${scheme} gauge ideal on range`, await at(first.locator('.send__ideal'), 0.5), range);
      stands(`${scheme} gauge good dot on range`, ring, range);
      // A mark that isn't good is a dotted ring. Read at once: the gauge is found by its good mark.
      expect(
        await dot.evaluate((e) => {
          e.classList.remove('is-fine');
          return getComputedStyle(e).borderTopStyle;
        }),
      ).toBe('dotted');
    });

    test(`the Guidebook’s open page stands out (${scheme})`, async ({ page, isMobile }) => {
      await signedIn(page);
      await page.goto('/guidebook');
      const entries = page.locator('.guidebook__entry');
      await entries.nth(1).click();
      await page.mouse.move(0, 0);
      const current = page.locator('.guidebook__entry[aria-current="page"]');
      await expect(current).toHaveCount(1);
      expect(await background(current)).toBe(await highlight(page));
      // The ribbon loses its color here and would read as an open box.
      const ribbon = page.locator('.guidebook__book');
      expect(await ribbon.evaluate((e) => getComputedStyle(e, '::after').display)).toBe('none');
      // A phone hides the list behind the open page: there is no mark to look at.
      if (isMobile) return;
      stands(
        `${scheme} guidebook page`,
        await ground(current),
        await ground(page.locator('.guidebook__entry:not([aria-current])').first()),
      );
    });

    test(`the keyboard’s place on the Guidebook’s contents shows (${scheme})`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, 'a phone marks no tile until a page is open');
      await signedIn(page);
      await page.goto('/guidebook');
      await page.getByRole('link', { name: '← Back to the square' }).focus();
      await page.keyboard.press('Tab');
      // This is also the open page, which keeps colors of its own.
      const first = page.locator('.guidebook__entry').first();
      await expect(first).toBeFocused();
      const text = await page.evaluate(() => {
        const probe = document.body.appendChild(document.createElement('i'));
        probe.style.color = 'CanvasText';
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
      });
      await expect(first).toHaveCSS('outline-style', 'solid');
      await expect(first).toHaveCSS('outline-color', text);
      await expect(first).toHaveCSS('box-shadow', 'none');
    });

    test(`the chat’s chosen letters stand out (${scheme})`, async ({ page }) => {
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
      await expect(page.locator('.arabic__chat-mode button')).toHaveCount(2);
      await page.mouse.move(0, 0);
      stands(
        `${scheme} chat toggle`,
        await ground(page.locator('.arabic__chat-mode button[aria-pressed="true"]')),
        await ground(page.locator('.arabic__chat-mode button[aria-pressed="false"]')),
      );
    });

    test(`the echo well’s done pairs stand out (${scheme})`, async ({ page }) => {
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
      stands(`${scheme} echo ladder`, await ground(done), await ground(rungs.last()));
    });

    test(`a recognition answer’s lamp stands out (${scheme})`, async ({ page }) => {
      // Screenshots of the drill take about half the limit on a phone; a slower machine passes it.
      test.slow();
      await signedIn(page);
      await page.clock.install();
      await page.goto('/signal-tower?open=recognition&run=short');
      const start = page.getByRole('button', { name: 'Start round' });
      await expect(start).toBeVisible();
      // The page's timers are held from here: no fuse or round ends while a slow machine looks.
      await page.clock.pauseAt(Date.now() + 60_000);
      await start.click();
      const lamp = page.locator('.ir__lamp');
      await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
      // The fuse's animation sets a glow of its own, which must not show either.
      // With the fuse held, the lamp is still burning however late this reads it.
      expect(await lamp.evaluate((e) => [e.className, getComputedStyle(e).boxShadow])).toEqual([
        'ir__lamp is-burning',
        'none',
      ]);
      // Unanswered, the lamp stays put, so each look is set by hand: the fuse would dim it.
      const set = (name: string) => lamp.evaluate((e, n) => e.setAttribute('class', n), name);
      await set('ir__lamp');
      const waiting = await at(lamp, 0.5, 0.15);
      await set('ir__lamp is-right');
      const fill = await at(lamp, 0.5, 0.15);
      const wall = await at(page.locator('.ir__stage'), 0.1, 0.6);
      stands(`${scheme} recognition right from waiting`, fill, waiting);
      stands(`${scheme} recognition lamp on the wall`, fill, wall);
      // Neither the painted wall nor the glow is left around it.
      await expect(page.locator('.ir__stage')).toHaveCSS('border-image-source', /gradient/);
      await expect(lamp).toHaveCSS('box-shadow', 'none');
    });
  });
}

// #1209: a drawn board stayed brown, under the system's dark ring and button edges.
test('a dialog’s board is drawn in the system’s colors', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const board = page.getByRole('dialog', { name: 'Delete your account?' });
  const drawn = await board.evaluate((e) => {
    const probe = e.appendChild(document.createElement('i'));
    probe.style.background = 'Canvas';
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const c = getComputedStyle(e);
    return { art: c.borderImageSource, board: c.backgroundColor, canvas };
  });
  expect(drawn.art).toContain('gradient');
  expect(drawn.board).toBe(drawn.canvas);
});

// #1217: how a board is drawn, and the room its frame and padding leave the words.
const boardLook = (board: Locator) =>
  board.evaluate((e) => {
    const probe = e.appendChild(document.createElement('i'));
    probe.style.background = 'Canvas';
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const c = getComputedStyle(e);
    const sides = ['Top', 'Right', 'Bottom', 'Left'] as const;
    return {
      system:
        c.borderImageSource.includes('gradient') &&
        c.borderImageWidth === '2px' &&
        c.backgroundColor === canvas,
      room: sides.map((s) => [c[`border${s}Width`], c[`padding${s}`]].join(' ')),
    };
  });

const drawnBySystem = async (page: Page, board: Locator) => {
  await expect(board).toBeVisible();
  const forced = await boardLook(board);
  expect.soft(forced.system, 'drawn in the system’s colors').toBe(true);
  await page.emulateMedia({ forcedColors: 'none' });
  expect.soft((await boardLook(board)).room, 'the same spacing').toEqual(forced.room);
  await page.emulateMedia({ forcedColors: 'active' });
};

test('the first page, a lesson card, the rooms’ switch and the road book are the system’s', async ({
  page,
}) => {
  await signedIn(page, [], [], null, [], { firstPage: true });
  await page.goto('/');
  await drawnBySystem(page, page.locator('.firstpage__card'));
  await page.goto('/signal-tower?open=koch');
  await drawnBySystem(page, page.locator('.lesson__card'));
  await page.goto('/signal-tower');
  const rooms = page.getByRole('tablist', { name: 'Rooms' });
  await drawnBySystem(page, rooms);
  // A tab's 6px sides are a thin edge, not two black bars.
  await expect(rooms.getByRole('tab').first()).toHaveCSS('border-image-source', /gradient/);
  await page.getByRole('button', { name: /^Chapter 1: / }).click();
  await page.getByRole('button', { name: /the road so far/ }).click();
  await drawnBySystem(page, page.locator('.road__book'));
});

// An alpha of 0, whatever color the system names.
const CLEAR = /^rgba\(.*, 0\)$/;

// #1217: a screen's own rule took a board's ground away, and the painting showed through.
test('every board on the screen has a ground', async ({ page }) => {
  await signedIn(page);
  for (const [path, board] of [
    ['/notice-board', '.hud__quests.wood-board'],
    ['/market', '.panel.wood-board'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator(board).first()).toBeVisible();
    const seeThrough = await page
      .locator('.wood-board')
      .evaluateAll((boards) =>
        boards
          .filter((e) => /^rgba\(.*, 0\)$/.test(getComputedStyle(e).backgroundColor))
          .map((e) => e.className),
      );
    expect.soft(seeThrough, path).toEqual([]);
  }
});

// #1217: on a computer the bar holds its room before the roads are read.
test('the Next bar draws nothing over the square before it fills', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone held upright hides the unfilled bar');
  await signedIn(page);
  await page.route('**/rest/v1/subject_progress*', () => {}); // never answered
  await page.goto('/');
  const bar = page.locator('.square-next:not(.is-in)');
  // See-through, whatever color the system names.
  await expect(bar).toHaveCSS('background-color', CLEAR);
  await expect(bar).toHaveCSS('border-image-source', /rgba\(0, 0, 0, 0\)/);
  // Its button lies on the painted square, so it brings a ground of its own.
  await expect(bar.getByRole('button', { name: /quests/ })).not.toHaveCSS(
    'background-color',
    CLEAR,
  );
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the Ledger’s squares, its way back and the swatches show (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
    const check = { subject_id: 'morse', day: '2026-11-01', answers: [2, 2, 1, 2, 2, 1] };
    await signedIn(page, [], [], { unlocked: 6, runs: 3 }, [], {
      milestone: { checks: [{ ...check, probe: 80 }], saved: [] },
    });
    await page.setViewportSize({ width: 640, height: 400 });
    await page.goto('/house#ledger');
    const ledger = page.getByRole('region', { name: 'Ledger' });
    await drawnBySystem(page, ledger);
    const square = ledger.locator('.milestone__chart rect');
    await square.scrollIntoViewIfNeeded();
    // The board's ground, read off a part of it with nothing but words.
    stands(
      `${scheme} probe square`,
      await at(square, 0.5),
      await ground(ledger.locator('.milestone__note')),
    );
    // Stuck over the list, the way back hides what runs under it.
    const back = page.getByRole('button', { name: '← Back to the room' });
    expect(await background(back)).toMatch(/^rgb\(/);
    await page.goto('/');
    await page.goto('/house#wardrobe');
    // A phone pins the mirror over the options as they scroll.
    await expect(page.locator('.wardrobe__mirror')).not.toHaveCSS('background-color', CLEAR);
    // Scrolled under it, the way back is still on top.
    await page.locator('.wardrobe__swatch').last().scrollIntoViewIfNeeded();
    // Polled: a panel just opened takes no press.
    await expect
      .poll(() =>
        back.evaluate((e) => {
          const r = e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      )
      .toBe(true);
    const swatch = page.locator('.wardrobe__swatch').first();
    await expect(swatch).toHaveCSS('forced-color-adjust', 'none');
    // Its ring is the system's, or a dark color vanishes on the dark board.
    const text = await swatch.evaluate((e) => {
      const probe = e.appendChild(document.createElement('i'));
      probe.style.color = 'CanvasText';
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    });
    await expect(swatch).toHaveCSS('border-top-color', text);
  });
}

// #1314: the slate's pad is a canvas, which the browser leaves in the site's own colors.
const slate = async (page: Page) => {
  const met = ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'];
  await signedIn(page, [], [], { lesson: 1, streak: 0, met, done: false, sessions: 1 });
  await page.goto('/caravanserai?open=write');
  const pad = page.getByLabel('Trace the letter here');
  // The guide is painted once the font has loaded.
  await expect.poll(async () => (await drawn(pad)).color.length).toBe(3);
  return pad;
};

/** What the canvas holds: its commonest paint, and whether any of it is a solid 9px block. */
const drawn = (pad: Locator) =>
  pad.evaluate((c: HTMLCanvasElement) => {
    const { width: w, height: h } = c;
    const d = c.getContext('2d')?.getImageData(0, 0, w, h).data ?? new Uint8ClampedArray();
    const seen = new Map<string, number>();
    let solid = false;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x);
        if (!d[i + 3]) continue;
        const paint = d.slice(i, i + 4).join();
        seen.set(paint, (seen.get(paint) ?? 0) + 1);
        solid ||=
          x + 9 <= w &&
          y + 9 <= h &&
          Array.from({ length: 81 }, (_, k) => i + 4 * ((k % 9) + w * Math.floor(k / 9))).every(
            (j) => (d[j + 3] ?? 0) > 0,
          );
      }
    const [r = 0, g = 0, b = 0, a = 0] = ([...seen].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '')
      .split(',')
      .map(Number);
    return { color: seen.size ? [r, g, b] : [], alpha: a / 255, solid };
  });

/** The canvas's paint as it lands on the pad's ground. */
const over = (p: { color: Rgb; alpha: number }, under: Rgb) =>
  p.color.map((v, i) => Math.round(v * p.alpha + (under[i] ?? 0) * (1 - p.alpha)));

// A short stroke in the pad's lower corner, clear of the letter; its color where it began.
const stroke = async (page: Page, pad: Locator, down: number) => {
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * down);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * down, { steps: 4 });
  await page.mouse.up();
};

const inkAt = (pad: Locator, down: number) =>
  pad.evaluate((c: HTMLCanvasElement, down) => {
    const d = c.getContext('2d')?.getImageData(c.width * 0.2, c.height * down, 1, 1).data;
    return Array.from(d ?? []);
  }, down);

/** How much of the canvas is this system color, and what it is in the theme of now. */
const painted = (pad: Locator, name: string) =>
  pad.evaluate((c: HTMLCanvasElement, name) => {
    const g = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    // A see-through color (Highlight) over an edge of Canvas lands as this.
    for (const paint of ['Canvas', name]) {
      g.fillStyle = paint;
      g.fillRect(0, 0, 1, 1);
    }
    const want = g.getImageData(0, 0, 1, 1).data;
    const d = (c.getContext('2d') as CanvasRenderingContext2D).getImageData(
      0,
      0,
      c.width,
      c.height,
    ).data;
    let count = 0;
    for (let i = 0; i < d.length; i += 4)
      if (
        [0, 1, 2].every((k) => Math.abs((d[i + k] ?? 0) - (want[k] ?? 0)) < 8) &&
        (d[i + 3] ?? 0) > 150
      )
        count++;
    return { color: Array.from(want.slice(0, 3)), count };
  }, name);

for (const scheme of ['light', 'dark'] as const) {
  test(`the slate’s guide, your ink and the checked letter show (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
    const pad = await slate(page);
    const board = await ground(pad);
    const guide = await drawn(pad);
    stands(`${scheme} slate guide`, over(guide, board), board);
    expect(guide.solid, 'the guide is a line, not a filled letter').toBe(false);
    await stroke(page, pad, 0.85);
    const ink = await inkAt(pad, 0.85);
    stands(`${scheme} slate ink`, ink.slice(0, 3), board);
    expect(ink.slice(0, 3), 'the ink is not the guide’s color').not.toEqual(guide.color);
    expect((await drawn(pad)).solid, 'the stroke is solid').toBe(true);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
    // The letter's own line, over your ink.
    const highlightPaint = await painted(pad, 'Highlight');
    expect(highlightPaint.count, 'the checked letter is drawn').toBeGreaterThan(200);
    stands(`${scheme} slate checked letter`, highlightPaint.color, board);
  });
}

// The canvas resolves its colors through CSS, which must not leave one on the pad's frame.
for (const scheme of ['light', 'dark'] as const) {
  test(`the slate’s frame stays the system’s text color (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
    let pad = await slate(page);
    const text = scheme === 'dark' ? 255 : 0;
    const framed = async (step: string) => {
      await expect.soft(pad, step).toHaveCSS('border-top-color', `rgb(${text}, ${text}, ${text})`);
      // And as painted: the left edge, at mid height.
      await pad.scrollIntoViewIfNeeded();
      const box = await pad.boundingBox();
      if (!box) throw new Error('no pad');
      const edge = { x: box.x + 0.5, y: box.y + box.height / 2, width: 1, height: 1 };
      const { data } = await pixels(pad, edge);
      expect.soft(data.slice(0, 3), `${step}, painted`).toEqual([text, text, text]);
    };
    await framed('while tracing');
    await stroke(page, pad, 0.85);
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
    await framed('after Check');
    await page.getByRole('button', { name: 'Next' }).click();
    pad = page.getByLabel('Write the letter here');
    await stroke(page, pad, 0.85);
    await framed('from memory');
  });
}

// The switch alone redraws: after Check there is no next stroke to do it.
for (const checked of [false, true]) {
  const when = checked ? 'after Check' : 'while tracing';
  test(`high contrast switched ${when}: the slate redraws at once`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
    const pad = await slate(page);
    await stroke(page, pad, 0.85);
    if (checked) {
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page.getByRole('button', { name: 'Next' })).toBeVisible();
    }
    const letter = checked ? 'Highlight' : 'GrayText';
    // Light, then dark while high contrast stays on, then off.
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme });
      const text = colorScheme === 'dark' ? 255 : 0;
      await expect.poll(() => inkAt(pad, 0.85)).toEqual([text, text, text, 255]);
      await expect.poll(async () => (await painted(pad, letter)).count).toBeGreaterThan(200);
      // The forced ground, as CSS resolved it: reading a screenshot of the pad takes seconds on a phone.
      const board = (await background(pad)).match(/\d+/g)?.map(Number) ?? [];
      stands(`${when} ${colorScheme} letter`, (await painted(pad, letter)).color, board);
    }
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'dark' });
    await expect.poll(() => inkAt(pad, 0.85)).toEqual([42, 23, 12, 255]);
  });
}

// #1209: the board is white in a light scheme, and a drawing keeps its own cream.
test('a chest’s gear stands out on the dialog’s board', async ({ page }) => {
  await signedIn(page, [], [], null, [], {
    chests: [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }],
  });
  await page.route(`${FAKE_SUPABASE_URL}/rest/v1/rpc/open_chest`, (route) =>
    route.fulfill({
      json: {
        ...{ id: 'c1', kind: 'brass', gold: 30, gems: 0, item: 'gold-sirwal', item_gold: 0 },
        ...{ shield: false, shield_gold: 0, already_open: false },
        wallet: { gold: 99, gems: 0, streak_shields: 0 },
      },
    }),
  );
  await page.goto('/notice-board');
  await page.getByRole('region', { name: 'Chests' }).getByRole('button', { name: 'Open' }).click();
  const gear = page.getByRole('dialog').locator('.gear-icon, .chestopen__loot li:last-child svg');
  // Still: each thing rises into place.
  await page.getByRole('dialog').evaluate((d) =>
    Promise.all(
      d
        .getAnimations({ subtree: true })
        .filter((a) => a.timeline === document.timeline && a.effect?.getTiming().iterations === 1)
        .map((a) => a.finished),
    ),
  );
  const board = await ground(gear);
  const { data } = await pixels(gear);
  const marks = [];
  for (let i = 0; i < data.length; i += 4) marks.push(ratio(data.slice(i, i + 3), board));
  expect(Math.max(...marks)).toBeGreaterThanOrEqual(3);
});

// The scene is pictures, which keep their colors: the ring needs a line of its own inside it.
test('the corner room’s keyboard ring keeps its inner line (#1332)', async ({ page }) => {
  await signedIn(page);
  await page.goto('/house?view=corner');
  const room = page.getByRole('group', { name: /^Your room, seen/ });
  await expect(page.locator('.corner__loading')).toHaveCount(0);
  // Reached by the keyboard: from the title, past the way back and the stairs.
  await expect(page.getByRole('button', { name: 'The roof…' })).toBeVisible();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(room).toBeFocused();
  const ring = await room.evaluate((el) => {
    const s = getComputedStyle(el, '::after');
    return {
      ring: [s.borderTopStyle, s.borderTopColor],
      line: [s.outlineStyle, s.outlineColor, s.outlineWidth, s.outlineOffset],
    };
  });
  expect(ring.ring[0]).toBe('solid');
  expect(ring.line[0]).toBe('solid');
  // Inside the ring, and told apart from it.
  expect(ring.line[2]).toBe('3px');
  expect(ring.line[3]).toBe('-9px');
  const rgb = (color = '') => (color.match(/\d+/g) ?? []).slice(0, 3).map(Number);
  stands('the ring and its inner line', rgb(ring.ring[1]), rgb(ring.line[1]));
});

test('the New mark’s lower edge is clear of the plate behind its letters (#1296)', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'phone', 'a phone has the dock');
  await signedIn(page, [], [], undefined, [], { guideSeen: ['welcome'] });
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  const mark = page.locator('.city__dockitem .city__new');
  await expect(mark).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  // The plate is as tall as the letters’ box, which is taller than their line.
  const past = await mark.evaluate((el) => {
    const letters = document.createRange();
    letters.selectNodeContents(el);
    const edge =
      el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).borderBottomWidth);
    return letters.getBoundingClientRect().bottom - edge;
  });
  expect(past).toBeLessThanOrEqual(0);
});

test('on a sign, the New mark’s edges are clear of the plate behind its letters (#1013)', async ({
  page,
}) => {
  await signedIn(page, [], [], undefined, [], { guideSeen: ['welcome'] });
  await page.goto('/');
  await page.getByRole('button', { name: 'Got it' }).click();
  const mark = page.locator('.city__plaque .city__new');
  await expect(mark).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  const past = await mark.evaluate((el: HTMLElement) => {
    const letters = document.createRange();
    letters.selectNodeContents(el);
    const plate = letters.getBoundingClientRect();
    const tag = el.getBoundingClientRect();
    // The mark is scaled (--k, --km): its border in screen pixels.
    const border = parseFloat(getComputedStyle(el).borderTopWidth) * (tag.height / el.offsetHeight);
    return { above: tag.top + border - plate.top, below: plate.bottom - (tag.bottom - border) };
  });
  expect(past.above, 'over the top edge').toBeLessThanOrEqual(0);
  expect(past.below, 'over the lower edge').toBeLessThanOrEqual(0);
});

// #1013: the Arabic line grew, and the plate behind its letters rose into the name over it.
test('on a sign, the Arabic line’s plate stays under the name', async ({ page }) => {
  await signedIn(page);
  await page.goto('/');
  const line = page.locator('.city__plaque-sub');
  await expect(line).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  // Where the plate starts, as a share of the name's letters' box: 0.68 before, 0.63 once it
  // cut the foot of the name.
  const starts = await line.evaluate((sub) => {
    const letters = document.createRange();
    letters.selectNodeContents(sub.parentElement?.firstChild as Node);
    const name = letters.getBoundingClientRect();
    letters.selectNodeContents(sub);
    return (letters.getBoundingClientRect().top - name.top) / name.height;
  });
  expect(starts).toBeGreaterThanOrEqual(0.66);
});

// The plate behind the digits cut the round ring (#1403), most at large text.
for (const size of [16, 32]) {
  test(`the waiting chest’s number keeps its whole ring, text at ${size} px (#1403)`, async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'a phone has the dock');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: size } });
    const chests = [{ id: 'c1', kind: 'brass', source: 'streak', source_key: '2026-11-02:7' }];
    await signedIn(page, [], [], undefined, [], { chests });
    await page.goto('/');
    const count = page.locator('.city__count');
    await expect(count).toHaveText('1');
    await page.evaluate(() => document.fonts.ready);
    const paper = await ground(count);
    const { data, width, height } = await pixels(count);
    // In from each side's middle, the first few pixels hold the ring.
    const ring = (x: number, y: number) =>
      ratio(data.slice(4 * (y * width + x)).slice(0, 3), paper);
    const [midX, midY] = [Math.floor(width / 2), Math.floor(height / 2)];
    const sides = {
      top: (i: number) => ring(midX, i),
      bottom: (i: number) => ring(midX, height - 1 - i),
      left: (i: number) => ring(i, midY),
      right: (i: number) => ring(width - 1 - i, midY),
    };
    // The picture is cut at whole px, so up to 3 of the screen’s own may stand before the ring.
    for (const [side, read] of Object.entries(sides))
      expect(
        Math.max(...[0, 1, 2, 3, 4, 5].map(read)),
        `the ring at the ${side}`,
      ).toBeGreaterThanOrEqual(3);
  });
}
