import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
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

  // The browser puts the scroll back after its Back: the question stays in the window (#1416).
  test('the browser’s Back on a scrolled guest book asks where the player can see it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, [], [], storyteller);
    await page.goto('/caravanserai?open=gate');
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    const lines = page.locator('fieldset');
    for (let i = 0; i < 3; i++) await lines.nth(i).locator('label').first().click();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const asks = page.getByText(/go back again to leave/i);
    await page.goBack();
    // Past the step forward, which brings back the entry’s own scroll.
    await page.waitForTimeout(600);
    await expect(asks).toBeInViewport({ ratio: 1 });
    await page.goBack();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
  });

  test('read, write, tell: from the courtyard to the finale, saved with its event', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    // High contrast paints a plate behind each line of text, which can reach past its line (#1217).
    await page.emulateMedia({ forcedColors: 'active' });
    const sent = saves(page);
    const asked = await table(page, PASS);
    await signedIn(page, [], [], storyteller);
    await payContract(page);
    await page.goto('/caravanserai');
    // Anchored: the chapter's name in the bar holds the same words.
    await openStation(page, 'Courtyard', /^The Stranger at the Gate/);
    await expect(page.getByText(/the judge are an AI \(Groq\)/)).toBeVisible();
    await page.getByRole('button', { name: 'Go to the gate' }).click();
    // A double tap's second half ticks nothing in the book (#1217).
    const tick = page.locator('fieldset label').first();
    await secondTap(page, tick);
    await expect(tick.getByRole('radio')).not.toBeChecked();
    await readBook(page);

    await expect(page.getByText('My name is Nūr', { exact: false })).toBeVisible();
    await writeName(page, 'نور');
    const good = page.getByText('The stranger nods.', { exact: false });
    await expect(good).toBeVisible();
    // The Arabic name's letters stand taller than the line, and the plate with them: Clear stays
    // above it (#1217).
    const overlap = await good.evaluate((line) => {
      const clear = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Clear');
      const words = document.createRange();
      words.selectNodeContents(line);
      const top = Math.min(...[...words.getClientRects()].map((r) => r.top));
      return (clear?.getBoundingClientRect().bottom ?? Infinity) - top;
    });
    expect(overlap).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Write it in the book' }).click();

    await expect(page.getByText('حلو! وبعدين؟')).toBeVisible();
    expect(asked[0]).toMatchObject({ kind: 'inn-story', learner: { name: 'Sami' }, turns: [] });
    await tell(page, 6);
    await page.getByRole('button', { name: 'That’s my story' }).click();

    await expect(page.getByRole('img', { name: /The full table at night/ })).toBeVisible();
    await expect(page.getByText('You are Keeper of the Table.', { exact: false })).toBeVisible();
    // The finale says the contract its save paid (#1414, 99).
    const paid = page.getByText('Daily contract done: +10 gold.');
    await expect(paid).toBeVisible();
    await movesNoButton(paid);
    const judged = asked.find((a) => a.kind === 'inn-judge');
    expect(judged?.turns.filter((t) => t.who === 'you')).toHaveLength(6);
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_events).toEqual([{ kind: 'trial-stranger-at-the-gate', count: 1 }]);
    expect((sent[0]?.p_state as { finale: boolean }).finale).toBe(true);
    await page.getByRole('button', { name: 'The table is never empty: sit and talk' }).click();
    await expect(page.getByRole('heading', { name: 'Who will you sit with?' })).toBeVisible();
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

  test('when today’s lines run out mid-story, it says so, offers no verdict, and saves nothing', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const sent = saves(page);
    let told = 0;
    await page.route('**/api/partner', async (route) => {
      told += 1;
      // The innkeeper's opening and five replies; then the player's lines for today are spent.
      if (told <= 6) await route.fulfill({ json: { text: 'حلو! وبعدين؟', left: 1 } });
      else await route.fulfill({ status: 429, json: { error: 'daily-limit' } });
    });
    await toStory(page, 5);
    await page.getByLabel('Your line, in Arabic').fill('وبعدين رحت على السوق');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(
      page.getByText('You’ve used today’s lines at the inn. Come back tomorrow and tell it again.'),
    ).toBeVisible();
    // Six lines are enough to be judged, but the table would refuse that too.
    await expect(page.getByRole('button', { name: 'That’s my story' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to the gate' }).click();
    await expect(page.getByRole('button', { name: 'Go to the gate' })).toBeVisible();
    expect(sent).toHaveLength(0);
  });

  test('a verdict that can’t be fetched or read keeps the story, to ask again (#1410)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const sent = saves(page);
    const asked = await failingJudge(page, [
      { status: 502, json: { error: 'failed' } },
      { json: { text: 'Well told!', left: 50 } },
    ]);
    await toStory(page, 7);
    // The eighth line sends the story to the table by itself.
    await page.getByLabel('Your line, in Arabic').fill('وبعدين رحت على السوق');
    await page.getByRole('button', { name: 'Say it' }).click();
    const finish = page.getByRole('button', { name: 'That’s my story' });
    const line = page.getByText('No verdict came. You can ask again.');
    await expect(line).toBeVisible();
    // The pressed button is gone: the focus is on what happened, which reads it out.
    await expect(line).toBeFocused();
    await expect(page.locator('.arabic__chat').getByRole('status')).toBeEmpty();
    await expect(page.locator('.arabic__bubble')).toHaveCount(16);
    // Fails again, unreadable this time, and asks again.
    await finish.press('Enter');
    await expect.poll(() => asked.filter((a) => a.kind === 'inn-judge').length).toBe(2);
    await expect(line).toBeFocused();
    await expect(page.locator('.arabic__bubble')).toHaveCount(16);
    expect(sent).toHaveLength(0);
    await finish.press('Enter');
    await expect(page.getByRole('img', { name: /The full table at night/ })).toBeVisible();
    const judged = asked.filter((a) => a.kind === 'inn-judge');
    expect(judged).toHaveLength(3);
    expect(judged[2]?.turns).toEqual(judged[0]?.turns);
    await expect.poll(() => sent.length).toBe(1);
  });

  test.describe('by touch', () => {
    test.use({ hasTouch: true });
    // At this size the second tap lands on the way out, where the story would be lost.
    test(
      'a double tap on a verdict lost at once keeps the story (#1410)',
      { tag: '@phone' },
      async ({ page }) => {
        test.setTimeout(90_000);
        await page.setViewportSize({ width: 360, height: 640 });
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
      },
    );
  });

  // The narrowest phone: the list has a scroll of its own (#1217).
  test(
    'a word too long for its bubble fits in the story chat at 200% text (#1217)',
    { tag: '@phone' },
    async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 320, height: 568 });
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
    },
  );
});
