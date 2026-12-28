import type { Page } from '@playwright/test';
import { expect, leftBeforeTheMiss, removedByRelease, test } from './fixtures.ts';
import { openStation } from './inn.ts';
import own from '../../content/arabic/own-sentences.json' with { type: 'json' };
import questline from '../../content/arabic/questline.json' with { type: 'json' };
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { secondTap } from './second-tap.ts';
import { movesNoButton, payContract } from './contract-paid.ts';

// The Stranger at the Gate (tasks 4.2 and 4.3, #334, #335; ADR 0047): the Long Road In's finale.
// The partner function is mocked: the innkeeper's lines and the judge's verdict here are ours.
// With Math.random at 0 the stranger is the first in content: نور, Nūr.
const MEANING = new Map(own.items.map((i) => [i.data.arabic, i.data.english]));
const regulars = questline.items.filter((i) => i.type === 'regular');
const storyteller = {
  lesson: 8,
  done: true,
  guest: true,
  ranks: ['guest', 'traveler', 'neighbor', 'friend', 'local', 'storyteller'],
  words: {
    met: own.items.map((i) => i.data.word),
    chapter: regulars.length + 1,
    done: true,
    // Every regular's trial faced, all of them.
    trials: regulars.map((r) => r.data.number),
  },
  chat: { name: 'Sami', hebrew: false },
};
const PASS = { understood: true, answered: true, keptGoing: true, why: 'A real story, told well.' };
const SHORT = { ...PASS, keptGoing: false, why: 'Single words: the story never got going.' };

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

interface Ask {
  kind: string;
  turns: { who: string; text: string }[];
}

/** The partner: the innkeeper asks, the judge gives `verdict`. */
async function table(page: Page, verdict: object) {
  const asked: Ask[] = [];
  await page.route('**/api/partner', async (route) => {
    const ask = route.request().postDataJSON() as Ask;
    asked.push(ask);
    const text = ask.kind === 'inn-judge' ? JSON.stringify(verdict) : 'حلو! وبعدين؟';
    await route.fulfill({ json: { text, left: 50 } });
  });
  return asked;
}

/** Reads every line of the guest book right. */
async function readBook(page: Page) {
  const lines = page.locator('fieldset');
  await expect(lines).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const arabic = (await lines.nth(i).locator('legend').innerText()).trim();
    const english = MEANING.get(arabic);
    if (!english) throw new Error(`no meaning for ${arabic}`);
    await lines.nth(i).getByLabel(english, { exact: true }).check();
  }
  await page.getByRole('button', { name: 'Read it to them' }).click();
}

/** Writes `word` on the pad, cell by cell, from the glyph drawn in the page's own font. */
async function writeName(page: Page, word: string) {
  const pad = page.getByLabel('Write the letter here');
  await expect(pad).toBeVisible();
  const cells = await pad.evaluate(async (c: HTMLCanvasElement, w: string) => {
    const font = `700 ${Math.round(c.width * 0.78)}px "Noto Naskh Arabic"`;
    await document.fonts.load(font, w);
    const off = document.createElement('canvas');
    off.width = c.width;
    off.height = c.height;
    const g = off.getContext('2d');
    if (!g) return [];
    g.font = font;
    const wide = g.measureText(w).width;
    if (wide > c.width * 0.86)
      g.font = `700 ${Math.round((c.width * 0.78 * c.width * 0.86) / wide)}px "Noto Naskh Arabic"`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const m = g.measureText(w);
    const up = m.actualBoundingBoxAscent || c.width * 0.4;
    const down = m.actualBoundingBoxDescent || 0;
    g.fillText(w, c.width / 2, c.height / 2 + (up - down) / 2);
    const n = 32;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const on = new Set<number>();
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++)
        if ((d[(y * c.width + x) * 4 + 3] ?? 0) > 0)
          on.add(Math.floor((y * n) / c.height) * n + Math.floor((x * n) / c.width));
    return [...on].map((j) => [((j % n) + 0.5) / n, (Math.floor(j / n) + 0.5) / n]);
  }, word);
  const box = await pad.boundingBox();
  if (!box) throw new Error('no pad');
  for (const [x, y] of cells) {
    const px = box.x + (x ?? 0) * box.width;
    const py = box.y + (y ?? 0) * box.height;
    await page.mouse.move(px, py);
    await page.mouse.down();
    await page.mouse.move(px + 1, py);
    await page.mouse.up();
  }
  await page.getByRole('button', { name: 'Check' }).click();
}

/** Tells `n` lines of your story. */
async function tell(page: Page, n: number) {
  const line = page.getByLabel('Your line, in Arabic');
  for (let i = 0; i < n; i++) {
    await expect(page.getByRole('button', { name: 'Say it' })).toBeVisible();
    await line.fill('أنا من حيفا وبحب البحر');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.getByText(`${i + 1} of 8`, { exact: false })).toBeVisible();
    // The count shows before the reply: until it is in, “That’s my story” is busy, and a key or
    // a tap sent to it is lost.
    await expect(page.locator('.arabic__typing')).toHaveCount(0);
  }
}

/** A table whose first judge calls answer `failures` in turn, then pass the story. */
async function failingJudge(page: Page, failures: { status?: number; json: object }[]) {
  const asked: Ask[] = [];
  await page.route('**/api/partner', async (route) => {
    const ask = route.request().postDataJSON() as Ask;
    asked.push(ask);
    if (ask.kind !== 'inn-judge')
      return route.fulfill({ json: { text: 'حلو! وبعدين؟', left: 50 } });
    return route.fulfill(failures.shift() ?? { json: { text: JSON.stringify(PASS), left: 50 } });
  });
  return asked;
}

/** Through the book and the slate, then `n` lines told. */
async function toStory(page: Page, n: number) {
  await signedIn(page, [], [], storyteller);
  await page.goto('/caravanserai?open=gate');
  await page.getByRole('button', { name: 'Go to the gate' }).click();
  await readBook(page);
  await writeName(page, 'نور');
  await page.getByRole('button', { name: 'Write it in the book' }).click();
  await tell(page, n);
}

test.describe('The Stranger at the Gate, the Long Road In’s finale', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Math.random = () => 0;
    });
  });

  test('stays shut until you are a Storyteller', async ({ page }) => {
    await signedIn(page, [], [], { ...storyteller, ranks: ['guest'] });
    await page.goto('/caravanserai?open=gate');
    await expect(page.getByRole('heading', { name: 'The Stranger at the Gate' })).toBeVisible();
    await expect(page.getByText('Opens once you are a Storyteller.')).toBeVisible();
    await expect(page.locator('.hall-backdrop[data-hall="inn"] picture img')).toHaveClass(
      /place-picture--in/,
    );
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toHaveCount(0);
  });

  test('the courtyard’s gate leads a Storyteller to the finale', async ({ page }) => {
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai');
    // Anchored: the chapter's name in the bar holds the same words.
    await openStation(page, 'Courtyard', /^The Stranger at the Gate/);
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toBeVisible();
  });

  test('a gate whose book a release moved is ready again after one reload (#990)', async ({
    page,
  }) => {
    await signedIn(page, [], [], storyteller);
    const seen = await removedByRelease(page, '**/assets/ownSentences-*.js');
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await expect.poll(() => seen.loads).toBe(2);
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    expect(seen).toEqual({ loads: 2, missed: 1 });
  });

  test('a gate left before its book went missing doesn’t reload the courtyard (#990)', async ({
    page,
  }) => {
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    const go = page.getByRole('button', { name: 'Go to the gate' });
    await go.waitFor();
    await leftBeforeTheMiss(page, '**/assets/ownSentences-*.js', {
      open: () => go.click(),
      leave: () => page.getByRole('button', { name: '← Caravanserai' }).click(),
    });
  });

  test('read, write, tell: the finale, saved with its event', async ({ page }) => {
    test.setTimeout(90_000);
    const sent = saves(page);
    const asked = await table(page, PASS);
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await expect(page.getByText(/the judge are an AI \(Groq\)/)).toBeVisible();
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    // A double tap's second half ticks nothing in the book (#1217).
    const tick = page.locator('fieldset label').first();
    await secondTap(page, tick);
    await expect(tick.getByRole('radio')).not.toBeChecked();
    await readBook(page);

    await expect(page.getByText('My name is Nūr', { exact: false })).toBeVisible();
    await writeName(page, 'نور');
    await page.getByRole('button', { name: 'Write it in the book' }).click();

    await expect(page.getByText('حلو! وبعدين؟')).toBeVisible();
    expect(asked[0]).toMatchObject({ kind: 'inn-story', learner: { name: 'Sami' }, turns: [] });
    await tell(page, 6);
    await page.getByRole('button', { name: 'That’s my story' }).click();

    await expect(page.getByRole('img', { name: /The full table at night/ })).toBeVisible();
    await expect(page.getByText('You are Keeper of the Table.', { exact: false })).toBeVisible();
    const judged = asked.find((a) => a.kind === 'inn-judge');
    expect(judged?.turns.filter((t) => t.who === 'you')).toHaveLength(6);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([{ kind: 'trial-stranger-at-the-gate', count: 1 }]);
    expect((sent[0]?.p_state as { finale: boolean }).finale).toBe(true);
    await page.getByRole('button', { name: 'The table is never empty: sit and talk' }).click();
    await expect(page.getByRole('heading', { name: 'Who will you sit with?' })).toBeVisible();
    await expect(page.locator('.hall-backdrop[data-hall="inn"] picture img')).toHaveClass(
      /place-picture--in/,
    );
  });

  test('the finale says the contract its save paid (#1414, 99)', async ({ page }) => {
    test.setTimeout(90_000);
    await table(page, PASS);
    await signedIn(page, [], [], storyteller);
    await payContract(page);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    await writeName(page, 'نور');
    await page.getByRole('button', { name: 'Write it in the book' }).click();
    await tell(page, 6);
    await page.getByRole('button', { name: 'That’s my story' }).click();
    const said = page.getByText('Daily contract done: +10 gold.');
    await expect(said).toBeVisible();
    await movesNoButton(said);
  });

  test('a story that never got going: not tonight, with the judge’s reasons, and no event', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const sent = saves(page);
    await table(page, SHORT);
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    await writeName(page, 'نور');
    await page.getByRole('button', { name: 'Write it in the book' }).click();
    await tell(page, 6);
    await page.getByRole('button', { name: 'That’s my story' }).click();

    await expect(page.getByRole('heading', { name: 'Not tonight' })).toBeVisible();
    await expect(page.getByText(SHORT.why)).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'You kept it going' })).toContainText(
      'Not yet',
    );
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([]);
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('a wrong scribble for the name: the stranger tilts their head, and you try again', async ({
    page,
  }) => {
    await table(page, PASS);
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    const pad = page.getByLabel('Write the letter here');
    const box = await pad.boundingBox();
    if (!box) throw new Error('no pad');
    await page.mouse.move(box.x + 20, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 40, box.y + 30, { steps: 4 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Check' }).click();
    await expect(page.getByText('That isn’t quite their name.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Try 2 of 3', { exact: false })).toBeVisible();
  });

  // High contrast paints a plate behind each line of text, which can reach past its line (#1217).
  test('in high contrast, the line after a right name stands clear of Clear (#1217)', async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    await writeName(page, 'نور');
    const good = page.getByText('The stranger nods.', { exact: false });
    await expect(good).toBeVisible();
    // The Arabic name's letters stand taller than the line, and the plate with them.
    const overlap = await good.evaluate((line) => {
      const clear = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Clear');
      const words = document.createRange();
      words.selectNodeContents(line);
      const top = Math.min(...[...words.getClientRects()].map((r) => r.top));
      return (clear?.getBoundingClientRect().bottom ?? Infinity) - top;
    });
    expect(overlap).toBeLessThanOrEqual(0);
  });

  test('when today’s lines run out mid-story, it says so, and saves nothing', async ({ page }) => {
    test.setTimeout(90_000);
    const sent = saves(page);
    let told = 0;
    await page.route('**/api/partner', async (route) => {
      told += 1;
      // The innkeeper's opening, then one reply, then the player's lines for today are spent.
      if (told <= 2) await route.fulfill({ json: { text: 'حلو! وبعدين؟', left: 1 } });
      else await route.fulfill({ status: 429, json: { error: 'daily-limit' } });
    });
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    await writeName(page, 'نور');
    await page.getByRole('button', { name: 'Write it in the book' }).click();
    await tell(page, 1);
    await page.getByLabel('Your line, in Arabic').fill('وبعدين رحت على السوق');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(
      page.getByText('You’ve used today’s lines at the inn. Come back tomorrow and tell it again.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to the gate' }).click();
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  const lost = [
    {
      name: 'can’t be fetched',
      failure: { status: 502, json: { error: 'failed' } },
      lines: 6,
      bubbles: 13,
    },
    {
      // The eighth line sends the story to the table by itself.
      name: 'can’t be read',
      failure: { json: { text: 'Well told!', left: 50 } },
      lines: 8,
      bubbles: 16,
    },
  ];
  for (const { name, failure, lines, bubbles } of lost) {
    test(`a verdict that ${name} keeps the story, to ask again (#1410)`, async ({ page }) => {
      test.setTimeout(90_000);
      const sent = saves(page);
      const asked = await failingJudge(page, [failure, failure]);
      await toStory(page, Math.min(lines, 7));
      if (lines === 8) {
        await page.getByLabel('Your line, in Arabic').fill('وبعدين رحت على السوق');
        await page.getByRole('button', { name: 'Say it' }).click();
      }
      const finish = page.getByRole('button', { name: 'That’s my story' });
      // The eighth line has asked already.
      if (lines < 8) await finish.press('Enter');
      const line = page.getByText('No verdict came. You can ask again.');
      await expect(line).toBeVisible();
      // The pressed button is gone: the focus is on what happened, which reads it out.
      await expect(line).toBeFocused();
      await expect(page.locator('.arabic__chat').getByRole('status')).toBeEmpty();
      await expect(page.locator('.arabic__bubble')).toHaveCount(bubbles);
      // Fails again, asks again.
      await finish.press('Enter');
      await expect.poll(() => asked.filter((a) => a.kind === 'inn-judge').length).toBe(2);
      await expect(line).toBeFocused();
      await expect(page.locator('.arabic__bubble')).toHaveCount(bubbles);
      expect(sent).toHaveLength(0);
      await finish.press('Enter');
      await expect(page.getByRole('img', { name: /The full table at night/ })).toBeVisible();
      const judged = asked.filter((a) => a.kind === 'inn-judge');
      expect(judged).toHaveLength(3);
      expect(judged[2]?.turns).toEqual(judged[0]?.turns);
      await expect.poll(() => sent.length).toBe(1);
    });
  }

  const shut = [
    ['daily-limit', 'You’ve used today’s lines at the inn. Come back tomorrow and tell it again.'],
    ['not-set-up', 'The table can’t hear stories on this site right now.'],
  ] as const;
  for (const [error, said] of shut) {
    test(`a verdict refused (${error}) says so, with no asking again (#1410)`, async ({ page }) => {
      test.setTimeout(90_000);
      const sent = saves(page);
      await failingJudge(page, [{ status: 429, json: { error } }]);
      await toStory(page, 6);
      await page.getByRole('button', { name: 'That’s my story' }).click();
      await expect(page.getByText(said)).toBeVisible();
      await expect(page.locator('.arabic__bubble')).toHaveCount(13);
      await expect(page.getByRole('button', { name: 'Back to the gate' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'That’s my story' })).toHaveCount(0);
      expect(sent).toHaveLength(0);
    });
  }

  test.describe('by touch', () => {
    test.use({ hasTouch: true });
    // On the shorter one the second tap lands on “That’s my story”, on the taller on the way out.
    for (const [width, height] of [
      [320, 568],
      [360, 640],
    ] as const) {
      test(`a double tap on a verdict lost at once keeps the story, ${width}x${height} (#1410)`, async ({
        page,
      }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width, height });
        await failingJudge(page, []);
        await toStory(page, 6);
        // The first two verdicts fail inside the page, with no trip to the test: the guard's half
        // second runs from the first tap, and the lost verdict has to be drawn within it.
        await page.evaluate(() => {
          const real = window.fetch.bind(window);
          let judged = 0;
          window.fetch = (input, init) => {
            if (typeof init?.body !== 'string' || !init.body.includes('"inn-judge"'))
              return real(input, init);
            document.body.dataset.judged = String(++judged);
            return judged > 2
              ? real(input, init)
              : Promise.resolve(Response.json({ error: 'failed' }, { status: 502 }));
          };
        });
        const judged = page.locator('body');
        const finish = page.getByRole('button', { name: 'That’s my story' });
        const line = page.getByText('No verdict came. You can ask again.');
        const doubleTap = async () => {
          await finish.scrollIntoViewIfNeeded();
          const at = await finish.boundingBox();
          if (!at) throw new Error('no button');
          const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
          // The second tap is made in the page, on whatever button the lost verdict draws under
          // that spot, as soon as it is drawn (#1394).
          await page.evaluate(
            ([x, y]) => {
              delete document.body.dataset.tappedAgain;
              const first = document.elementFromPoint(x, y)?.closest('button');
              new MutationObserver((_, watch) => {
                const under = document.elementFromPoint(x, y)?.closest('button');
                const card = document.querySelector('.arabic__chat');
                if (!under?.closest('.lesson__actions') || under === first) return;
                if (!card?.textContent.includes('No verdict came')) return;
                watch.disconnect();
                document.body.dataset.tappedAgain = 'yes';
                const tap = {
                  bubbles: true,
                  cancelable: true,
                  detail: 1,
                  clientX: x,
                  clientY: y,
                };
                for (const type of ['mousedown', 'mouseup', 'click'])
                  under.dispatchEvent(new MouseEvent(type, tap));
              }).observe(document.body, { childList: true, subtree: true });
            },
            [x, y] as const,
          );
          await page.touchscreen.tap(x, y);
          await expect(page.locator('body')).toHaveAttribute('data-tapped-again', 'yes');
          // A deliberate tap comes later than a double tap's half second.
          await page.waitForTimeout(600);
        };
        // From the story as it is told, then from the lost verdict's own button.
        for (const round of [1, 2]) {
          await doubleTap();
          // A second ask would show the table talking first: wait for what it ends in.
          await expect(line).toBeVisible();
          await expect(page.locator('.arabic__bubble')).toHaveCount(13);
          await expect(judged).toHaveAttribute('data-judged', String(round));
        }
        await finish.tap();
        await expect(page.getByRole('img', { name: /The full table at night/ })).toBeVisible();
      });
    }
  });

  const elsewhere = [
    [502, 'failed', 'No verdict came. You can ask again.'],
    [
      429,
      'daily-limit',
      'You’ve used today’s lines at the inn. Come back tomorrow and tell it again.',
    ],
  ] as const;
  for (const [status, error, said] of elsewhere) {
    test(`the focus on a line while the table talks: ${error} is still announced (#1410)`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await failingJudge(page, []);
      let answer = () => {};
      const held = new Promise<void>((done) => (answer = done));
      await page.route('**/api/partner', async (route) => {
        if ((route.request().postDataJSON() as Ask).kind !== 'inn-judge') return route.fallback();
        await held;
        await route.fulfill({ status, json: { error } });
      });
      await toStory(page, 6);
      const news = page.locator('.arabic__chat').getByRole('status');
      await expect(news).toBeEmpty();
      await page.getByRole('button', { name: 'That’s my story' }).click();
      const innkeeper = page.locator('.arabic__bubble--them button').first();
      await innkeeper.click();
      await expect(innkeeper).toBeFocused();
      answer();
      await expect(news).toHaveText(said);
      await expect(innkeeper).toBeFocused();
    });
  }

  // At the browser's own size, on each project: the list has a scroll of its own (#1217).
  test('a word too long for its bubble fits in the story chat at 200% text (#1217)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    /** Made up, and wider than a computer's card too: no line holds it. */
    const endless = 'والمستشفيـاتـنـاوالمايكرووويفاتكم'.repeat(2);
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: `هاد ${endless}`, left: 50 } }),
    );
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    await readBook(page);
    await writeName(page, 'نور');
    await page.getByRole('button', { name: 'Write it in the book' }).click();
    await page.getByLabel('Your line, in Arabic').fill(endless);
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.locator('.arabic__bubble:not(.arabic__typing)')).toHaveCount(3);
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await expect
      .poll(() =>
        page.locator('.arabic__chat-lines').evaluate((el) => el.scrollWidth - el.clientWidth),
      )
      .toBe(0);
  });
});
