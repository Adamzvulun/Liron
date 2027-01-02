import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { doublePress } from './second-tap.ts';
import {
  FAKE_SUPABASE_URL,
  pathWord,
  signedIn,
  type SaveSessionArgs,
  type SubjectCall,
} from './fake-supabase.ts';
import { movesNoButton } from './contract-paid.ts';
import { ECHO_POOL } from '../../src/subjects/arabic/words.ts';
import { MAX_TYPED, tipId } from '../../src/subjects/arabic/chat/innChat.ts';

// Sit and talk at the innkeeper's table (E17, ADR 0038). The partner function is mocked: the
// regular's lines here are ours, not a model's.
const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'], chat: { hebrew: false } };

interface InnAsk {
  kind: string;
  regular: number;
  learner: { name: string };
  told: string[];
  met: number;
  turns: { who: string; text: string }[];
}

test.describe('Sit and talk at the inn (E17)', () => {
  test('sitting down by Enter leaves the keyboard at the table (#1194)', async ({ page }) => {
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: 'أهلا وسهلا!', left: 58 } }),
    );
    await signedIn(page, [], [], GUEST);
    await page.goto('/caravanserai?open=chat');
    await page.getByLabel('The name they know you by').fill('Adam');
    await page.getByRole('button', { name: /Salim the carter/ }).focus();
    // The station's own wait for a place to focus may still be on, and would hide the fault: any
    // change on the screen, with the focus moved on, ends it.
    await page.evaluate(() => document.body.append(document.createElement('i')));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Talking with Salim the carter' })).toBeFocused();
  });

  test(
    'chat with a regular in Arabic, and it is remembered',
    { tag: '@phone' },
    async ({ page }) => {
      const asked: InnAsk[] = [];
      await page.route('**/api/partner', async (route) => {
        const ask = route.request().postDataJSON() as InnAsk;
        if (ask.kind === 'inn-coach') {
          const tip = { said: 'شكرا', better: 'شكرًا كتير', why: 'Warmer, the way people say it.' };
          return route.fulfill({ json: { text: JSON.stringify({ tips: [tip] }), left: 40 } });
        }
        asked.push(ask);
        const text = ask.turns.length ? 'منيح! وإنت شو بتشتغل؟' : 'أهلا وسهلا! كيفك اليوم؟';
        await route.fulfill({ json: { text, left: 59 - asked.length } });
      });
      const calls: SubjectCall[] = [];
      const events: string[][] = [];
      page.on('request', (r) => {
        if (r.url().includes('/rpc/save_session_on')) {
          const body = r.postDataJSON() as { p_events?: { kind: string }[] };
          events.push((body.p_events ?? []).map((e) => e.kind));
        }
      });
      await signedIn(page, [], calls, GUEST);
      await page.goto('/caravanserai?open=chat');

      await expect(page.getByRole('heading', { name: 'Who will you sit with?' })).toBeVisible();
      await expect(page.getByText(/written by an AI \(Groq\)/)).toBeVisible();
      const salim = page.getByRole('button', { name: /Salim the carter/ });
      await expect(salim).toBeDisabled();
      await expect(salim).toContainText('New face');
      await page.getByLabel('The name they know you by').fill('Adam');
      await salim.click();

      await expect(page.getByText('أهلا وسهلا! كيفك اليوم؟')).toBeVisible();
      expect(asked[0]).toMatchObject({
        kind: 'inn-chat',
        regular: 2, // Salim the carter: the function reads his sheet from our content.
        learner: { name: 'Adam' },
        turns: [],
        met: 0,
        shared: false,
      });
      expect(asked[0]).not.toHaveProperty('persona');

      // Tap their line: it's spelled in Hebrew letters.
      await page.getByRole('button', { name: /أهلا وسهلا/ }).click();
      await expect(page.locator('[lang="he"]')).toBeVisible();

      // Three lines of yours: typed, and keyed on the on-screen keyboard.
      const line = page.getByLabel('Your line, in Arabic');
      await line.fill('منيح، الحمد لله');
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect(page.getByText('منيح! وإنت شو بتشتغل؟')).toBeVisible();
      const keys = page.getByRole('group', { name: 'Arabic keyboard' });
      for (const k of ['ط', 'ا', 'ل', 'ب'])
        await keys.getByRole('button', { name: k, exact: true }).click();
      await expect(line).toHaveValue('طالب');
      // Delete takes one letter off, nothing else (review, 14.1).
      await keys.getByRole('button', { name: 'Delete' }).click();
      await expect(line).toHaveValue('طال');
      await keys.getByRole('button', { name: 'ب', exact: true }).click();
      await expect(line).toHaveValue('طالب');
      // Our keys edit at the caret, not at the end of the line (#1217).
      const select = (from: number, to = from) =>
        line.evaluate(
          (i: HTMLInputElement, [a, b]) => {
            i.focus();
            i.setSelectionRange(a, b);
          },
          [from, to] as const,
        );
      const key = (name: string) => keys.getByRole('button', { name, exact: true }).click();
      // Safari can focus a box whose text is set from code, which would bring its keyboard up.
      await line.evaluate((i: HTMLInputElement) => {
        const real = i.setRangeText;
        i.setRangeText = function (this: HTMLInputElement, ...args: unknown[]) {
          this.focus();
          real.apply(this, args as Parameters<typeof real>);
        };
      });
      await select(2);
      await key('م');
      await expect(line).not.toBeFocused();
      await key('ن');
      await expect(line).toHaveValue('طامنلب');
      await key('Delete');
      await expect(line).toHaveValue('طاملب');
      await select(1, 3); // A selection gives way to the letter.
      await key('ا');
      await expect(line).toHaveValue('طالب');
      await select(0);
      await key('Delete');
      await expect(line).toHaveValue('طالب');
      // The computer's keyboard after ours: back to a value the box has had before.
      await select(4);
      await key('ت');
      await expect(line).toHaveValue('طالبت');
      await line.press('End');
      await line.press('Backspace');
      await expect(line).toHaveValue('طالب');
      // Tabbing through the box selects nothing of yours: our letter still goes on at the end.
      // Some browsers select the line after the focus listeners have run, so this does too.
      await line.evaluate((i: HTMLInputElement) =>
        i.addEventListener('focus', () => i.select(), { once: true }),
      );
      const ours = keys.getByRole('button', { name: 'ة', exact: true });
      const before = page.getByRole('button', { name: 'Hebrew letters' });
      await before.focus();
      await page.keyboard.press('Tab');
      await expect(line).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(line).not.toBeFocused();
      await ours.focus();
      await page.keyboard.press('Enter');
      await expect(line).toHaveValue('طالبة');
      // Tab in and type, and the line gives way, as in any box.
      await before.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.type('ن');
      await expect(line).toHaveValue('ن');
      // A selection you make is replaced, the whole line too.
      await line.press('Control+a');
      await key('ط');
      await expect(line).toHaveValue('ط');
      await line.fill('طالب');
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect.poll(() => asked.length).toBe(3);
      await key('ب'); // An emptied box: typing starts over.
      await expect(line).toHaveValue('ب');

      // A long line, the caret in its middle: the letter stays in view.
      await line.fill('ابتثجحخدذرزسشصضطظعغفقكلمنهوي '.repeat(3));
      await select(45);
      await key('ب');
      expect(
        await line.evaluate((i) => [
          -i.scrollLeft > 0,
          -i.scrollLeft < i.scrollWidth - i.clientWidth,
        ]),
      ).toEqual([true, true]);

      // A full box takes no more, and still shows where you are.
      const full = 'ا'.repeat(MAX_TYPED);
      await line.fill(full);
      await select(60);
      await key('ب');
      await expect(line).toHaveValue(full);
      expect(await line.evaluate((i) => i.scrollLeft)).toBeLessThan(0);
      await line.fill('شكرا');
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect.poll(() => asked.length).toBe(4);
      expect(asked[3]?.turns.filter((t) => t.who === 'you').map((t) => t.text)).toEqual([
        'منيح، الحمد لله',
        'طالب',
        'شكرا',
      ]);
      await expect(page.getByText('Sit and talk · Salim the carter · 3 of 8')).toBeVisible();

      await page.getByRole('button', { name: 'Leave the table' }).click();
      await expect(page.getByText('+10 XP')).toBeVisible();
      await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
      // The contract's event, and the first chat with this regular (migration 20261209000000).
      expect(events[0]).toEqual(['inn-chat', 'inn-regular']);
      const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
        p_state: { chat: { name: string; told: Record<string, string[]>; chats: number } };
      };
      expect(saved.p_state.chat).toEqual({
        name: 'Adam',
        told: { 2: ['منيح، الحمد لله', 'طالب', 'شكرا'] },
        chats: 1,
        // The longest chat, in your lines: the house's ranks count it (2026-11-15).
        best: 3,
        met: { 2: 1 },
        hebrew: false,
        tips: [],
      });
      await expect
        .poll(() => calls.find((c) => c.rpc === 'record_progress')?.args)
        .toMatchObject({
          p_xp: 10,
        });

      // The Coach looks at your lines, after the chat.
      await pastDoubleTap(page);
      await page.getByRole('button', { name: 'Ask the Coach' }).click();
      const coach = page.getByLabel('The Coach');
      await expect(coach.getByText('شكرًا كتير')).toBeVisible();
      await expect(coach.getByText('Warmer, the way people say it.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Ask the Coach' })).toHaveCount(0);
      // The tip is kept for practice, as a review item.
      await expect(coach.getByText('Kept for practice')).toBeVisible();
      await expect
        .poll(() => calls.filter((c) => c.rpc === 'record_review').map((c) => c.args))
        .toEqual([expect.objectContaining({ p_item: tipId('شكرًا كتير') })]);

      // The next chat brings what you told them.
      await page.getByRole('button', { name: 'Back to the table' }).click();
      await expect(salim).toContainText('Knows you');
      await salim.click();
      await expect.poll(() => asked.length).toBe(5);
      expect(asked[4]?.told).toEqual(['منيح، الحمد لله', 'طالب', 'شكرا']);
      expect(asked[4]?.met).toBe(1);
    },
  );

  test('the Coach’s phrases come back when they’re due', async ({ page }) => {
    const tip = { said: 'نعم أريد قهوة', better: 'آه بدّي قهوة', why: 'نعم and أريد are formal.' };
    const id = tipId(tip.better);
    const calls: SubjectCall[] = [];
    const next = { said: 'أنا ذاهب', better: 'أنا رايح', why: 'ذاهب is formal.' };
    const coffee = pathWord(2, 'قهوة', 'the deck’s English');
    const gloss = ECHO_POOL.words.get(coffee.item_id)?.gloss ?? '';
    // Twelve regulars passed, so the table lists “Everyone else” above the Coach’s button.
    const words = { chapter: 14, streak: 0, passDay: null, met: [], done: false, sessions: 0 };
    await signedIn(
      page,
      [],
      calls,
      {
        ...GUEST,
        chat: {
          name: 'Adam',
          told: {},
          chats: 1,
          tips: [
            { ...tip, id },
            { ...next, id: tipId(next.better) },
          ],
        },
        words: { ...words, cards: [], trials: Array.from({ length: 12 }, (_, i) => i + 2) },
      },
      [coffee],
    );
    await page.route('**/rest/v1/review_cards*', (route) =>
      route.fulfill({
        json: [id, tipId(next.better)].map((item_id) => ({ item_id, due: '2026-01-01T00:00:00Z' })),
      }),
    );
    await page.goto('/caravanserai?open=chat');
    // The pick card’s two buttons have room between them (#997).
    const above = await page.getByRole('button', { name: /Everyone else/ }).boundingBox();
    const below = await page.getByRole('button', { name: /The Coach’s phrases/ }).boundingBox();
    expect((below?.y ?? 0) - ((above?.y ?? 0) + (above?.height ?? 0))).toBeGreaterThanOrEqual(8);
    // One graded of two is not saved yet: the way back asks, and a second press leaves (#1416).
    await page.getByRole('button', { name: 'The Coach’s phrases · 2' }).click();
    await page.getByRole('button', { name: 'Show' }).click();
    await page.getByRole('button', { name: 'I had it' }).click();
    const back = page.getByRole('button', { name: '← Caravanserai' });
    await pastDoubleTap(page);
    await back.click();
    await expect(page.getByText(/go back again to leave/i)).toBeVisible();
    await pastDoubleTap(page);
    await back.click();
    await expect(page.getByRole('tablist', { name: 'Rooms' })).toBeVisible();
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: 'The Coach’s phrases · 2' }).click();
    await expect(page.getByText('نعم أريد قهوة')).toBeVisible();
    await expect(page.getByText('آه بدّي قهوة')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show' }).click();
    await expect(page.getByText('آه بدّي قهوة')).toBeVisible();
    await expect(page.locator('.arabic__bubble-glosses')).toHaveText(`قهوة ${gloss}`);
    await page.getByRole('button', { name: 'I had it' }).click();
    await page.getByRole('button', { name: 'Show' }).click();
    await page.getByRole('button', { name: 'I had it' }).click();
    await expect(page.getByText('2 of 2 said the Palestinian way.')).toBeVisible();
    await expect
      .poll(() => calls.filter((c) => c.rpc === 'record_review').map((c) => c.args))
      .toEqual([
        expect.objectContaining({ p_item: id, p_rating: 3 }),
        expect.objectContaining({ p_item: tipId(next.better), p_rating: 3 }),
      ]);
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await expect(page.getByRole('button', { name: /The Coach’s phrases/ })).toHaveCount(0);
  });

  test('when the partner is busy or the day is used up, the inn says so kindly (ADR 0041)', async ({
    page,
  }) => {
    let refusal = { status: 503, json: { error: 'busy' } };
    await page.route('**/api/partner', (route) => route.fulfill(refusal));
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(
      page.getByText('Salim the carter has to serve a customer.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to the table' })).toBeVisible();

    refusal = { status: 429, json: { error: 'site-limit' } };
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('The inn is full tonight', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to the table' })).toBeVisible();
  });

  /** Salim's chat with a line said and left, and the Coach answering as `coach` says. */
  async function chatted(page: Page, coach: () => { status?: number; json: object }) {
    await leftTable(page, coach);
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
  }

  /** The same, with the Coach not asked yet. */
  async function leftTable(page: Page, coach: () => { status?: number; json: object }) {
    await page.route('**/api/partner', (route) => {
      const ask = route.request().postDataJSON() as InnAsk;
      return route.fulfill(
        ask.kind === 'inn-coach' ? coach() : { json: { text: 'أهلا!', left: 50 } },
      );
    });
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await page.getByRole('button', { name: 'Leave the table' }).click();
  }

  /** The kept token has run out, so the next ask for it must renew it first. */
  const lapse = (page: Page) =>
    page.evaluate(() => {
      const key = 'sb-127-auth-token';
      const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as object;
      localStorage.setItem(key, JSON.stringify({ ...kept, expires_at: 1 }));
    });
  const token = `${FAKE_SUPABASE_URL}/auth/v1/token**`;

  test('a Coach that fails can be asked again, and this chat keeps its tips (#1412)', async ({
    page,
  }) => {
    let asks = 0;
    const tip = { said: 'منيح', better: 'منيح كتير', why: 'Warmer.' };
    await chatted(page, () =>
      ++asks === 1
        ? { status: 502, json: { error: 'failed' } }
        : { json: { text: JSON.stringify({ tips: [tip] }), left: 40 } },
    );
    await expect(
      page.getByText('The Coach couldn’t look at this chat. You can ask again.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(page.getByLabel('The Coach').getByText('Warmer.')).toBeVisible();
    // The button is gone: a keyboard is at what took its place.
    await expect(page.getByLabel('The Coach')).toBeFocused();
    expect(asks).toBe(2);
  });

  test('a Coach refused for the day says why, with no asking again (#1412)', async ({ page }) => {
    await leftTable(page, () => ({ status: 429, json: { error: 'daily-limit' } }));
    // There before its words: a status that arrives with them may not be said (WCAG 4.1.3).
    await page
      .locator('.arabic__chat > [role="status"]')
      .evaluate((e) => e.setAttribute('data-was-there', ''));
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    const said = page.locator('[data-was-there]');
    await expect(said).toHaveText(
      'The Coach couldn’t look at this chat. That’s enough talk for one day. The regulars will be here tomorrow.',
    );
    await expect(said).toBeFocused();
    await expect(page.getByRole('button', { name: 'Ask the Coach' })).toHaveCount(0);
  });

  const AGAIN = 'The Coach couldn’t look at this chat. You can ask again.';

  // A 401 with the sign-in still on this device isn't "signed out": a reload would show them in.
  test('a Coach whose call is refused can be asked again (#1412)', async ({ page }) => {
    await chatted(page, () => ({ status: 401, json: { error: 'signed-out' } }));
    await expect(page.getByText(AGAIN)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ask the Coach' })).toBeVisible();
    await expect(page.getByText('signed out', { exact: false })).toHaveCount(0);
  });

  /** The partner, unreachable while `down` (a route answers even with the browser offline). */
  async function partner(page: Page, down: () => boolean, line: () => string) {
    await page.route('**/api/partner', (route) =>
      down() ? route.abort() : route.fulfill({ json: { text: line(), left: 50 } }),
    );
  }

  test('a lapsed sign-in the server refuses leaves the chat for the gate', async ({ page }) => {
    await leftTable(page, () => ({ json: { text: '{"tips":[]}', left: 40 } }));
    await page.route(token, (route) =>
      route.fulfill({
        status: 400,
        json: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found' },
      }),
    );
    await lapse(page);
    // The client's own timer may find it first, and the button goes from under the tap.
    await page
      .getByRole('button', { name: 'Ask the Coach' })
      .click({ timeout: 5000 })
      .catch(() => undefined);
    await expect(page.getByRole('region', { name: 'Talking with Salim the carter' })).toHaveCount(
      0,
    );
    await expect(page).toHaveURL(/\/(welcome\/|login)?$/);
  });

  test('a chat held with no connection makes another tab’s Sign out ask first (#1412)', async ({
    page,
    context,
  }) => {
    let down = false;
    await partner(
      page,
      () => down,
      () => 'أهلا!',
    );
    const player = { ...GUEST, chat: { name: 'Adam', told: {}, chats: 0, hebrew: false } };
    await signedIn(page, [], [], player);
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا!')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await context.setOffline(false);
    const other = await context.newPage();
    await signedIn(other, [], [], player);
    await other.goto('/settings');
    await other.getByRole('button', { name: 'Sign out', exact: true }).click();
    const asked = other.getByText(/isn’t all saved yet/);
    await expect(asked).toBeVisible();
    // The chat goes on: nothing is held, and the question goes.
    down = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByLabel('Your line, in Arabic')).toBeEnabled();
    await expect(asked).toHaveCount(0);
  });

  test('a line said offline names the connection, and goes again once it is back (#1412)', async ({
    page,
    context,
  }) => {
    let n = 0;
    let down = false;
    await partner(
      page,
      () => down,
      () => `أهلا ${++n}`,
    );
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    const salim = page.getByRole('button', { name: /Salim the carter/ });
    await expect(salim).toBeEnabled();
    // A greeting that fails with no connection is said aloud.
    down = true;
    await context.setOffline(true);
    await salim.click();
    await expect(
      page.getByRole('status').filter({ hasText: 'The connection dropped.' }),
    ).toHaveCount(1);
    down = false;
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('أهلا 1')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    const say = page.getByRole('button', { name: 'Say it' });
    const at = await say.boundingBox();
    if (!at) throw new Error('no button');
    // A double tap: the second is made in the page, on the same spot, on Leave as soon as the
    // note shows. Where it lands by itself hangs on the screen’s height.
    await page.evaluate(
      ([x, y]) => {
        new MutationObserver((_, watch) => {
          const leave = [...document.querySelectorAll('button')].find(
            (b) => b.textContent === 'Leave the table',
          );
          if (!document.getElementById('chat-offline') || !leave) return;
          watch.disconnect();
          document.body.dataset.tappedAgain = 'yes';
          leave.dispatchEvent(
            new MouseEvent('click', { bubbles: true, detail: 1, clientX: x, clientY: y }),
          );
        }).observe(document.body, { childList: true, subtree: true });
      },
      [at.x + at.width / 2, at.y + at.height / 2] as const,
    );
    await say.click();
    await expect(page.locator('body')).toHaveAttribute('data-tapped-again', 'yes');
    await expect(page.getByText('You leave the table.')).toHaveCount(0);
    const said = page.getByText(
      'The connection dropped before Salim the carter could answer. Try again once you’re connected.',
    );
    await expect(said).toBeVisible();
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeFocused();
    await expect(page.getByText('has to serve a customer', { exact: false })).toHaveCount(0);
    // Still offline: the chat stays, it is said aloud, and the focus is where it was.
    await again.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Still no connection.' })).toHaveCount(
      1,
    );
    await expect(again).toBeFocused();
    down = false;
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('أهلا 2')).toBeVisible();
    await expect(page.locator('.arabic__chat-lines')).toBeFocused();
    await expect(page.getByLabel('Your line, in Arabic')).toBeVisible();
    await expect(page.getByText('1 of 8', { exact: false })).toBeVisible();
    // Online again, a chat left halfway is lost: the way back asks first (#1416).
    await pastDoubleTap(page);
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect(page.getByText(/go back again to leave/i)).toBeVisible();
  });

  test('a late reply to a chat you left keeps the new one’s pending save (#1412)', async ({
    page,
    context,
  }) => {
    let n = 0;
    let down = false;
    let answerFirst = () => {};
    const held = new Promise<void>((done) => (answerFirst = done));
    await page.route('**/api/partner', async (route) => {
      if (down) return route.abort();
      const first = ++n === 1;
      if (first) await held;
      // The late one says one line is left: once the page shows that, it has taken the reply in.
      const reply = first ? { text: 'أهلا متأخر', left: 1 } : { text: 'أهلا وسهلا', left: 50 };
      await route.fulfill({ json: reply });
    });
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    const salim = page.getByRole('button', { name: /Salim the carter/ });
    await salim.click();
    await page.getByRole('button', { name: 'Leave the table' }).click();
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await salim.click();
    await expect(page.getByText('أهلا وسهلا')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    down = false;
    await context.setOffline(false);
    answerFirst();
    await expect(page.getByText('1 line of talk left today')).toBeVisible();
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect.poll(() => calls.filter((c) => c.rpc === 'save_subject_state').length).toBe(1);
  });

  test('a chat left while offline is still kept (#1412)', async ({ page, context }) => {
    let down = false;
    await partner(
      page,
      () => down,
      () => 'أهلا!',
    );
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا!')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    // Out of the station with the connection back, without leaving the table first.
    down = false;
    await context.setOffline(false);
    expect(calls.filter((c) => c.rpc === 'save_subject_state')).toHaveLength(0);
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect.poll(() => calls.filter((c) => c.rpc === 'save_subject_state').length).toBe(1);
  });

  test('type in Hebrew letters and leave after one line: the choice is kept, a paid contract said', async ({
    page,
  }) => {
    const asked: InnAsk[] = [];
    await page.route('**/api/partner', async (route) => {
      asked.push(route.request().postDataJSON() as InnAsk);
      await route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } });
    });
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    // One line, left at once, earns no XP and no minute, so the database answers with no award.
    // A contract paid by that save is still this result’s to say (#1414, 99).
    await page.route('**/rest/v1/rpc/save_session_on', (route) => {
      const sent = route.request().postDataJSON() as SaveSessionArgs;
      expect(sent.p_xp).toBe(0);
      calls.push({ rpc: 'save_subject_state', args: { p_state: sent.p_state } });
      return route.fulfill({
        json: {
          duplicate: false,
          award: null,
          contracts_paid: ['habit-sessions'],
          state_kept: true,
          save_id: sent.p_session,
        },
      });
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا! كيفك؟')).toBeVisible();
    // A line typed and not sent would go too: the way back asks (#1416).
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await pastDoubleTap(page);
    await page.getByRole('button', { name: '← Caravanserai' }).click();
    await expect(page.getByText(/go back again to leave/i)).toBeVisible();

    await page.getByRole('button', { name: 'Hebrew letters' }).click();
    await expect(page.getByRole('group', { name: 'Arabic keyboard' })).toHaveCount(0);
    await page.getByLabel('Your line, in Hebrew letters').fill("מניח, ח'לאץ");
    await expect(page.getByText('They read: منيح، خلاص')).toBeVisible();
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect.poll(() => asked.length).toBe(2);
    expect(asked[1]?.turns.at(-1)).toEqual({ who: 'you', text: 'منيح، خلاص' });

    await page.getByRole('button', { name: 'Leave the table' }).click();
    await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
    const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
      p_state: { chat: { hebrew: boolean } };
    };
    expect(saved.p_state.chat.hebrew).toBe(true);
    const paid = page.getByText('Daily contract done: +10 gold.');
    await expect(paid).toBeVisible();
    await movesNoButton(paid);
  });
  test.describe('Hear it (ADR 0064)', () => {
    // A tiny silent WAV: 44 header bytes and 8 samples.
    const wav = Buffer.alloc(60);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(52, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(24000, 24);
    wav.writeUInt32LE(48000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(16, 40);

    /** Sits with Salim, the voice switched on: a greeting, then a later line. */
    async function sit(page: Page, voice: { body: Buffer; contentType: string }) {
      const later = 'منيح! وإنت شو بتشتغل؟';
      const voices: { regular: number; text: string }[] = [];
      await page.route('**/api/services', (route) =>
        route.fulfill({ json: { say: true, talk: true, radio: true, voice: true } }),
      );
      await page.route('**/api/voice', (route) => {
        voices.push(route.request().postDataJSON() as { regular: number; text: string });
        return route.fulfill(voice);
      });
      await page.route('**/api/partner', (route) => {
        const ask = route.request().postDataJSON() as InnAsk;
        const text = ask.turns.length ? later : 'أهلين يا آدم!';
        return route.fulfill({ json: { text, left: 50 } });
      });
      await signedIn(page, [], [], {
        ...GUEST,
        chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
      });
      await page.goto('/caravanserai?open=chat');
      await page.getByRole('button', { name: /Salim the carter/ }).click();
      await expect(page.getByText('أهلين يا آدم!')).toBeVisible();
      await page.getByLabel('Your line, in Arabic').fill('منيح');
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect(page.getByText(later)).toBeVisible();
      return voices;
    }
    const hear = (page: Page) =>
      page.getByRole('button', { name: /^Hear it, said by Salim the carter/ });

    test('a later line is sent to be said once; a line with your name is never sent', async ({
      page,
    }) => {
      // First a web page where the sound should be, under a sound’s own label (#1671).
      const answer = { body: Buffer.from('<!doctype html>'), contentType: 'audio/wav' };
      const voices = await sit(page, answer);
      await expect(hear(page)).toHaveCount(1); // not on the greeting
      // Enough lines that the newest can be scrolled right out of the log.
      for (const n of [2, 3]) {
        await page.getByLabel('Your line, in Arabic').fill('منيح');
        await page.getByRole('button', { name: 'Say it' }).click();
        await expect(hear(page)).toHaveCount(n);
      }
      const cant = page.getByText('Salim the carter can’t speak just now.');
      // Under the newest line, at the log’s end: the note is brought up into it, whole.
      await hear(page).last().click();
      await expect(cant).toBeInViewport({ ratio: 1 });
      await expect(hear(page).last()).toHaveText('Hear it');
      await expect(hear(page).last()).toBeFocused();
      expect(voices[0]).toEqual({ regular: 2, text: 'منيح! وإنت شو بتشتغل؟' });

      // It wasn’t kept: the next press asks anew. While that loads nothing moves, so a double
      // tap’s second lands on no line. The next failure brings the note back into the log, unless
      // the line was scrolled away from.
      const newest = hear(page).last();
      const log = page.locator('.arabic__chat-lines');
      const hebrew = page.locator('.arabic__bubble-he');
      const touch = test.info().project.name === 'phone';
      let release = () => {};
      let held = new Promise<void>((done) => (release = done));
      await page.route('**/api/voice', async (route) => {
        await held;
        await route.fallback();
      });
      const at = await newest.boundingBox();
      await pastDoubleTap(page);
      await doublePress(page, newest, touch);
      await expect(newest).toHaveText('…');
      expect(await newest.boundingBox()).toMatchObject({ y: at?.y });
      await expect(hebrew).toHaveCount(0);
      await log.evaluate((el) => (el.scrollTop -= 40));
      release();
      await expect(newest).toHaveText('Hear it');
      await expect(cant).toBeInViewport({ ratio: 1 });

      held = new Promise<void>((done) => (release = done));
      await newest.click();
      await expect(newest).toHaveText('…');
      await log.evaluate((el) => (el.scrollTop = 0));
      release();
      await expect(newest).toHaveText('Hear it');
      expect(await log.evaluate((el) => el.scrollTop)).toBe(0);

      // A good answer takes the note away at once, under a double tap too.
      answer.body = wav;
      await pastDoubleTap(page);
      await doublePress(page, newest, touch);
      await expect(cant).toHaveCount(0);
      await expect(hebrew).toHaveCount(0);
      expect(voices).toHaveLength(4);
      await expect(hear(page).last()).toBeEnabled();
      await hear(page).last().click();
      await page.waitForTimeout(200);
      expect(voices).toHaveLength(4);

      // Their next line holds your name: no button for it.
      await page.route('**/api/partner', (route) =>
        route.fulfill({ json: { text: 'شو أخبارك يا آدم؟', left: 49 } }),
      );
      await page.getByLabel('Your line, in Arabic').fill('تمام');
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect(page.getByText('شو أخبارك يا آدم؟')).toBeVisible();
      await expect(hear(page)).toHaveCount(3);
    });
  });

  test('the newest reply scrolls into view, even when it is taller than the wait (2026-11-15)', async ({
    page,
  }) => {
    let n = 0;
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: `منيح! وإنت شو بتشتغل هون يا صاحبي؟ ${++n}`, left: 30 } }),
    );
    await signedIn(page, [], [], GUEST);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/caravanserai?open=chat');
    await page.getByLabel('The name they know you by').fill('Adam');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    const line = page.getByLabel('Your line, in Arabic');
    for (let i = 0; i < 5; i++) {
      await line.fill(`جملة ${i}`);
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect(page.getByText(`صاحبي؟ ${i + 2}`)).toBeVisible();
    }
    // The list has scrolled to its end: the last reply's bottom is inside it.
    const gap = await page
      .locator('.arabic__chat-lines')
      .evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    expect(gap).toBeLessThan(2);
    // And the list itself is on screen, or its end is no use.
    await expect(page.getByText('صاحبي؟ 6')).toBeInViewport();
  });
});
