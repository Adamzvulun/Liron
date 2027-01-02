import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, GREETINGS, signedIn } from './fake-supabase.ts';
import { openStation } from './inn.ts';
import { fakeMic, record, toSayIt, voice } from './say-it.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// A second take moves nothing under the finger (#1902). One journey (#1804), on the phone: the
// screens decide. Every frame is looked at, and the reading of the choice and the check each wait,
// as on a slow line.
test.use(fakeMic);

const FIRST = (pack.items[0]?.data.words ?? []).slice(0, 4);
const ARABIC = ['نعم', 'لا', 'شكرا', 'عفوا'];
const ROWS = FIRST.map((w, i) => ({
  ...deckWord(i + 1, ARABIC[i] ?? 'كلمة', w.gloss),
  item_id: w.deck,
}));
const GUEST = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest'],
  words: { chapter: 1, cards: ['grammar:no-is'], met: FIRST.map((w) => w.deck) },
};
const YES = { recordings: { send_recordings: true } };

const SCREENS = [
  [360, 640],
  [375, 667],
  [412, 839],
] as const;
/** An answer that takes more lines than a heard word's. */
const LONG = 'بطيخ '.repeat(14).trim();
/** The recorder's buttons; `|` parts the words one button has at different times. */
const RECORDER = ['● Record again|■ Stop', '▶ Speaker', '▶ You'];
const CHECK = 'Check again|Listening…';

interface Watch {
  /** The furthest each button has been from where it stood: across, down, width, height. */
  worst: number[][];
  /** The marks on the card now are an old take's. */
  old: boolean;
  /** Old marks were on the screen, or there for a screen reader. */
  seen: boolean;
  spoken: boolean;
  /** A check was under way. */
  busy: boolean;
}
type Watched = Window & { watched: Watch };

/** Looks at every frame, from now until the next `watch`. */
const watch = (page: Page, buttons: string[]) =>
  page.evaluate((buttons) => {
    const find = (names: string) =>
      [...document.querySelectorAll('button')].find((b) =>
        names.split('|').includes(b.textContent),
      );
    const box = (names: string) => {
      const b = find(names);
      if (!b) return;
      const r = b.getBoundingClientRect();
      // Its own pressed-in look is no move: while it is held, its transform's drop is left out.
      const dip = b.matches(':active') ? new DOMMatrix(getComputedStyle(b).transform).m42 : 0;
      return [r.x, r.y - dip, r.width, r.height];
    };
    const base = buttons.map(box);
    const w: Watch = {
      worst: buttons.map(() => [0, 0, 0, 0]),
      old: false,
      seen: false,
      spoken: false,
      busy: false,
    };
    (window as unknown as Watched).watched = w;
    const look = () => {
      if ((window as unknown as Watched).watched !== w) return;
      buttons.forEach((names, i) => {
        const now = box(names);
        w.worst[i] = (w.worst[i] ?? []).map((most, k) =>
          // A button that is gone has moved as far as can be.
          Math.max(most, Math.abs((now?.[k] ?? Infinity) - (base[i]?.[k] ?? 0))),
        );
        if (find(names)?.ariaBusy) w.busy = true;
      });
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.old && texts.nextNode()) {
        const text = texts.currentNode.textContent?.trim() ?? '';
        if (!/^(Understood ✓|Not quite yet|heard|not caught|Groq wrote:)$/.test(text)) continue;
        const at = texts.currentNode.parentElement;
        if (!at?.checkVisibility({ visibilityProperty: true })) continue;
        if (at.checkVisibility({ opacityProperty: true })) w.seen = true;
        if (!at.closest('[aria-hidden="true"], [inert]')) w.spoken = true;
      }
      requestAnimationFrame(look);
    };
    look();
  }, buttons);

const marksAreOld = (page: Page, old: boolean) =>
  page.evaluate((old) => void ((window as unknown as Watched).watched.old = old), old);

const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
      ),
  );

/** What went wrong since `watch`, in words; none if nothing did. */
async function faultsAt(page: Page, where: string) {
  await frames(page);
  const w = await page.evaluate(() => (window as unknown as Watched).watched);
  const names = ['Record again/Stop', 'Speaker', 'You', 'Check again'];
  const faults = w.worst.flatMap((most, i) => {
    const off = ['sideways', 'up or down', 'wider or narrower', 'taller or shorter'].flatMap(
      (way, k) => ((most[k] ?? 0) > 1 ? [`${Math.round(most[k] ?? 0)}px ${way}`] : []),
    );
    return off.length ? [`${names[i]} ${off.join(', ')}`] : [];
  });
  if (w.seen) faults.push('old marks on the screen');
  if (w.spoken) faults.push('old marks read out');
  return faults.length ? [`${where}: ${faults.join('; ')}`] : [];
}

/** A finger on the middle of a button where it stands now; nothing is scrolled for it. */
async function tap(page: Page, name: string) {
  const button = page.getByRole('button', { name, exact: true });
  await expect(button).toBeInViewport({ ratio: 1 });
  const box = await button.boundingBox();
  if (!box) throw new Error(`${name} is not drawn`);
  // Held, as a finger does, so that frames are looked at while it is pressed, every time.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { delay: 200 });
}

const gate = () => {
  let open = () => {};
  const shut = new Promise<void>((done) => (open = done));
  return { shut, open: () => open() };
};

/** The read of the choice and the check wait at their gates; the check then hears `text`. */
async function slowLine(page: Page) {
  const line = { text: LONG, read: gate(), check: gate() };
  line.read.open();
  line.check.open();
  await page.route('**/rest/v1/profiles?*', async (route) => {
    const r = route.request();
    if (r.method() === 'GET' && r.url().includes('send_recordings')) await line.read.shut;
    await route.fallback();
  });
  await page.route('**/api/understood', async (route) => {
    await line.check.shut;
    await route.fulfill({ json: { text: line.text, left: 99 } });
  });
  return line;
}

const answer = (page: Page) => page.getByText(/Groq wrote: /).filter({ visible: true });

/** One more take on a card that has an answer, watched from “Record again” to the next answer. */
async function again(
  page: Page,
  line: Awaited<ReturnType<typeof slowLine>>,
  text: string,
  /** The choice takes so long to read that the card says so. */
  verySlow: boolean,
) {
  line.text = text;
  line.read = gate();
  line.check = gate();
  await pastDoubleTap(page);
  await watch(page, RECORDER);
  await tap(page, '● Record again');
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await marksAreOld(page, true);
  await pastDoubleTap(page);
  const read = page.waitForRequest(
    (r) => r.method() === 'GET' && r.url().includes('send_recordings'),
  );
  const sent = page.waitForRequest('**/api/understood');
  await tap(page, '■ Stop');
  await read;
  if (verySlow) await expect(page.getByText('One moment…')).toBeVisible();
  await frames(page);
  line.read.open();
  await sent;
  await frames(page);
  await marksAreOld(page, false);
  line.check.open();
  await expect(answer(page)).toHaveText(`Groq wrote: ${text}`);
  // The new answer is there for a screen reader too.
  await expect(page.getByRole('list', { name: /^Your / })).toBeVisible();
}

/** Every screen, at the bottom and at the top, a shorter answer and then a longer one. */
async function everyScreen(page: Page, card: string, word: string) {
  const line = await slowLine(page);
  await record(page);
  await expect(answer(page)).toHaveText(`Groq wrote: ${LONG}`);
  const faults: string[] = [];
  let verySlow = true;
  for (const [width, height] of SCREENS) {
    await page.setViewportSize({ width, height });
    // A height kept at another width is let go.
    await expect(page.locator('.arabic__under')).not.toHaveAttribute('style');
    for (const [scrolled, top] of [
      ['at the bottom', 1e6],
      ['at the top', 0],
    ] as const) {
      for (const [length, text] of [
        ['shorter', word],
        ['longer', LONG],
      ] as const) {
        await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), top);
        // Where the buttons are off the screen there, just far enough to have all three on it.
        await page.getByRole('button', { name: '▶ You' }).evaluate((you) => {
          const first = you.parentElement?.querySelector('button');
          const over = (first?.getBoundingClientRect().top ?? 0) - 16;
          const under = you.getBoundingClientRect().bottom - innerHeight + 16;
          window.scrollBy({ top: Math.min(0, over) + Math.max(0, under), behavior: 'instant' });
        });
        await frames(page);
        await again(page, line, text, verySlow);
        verySlow = false;
        faults.push(...(await faultsAt(page, `${card}, ${width}px ${scrolled}, ${length} answer`)));
      }
    }
  }
  // A change of height alone, as when the address bar comes and goes, keeps it.
  await page.setViewportSize({ width: 412, height: 700 });
  await frames(page);
  await expect(page.locator('.arabic__under')).toHaveAttribute('style', /min-height/);
  return faults;
}

test(
  'a second take: the recorder’s buttons and “Check again” stay where they are, and the old marks are not taken for the new',
  { tag: '@phone' },
  async ({ page, context, isMobile }) => {
    test.skip(!isMobile, 'a phone’s screens');
    test.slow();
    await signedIn(page, [], [], GUEST, ROWS, YES);
    await page.goto('/caravanserai?open=words&run=short');
    await voice(page);
    await page.getByRole('button', { name: 'Start a session' }).click();
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Say it yourself' }).click();
    const word = (await page.locator('.arabic__phrase bdi').first().innerText()).trim();
    const faults = await everyScreen(page, 'word lesson', word);
    await page.close();

    const corner = await context.newPage();
    await signedIn(corner, [], [], null, GREETINGS, YES);
    await corner.goto('/caravanserai');
    await openStation(corner, 'Common room', /Coffee corner/);
    await toSayIt(corner);
    const phrase = (await corner.locator('.arabic__phrase-ar').innerText()).trim();
    faults.push(...(await everyScreen(corner, 'coffee corner', phrase)));

    // “Check again” with no connection, on the smallest of them at 150% text (#1880).
    await corner.setViewportSize({ width: 360, height: 640 });
    await corner.addStyleTag({ content: ':root { font-size: 150% !important; }' });
    await context.setOffline(true);
    await record(corner, '● Record again');
    const check = corner.getByRole('button', { name: 'Check again' });
    await expect(check).toBeVisible();
    for (const press of ['first', 'second']) {
      await check.evaluate((b) => b.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await pastDoubleTap(corner);
      await watch(corner, [...RECORDER, CHECK]);
      await tap(corner, 'Check again');
      await corner.waitForFunction(
        () =>
          (window as unknown as Watched).watched.busy &&
          !document.querySelector('button[aria-busy]'),
      );
      await expect(corner.getByText(/^Still offline/)).toBeVisible();
      faults.push(...(await faultsAt(corner, `“Check again”, ${press} press`)));
    }

    // An old refusal is hidden while a new take is made, and its button stays.
    await pastDoubleTap(corner);
    await corner.getByRole('button', { name: '● Record again' }).click();
    await expect(corner.getByRole('button', { name: '■ Stop' })).toBeVisible();
    await expect(corner.getByText(/^Still offline/)).toBeHidden();
    await expect(check).toBeVisible();

    expect(faults).toEqual([]);
  },
);
