import type { Locator, Page } from '@playwright/test';
import { expect, roundOver, test } from './fixtures.ts';
import { GREETINGS, lessonWord, signedIn } from './fake-supabase.ts';
import { fromTheSquare, hold } from './opening.ts';
import { WORD_ROWS } from './screens.ts';
import { ARABIC_RANKS } from '../../src/subjects/arabic/ranks.ts';
import { ARABIC_ROAD, arabicSeed } from '../../src/subjects/arabic/road.ts';

// Where the focus goes in the halls (#1194 B): a keyboard or screen-reader player keeps their
// place. A screen's title is its card's heading: the hall's own h1 is hidden on a phone.

const sign = (page: Page, name: string | RegExp) =>
  page.getByRole('tabpanel').getByRole('button', {
    name: typeof name === 'string' ? new RegExp(`^${name}`) : name,
  });
const tab = (page: Page, room: string) => page.getByRole('tab', { name: new RegExp(`^${room}`) });
const title = (page: Page, name: string) =>
  page.getByRole('heading', { level: 2, name, exact: true });
const goButton = (page: Page) => page.getByRole('button', { name: 'Go', exact: true });
/** A station's way back to its hall. */
const wayBack = (page: Page) => page.getByRole('button', { name: /^← (Tower hall|Caravanserai)$/ });

async function press(page: Page, on: Locator) {
  await on.focus();
  // A player gets there by a key (Tab), which ends the guard against a doubled press.
  await page.keyboard.press('Shift');
  await page.keyboard.press('Enter');
}

/** Focused, and on the screen: a real box inside the window, with nothing over its middle. */
async function focusedInSight(target: Locator) {
  await expect(target).toBeFocused();
  await expect
    .poll(() =>
      target.evaluate((e) => {
        const r = e.getBoundingClientRect();
        const inWindow =
          r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
        const onTop = e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        return r.width > 20 && r.height > 20 && inWindow && onTop;
      }),
    )
    .toBe(true);
}

/** Words of lesson 1’s letters, for a trial that reads them. */
const LESSON_WORDS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'تبن', 'باب', 'بابا', 'بنّ'].map(
  (word, i) => lessonWord(i + 1, word, `word ${i + 1}`),
);
const TOWER = { unlocked: 3, met: ['K', 'M', 'U'] };
/** Lesson 1's letters met: Go opens the coffee corner, in the Common room. */
const INN = {
  lesson: 1,
  sessions: 1,
  met: ['letter:alef', 'letter:beh', 'letter:teh', 'letter:noon', 'letter:yeh'],
};

test('the tower by key: a station’s title on the way in, its sign on the way back', async ({
  page,
}) => {
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower');

  await press(page, sign(page, 'Instant Recognition'));
  await focusedInSight(title(page, 'Instant Recognition'));
  // A slow line back: the focus goes to the sign once the hall has loaded.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  const progress = '**/rest/v1/subject_progress?*';
  await page.route(progress, async (route) => {
    await held;
    await route.fallback();
  });
  await press(page, wayBack(page));
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  // Tabbed to meanwhile: it goes as the hall comes.
  await page.getByRole('link', { name: '← Back to the square' }).focus();
  answer();
  await focusedInSight(sign(page, 'Instant Recognition'));
  await page.unroute(progress);

  // The other room's station leads back into that room.
  await tab(page, 'Lamp room').click();
  await press(page, sign(page, 'Sending'));
  await focusedInSight(title(page, 'Send with your own hand'));
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Sending'));

  // Go, from the other room: back to the sign of what it opened, not to Go.
  await press(page, goButton(page));
  await focusedInSight(title(page, 'Add U'));
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Lessons'));
});

test('a hall opened fresh: a focus on the loading screen’s way back stays on the way back', async ({
  page,
}) => {
  await signedIn(page, [], [], TOWER);
  // The hall’s own read: the square, on the way in, doesn’t ask for it.
  const ratings = await hold(page, '**/rest/v1/skill_ratings?*');
  // A direct load waits under the opening drawing, so walk in.
  await fromTheSquare(page, '/signal-tower');
  await ratings.asked();
  await expect(page.getByText('Lighting the lamps…')).toBeVisible();
  await page.getByRole('link', { name: '← Back to the square' }).focus();
  await ratings.arrive();
  await focusedInSight(page.getByRole('link', { name: '← Square' }));
});

test('the Caravanserai by key: a station’s title on the way in, its sign on the way back', async ({
  page,
}) => {
  await signedIn(page, [], [], INN, GREETINGS);
  await page.goto('/caravanserai');

  await press(page, goButton(page));
  await focusedInSight(title(page, 'At the door'));
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Coffee corner'));

  await tab(page, 'Courtyard').click();
  for (let again = 0; again < 2; again++) {
    await press(page, sign(page, 'The echo well'));
    await focusedInSight(title(page, 'ḥ or h'));
    await press(page, wayBack(page));
    await focusedInSight(sign(page, 'The echo well'));
  }
});

test('a station opened by its address leads back to its sign, on a short screen too', async ({
  page,
}) => {
  // A phone on its side: the hall scrolls, so the sign has to be brought into sight.
  await page.setViewportSize({ width: 740, height: 360 });
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower?open=koch');
  await expect(title(page, 'Add U')).toBeVisible();
  await press(page, wayBack(page));
  await focusedInSight(sign(page, 'Lessons'));

  await signedIn(page, [], [], INN, GREETINGS);
  await page.goto('/caravanserai?open=echo');
  await expect(title(page, 'ḥ or h')).toBeVisible();
  await press(page, wayBack(page));
  // The next step is in the other room: this is the station's own.
  await focusedInSight(sign(page, 'The echo well'));
});

for (const hall of [
  {
    name: 'Signal Tower',
    url: '/signal-tower',
    state: TOWER,
    room: 'Ground floor',
    card: 'card:morse:recognition',
    open: 'recognition',
    station: 'Instant Recognition',
    heading: 'Instant Recognition',
  },
  {
    name: 'Caravanserai',
    url: '/caravanserai',
    state: INN,
    room: 'Common room',
    card: 'card:arabic:well',
    open: 'echo',
    station: 'The echo well',
    heading: 'ḥ or h',
  },
]) {
  test(`${hall.name}: after “Got it” by key, the focus is on the room, or the station’s title`, async ({
    page,
  }) => {
    // A player new to the guide: every first-visit card still waits.
    await signedIn(page, [], [], hall.state, GREETINGS, { guideSeen: ['welcome'] });
    await page.goto(hall.url);
    await expect(sign(page, /./).first()).toBeVisible();
    const gotIt = page.getByRole('button', { name: 'Got it' });
    await press(page, gotIt);
    await expect(gotIt).toHaveCount(0);
    await focusedInSight(tab(page, hall.room));

    await page.goto(`${hall.url}?open=${hall.open}`);
    await expect(title(page, hall.heading)).toBeVisible();
    await expect(page.getByRole('region', { name: `About ${hall.station}` })).toBeVisible();
    await press(page, gotIt);
    await expect(gotIt).toHaveCount(0);
    await focusedInSight(title(page, hall.heading));
  });
}

test('a tower trial just passed: the rank taken by key leaves the focus on the room', async ({
  page,
}) => {
  const all = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];
  const lastTrial = { unlocked: 41, met: all, trials: [1, 2, 3, 4] };
  await signedIn(page, [], [], lastTrial);
  await page.goto('/signal-tower');
  await press(page, sign(page, /^Face /));
  await expect(page.getByRole('button', { name: 'Face the trial' })).toBeVisible();

  // Passed, as far as the hall can tell: the gate's sign is gone and a rank is due.
  await signedIn(page, [], [], { ...lastTrial, trials: [1, 2, 3, 4, 5] });
  await page.route('**/rpc/save_session_on', (route) => route.fulfill({ status: 500, json: {} }), {
    times: 1,
  });
  await press(page, wayBack(page));
  const card = page.getByRole('dialog', { name: 'Listener' });
  const take = card.getByRole('button', { name: 'Take the rank' });
  await expect(take).toBeFocused();
  // A card takes no Enter in its first moment, so press until it does.
  const pressUntil = (answered: () => Promise<void>) =>
    expect(async () => {
      await page.keyboard.press('Enter');
      await answered();
    }).toPass({ intervals: [500] });
  // A save that fails keeps the card, and a second go works.
  await pressUntil(() => expect(card.getByRole('alert')).toBeVisible({ timeout: 1000 }));
  await expect(take).toBeFocused();
  await pressUntil(() => expect(card).toHaveCount(0, { timeout: 1000 }));
  await expect(sign(page, /^Face /)).toHaveCount(0);
  await focusedInSight(tab(page, 'Ground floor'));
});

test('the Caravanserai’s rank put off with Escape leaves the focus where it can be seen', async ({
  page,
}) => {
  const card = page.getByRole('dialog', { name: 'Guest' });
  const putOff = async () => {
    await expect(card.getByRole('button', { name: 'Take the rank' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
  };
  const waiting = { lesson: 8, done: true };
  const due = { ...waiting, guest: true };

  // On the way in, only the hidden title had the focus.
  await signedIn(page, [], [], due);
  await page.goto('/caravanserai');
  await putOff();
  await focusedInSight(page.getByRole('tab', { selected: true }));

  // Back from the gate's trial, passed: its sign is gone.
  await signedIn(page, [], [], waiting);
  await page.goto('/caravanserai');
  await press(page, sign(page, /^(Read )?The Painted Sign/));
  await expect(wayBack(page)).toBeVisible();
  await signedIn(page, [], [], due);
  await press(page, wayBack(page));
  await putOff();
  await focusedInSight(tab(page, 'Courtyard'));

  // Back from a station whose sign is still there: the card gives the focus to it.
  await signedIn(page, [], [], waiting);
  await page.goto('/caravanserai');
  await press(page, sign(page, 'The scribe’s table'));
  await expect(wayBack(page)).toBeVisible();
  await signedIn(page, [], [], due);
  await press(page, wayBack(page));
  await putOff();
  await focusedInSight(sign(page, 'The scribe’s table'));
});

test('what stays: the hall’s title on arrival, a first press’s own focus, no ring for a mouse', async ({
  page,
}) => {
  await signedIn(page, [], [], TOWER, [], { guideSeen: ['welcome'] });
  await page.goto('/');
  await page.getByRole('link', { name: /^Signal Tower: / }).press('Enter');
  const hallTitle = page.getByRole('heading', { level: 1, name: 'Signal Tower' });
  await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
  await expect(hallTitle).toBeFocused();

  const card = page.getByRole('region', { name: 'About The Signal Tower' });
  await expect(card).toBeVisible();
  await press(page, tab(page, 'Lamp room'));
  await expect(card).toHaveCount(0);
  await expect(tab(page, 'Lamp room')).toBeFocused();

  // By mouse, on a short screen: Go and back draws no ring and scrolls nothing.
  await page.setViewportSize({ width: 740, height: 360 });
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower');
  const quiet = () =>
    page.evaluate(() => ({
      ring: !!document.activeElement?.matches(':focus-visible'),
      scrolled: [...document.querySelectorAll('*')]
        .filter((e) => e.scrollTop > 0 || e.scrollLeft > 0)
        .map((e) => `${e.tagName} ${e.className}`),
    }));
  await goButton(page).click();
  await expect(title(page, 'Add U')).toBeVisible();
  expect(await quiet()).toEqual({ ring: false, scrolled: [] });
  await wayBack(page).click();
  await expect(sign(page, 'Lessons')).toBeVisible();
  expect(await quiet()).toEqual({ ring: false, scrolled: [] });
});

test('a station with nothing to do yet takes the focus on the card that says why', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 1 }, GREETINGS);
  await page.goto('/caravanserai');
  for (const [name, why] of [
    ['The slate', 'come back to the slate'],
    // With no deck for this account.
    ['The fountain', 'haven’t been loaded'],
  ] as const) {
    await tab(page, 'Courtyard').click();
    await press(page, sign(page, name));
    await focusedInSight(page.locator('p.lesson__card', { hasText: why }));
    // Read as words, not announced as an unnamed status on top.
    await expect(page.locator('p.lesson__card', { hasText: why })).not.toHaveAttribute('role');
    await press(page, wayBack(page));
    await focusedInSight(sign(page, name));
  }
});

test('the singer’s corner by key: the focus is on its own title, not the songbook’s', async ({
  page,
}) => {
  // The fifth word chapter passed, so the corner is open, and both ranks already taken.
  const open = {
    lesson: 8,
    done: true,
    guest: true,
    words: { chapter: 6, trials: [1, 2, 3, 4, 5] },
  };
  await signedIn(page, [], [], { ...open, ranks: ARABIC_RANKS.map((r) => r.id) }, GREETINGS);
  await page.goto('/caravanserai');
  await tab(page, 'Common room').click();
  await press(page, sign(page, 'The singer’s corner'));
  // A kicker’s small line, so not focusedInSight’s 20 px.
  const own = title(page, 'The singer’s corner');
  await expect(own).toBeFocused();
  await expect(own).toBeInViewport({ ratio: 1 });
});

test('a tower “Next:” by key, to another station: the focus is on its title', async ({ page }) => {
  test.setTimeout(60_000);
  await signedIn(page);
  await page.clock.install();
  await page.goto('/signal-tower?run=short');
  await press(page, sign(page, 'Instant Recognition'));
  await press(page, page.getByRole('button', { name: 'Start round' }));
  await expect(page.getByText('Which letter?')).toBeVisible({ timeout: 8000 });
  await page.getByLabel('Letter keys').getByRole('button', { name: 'K', exact: true }).click();
  await roundOver(page);
  await press(page, page.getByRole('button', { name: /^Next: Hear your first/ }));
  await focusedInSight(title(page, 'Hear K and M'));
});

test('a trial failed, “Next:” by key back onto the trial: the focus is on its title again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const step = ARABIC_ROAD.findIndex((s) => s.door === 'trial');
  await signedIn(page, [], [], arabicSeed(step) as object, LESSON_WORDS);
  await page.goto('/caravanserai');
  await press(page, goButton(page));
  await press(page, page.getByRole('button', { name: 'Read the sign' }));
  // The first choice every time: a fail.
  const next = page.getByRole('button', { name: /^Next: / });
  const choice = page.locator('.arabic__question').getByRole('group').getByRole('button').first();
  const thisOne = page.getByRole('button', { name: /^This one/ });
  for (;;) {
    await expect(next.or(choice)).toBeVisible();
    if (await next.isVisible()) break;
    await choice.click();
    // A recording is played first, then confirmed.
    if (await thisOne.isVisible()) await thisOne.click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await press(page, next);
  await expect(page.getByRole('button', { name: 'Read the sign' })).toBeVisible();
  await focusedInSight(page.getByRole('heading', { level: 2 }));
});

test('a title that takes the focus keeps its words where they were', async ({ page }) => {
  const open = { lesson: 8, done: true, guest: true, ranks: ARABIC_RANKS.map((r) => r.id) };
  await signedIn(page, [], [], open, GREETINGS);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/caravanserai?open=chat');
  const own = title(page, 'Who will you sit with?');
  // The app gives it the focus on the way in: wait, or that arrives after ours has left.
  await expect(own).toBeFocused();
  await wayBack(page).focus();
  const words = () =>
    own.evaluate((h) => {
      const range = document.createRange();
      range.selectNodeContents(h);
      return [...range.getClientRects()].map((r) => [r.x, r.y, r.width, r.height].map(Math.round));
    });
  // As narrow as leaves the words 6 px to spare in their card, on one line, whatever the font.
  await page.evaluate(() => document.fonts.ready);
  await page.setViewportSize({ width: 600, height: 800 });
  const [[, , wide]] = await words();
  await page.setViewportSize({ width: 320, height: 800 });
  // The card’s room for words at 320 px; the rest of the window is frame.
  const room = await own.evaluate((h) => {
    const card = h.parentElement as HTMLElement;
    const s = getComputedStyle(card);
    return card.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  });
  await page.setViewportSize({ width: 320 - room + wide + 6, height: 800 });
  const before = await words();
  expect(before).toHaveLength(1);

  await own.focus();
  await expect(own).toHaveCSS('outline-style', 'solid');
  expect(await words()).toEqual(before);
});

for (const hall of [
  { url: '/signal-tower', state: TOWER, station: 'Instant Recognition', other: 'Lessons' },
  { url: '/caravanserai', state: INN, station: 'The echo well', other: 'The fountain' },
]) {
  test(`${hall.url}: a press doubled or held on the way back stays in the hall`, async ({
    page,
  }) => {
    await signedIn(page, [], [], hall.state, GREETINGS);
    await page.clock.install();
    await page.goto(hall.url);
    if (hall.url === '/caravanserai') await tab(page, 'Courtyard').click();
    const station = sign(page, hall.station);
    const enter = async () => {
      await press(page, station);
      await expect(wayBack(page)).toBeVisible();
    };
    await enter();
    // Stopped, so a slow runner can’t part the two presses; `runFor` is the pause between them.
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

    for (const [key, apart] of [
      ['Enter', 60],
      ['Enter', 250],
      ['Space', 250],
    ] as const) {
      await page.clock.runFor(400);
      await wayBack(page).focus();
      await page.keyboard.press(key);
      await expect(station).toBeFocused();
      await page.clock.runFor(apart);
      await page.keyboard.press(key);
      await expect(wayBack(page)).toHaveCount(0);
      // A fresh press works at once.
      await page.clock.runFor(400);
      await enter();
    }

    // Held: it repeats on the sign, however long.
    await page.clock.runFor(400);
    await wayBack(page).focus();
    await page.keyboard.down('Enter');
    await expect(station).toBeFocused();
    await page.clock.runFor(600);
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await expect(wayBack(page)).toHaveCount(0);
    await page.clock.runFor(400);
    await enter();

    // Another control, reached at once, isn’t swallowed.
    await page.clock.runFor(400);
    await press(page, wayBack(page));
    await expect(station).toBeFocused();
    await press(page, sign(page, hall.other));
    await expect(wayBack(page)).toBeVisible();
  });
}

test('the coffee corner’s “Next:” back onto itself: the focus is on its title again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const at = ARABIC_ROAD.findIndex((s) => s.door === 'phrases');
  await signedIn(page, [], [], arabicSeed(at) as object, GREETINGS);
  await page.goto('/caravanserai?open=phrases');
  const next = page.getByRole('button', { name: /^Next: Learn the greetings/ });
  const done = page.getByRole('button', { name: 'Another round' });
  const steps = [
    page.getByRole('button', { name: /^(Meet the phrases|Next|Start practice|Close enough)$/ }),
    page.getByRole('group', { name: 'Choices' }).getByRole('button').first(),
  ] as const;
  const step = steps[0].or(steps[1]);
  for (;;) {
    await expect(done.or(step).first()).toBeVisible();
    if (await done.isVisible()) break;
    await ((await steps[0].isVisible()) ? steps[0] : steps[1]).click();
  }
  await expect(next).toBeVisible();
  await press(page, next);
  await expect(next).toHaveCount(0);
  await focusedInSight(page.locator('.lesson h2'));
});

test('the Koch lesson’s “Next run”: the focus is on the run’s heading', async ({ page }) => {
  test.setTimeout(60_000);
  await signedIn(page, [], [], TOWER);
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  const next = page.getByRole('button', { name: 'Next run' });
  await expect(next).toBeVisible({ timeout: 20_000 });
  await press(page, next);
  await expect(next).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /^Listening/ })).toBeFocused();
});

test('the scribe’s table mid-lesson: the focus is on the card’s heading, with its ring', async ({
  page,
}) => {
  // Begun: a new player gets the start card, which has a title of its own.
  await signedIn(page, [], [], { sessions: 1 }, LESSON_WORDS);
  await page.goto('/caravanserai');
  await press(page, sign(page, 'The scribe’s table'));
  const own = title(page, 'Meet a letter · 1 of 8');
  // Not `focusedInSight`: this small line is under 20 px high.
  await expect(own).toBeFocused();
  await expect(own).toBeInViewport();
  await expect(own).toHaveCSS('outline-style', 'solid');
});

test('a station whose card has no heading: the region has the focus, named as its sign, its ring on the card', async ({
  page,
}) => {
  // A phone, where the hall’s own title is hidden and so doesn’t take the place.
  await page.setViewportSize({ width: 390, height: 844 });
  // A regular’s trial asked for before its chapter is passed: the card only says so.
  await signedIn(page, [], [], { lesson: 8, done: true, guest: true }, WORD_ROWS);
  await page.goto('/caravanserai?open=regular');
  const station = page.getByRole('region', { name: 'The innkeeper’s table' });
  await expect(station.getByText(/^Not yet: pass the chapter/)).toBeVisible();
  await expect(station.getByRole('heading')).toHaveCount(0);
  await expect(station).toBeFocused();
  await expect(station).toHaveCSS('outline-style', 'none');
  await expect(station.locator('.lesson__card')).toHaveCSS('outline-style', 'solid');
});

test('a title brought into sight from below brings its ring too', async ({ page }) => {
  await signedIn(page, [], [], TOWER);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/signal-tower');
  await press(page, sign(page, 'Lessons'));
  const own = title(page, 'Add U');
  await expect(own).toBeFocused();
  const bottom = await own.evaluate((h) => h.getBoundingClientRect().bottom + scrollY);
  await press(page, wayBack(page));
  // A window that ends a little above the title, so it has to be scrolled to.
  await page.setViewportSize({ width: 320, height: Math.round(bottom) - 20 });
  await press(page, sign(page, 'Lessons'));
  await focusedInSight(own);
  // The ring reaches 7 px past the title.
  expect(
    await own.evaluate((h) => innerHeight - h.getBoundingClientRect().bottom),
  ).toBeGreaterThanOrEqual(7);
});
