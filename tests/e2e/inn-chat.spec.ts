import type { Page } from '@playwright/test';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import {
  deckWord,
  FAKE_SUPABASE_URL,
  pathWord,
  signedIn,
  type SubjectCall,
} from './fake-supabase.ts';
import { ECHO_POOL } from '../../src/subjects/arabic/words.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };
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

  test('chat with a regular in Arabic, and it is remembered', async ({ page }) => {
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
  });

  test('a long chat keeps the newest line in view', async ({ page }) => {
    test.skip(
      test.info().project.name !== 'desktop',
      'the phone has its own test, the newest-reply one',
    );
    let n = 0;
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: `أهلا وسهلا، كيفك اليوم يا صاحبي؟ ${++n}`, left: 50 } }),
    );
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    const line = page.getByLabel('Your line, in Arabic');
    for (let i = 1; i <= 6; i++) {
      await line.fill(`منيح، الحمد لله ${i}`);
      await page.getByRole('button', { name: 'Say it' }).click();
      await expect(page.getByText(`كيفك اليوم يا صاحبي؟ ${i + 1}`)).toBeAttached();
    }
    await expect(page.getByText('كيفك اليوم يا صاحبي؟ 7')).toBeInViewport();
  });

  test('the pick card’s two buttons have room, with no Morse station opened (#997)', async ({
    page,
  }) => {
    const tip = { said: 'نعم أريد قهوة', better: 'آه بدّي قهوة', why: 'Formal.' };
    const id = tipId(tip.better);
    const trials = Array.from({ length: 12 }, (_, i) => i + 2);
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 1, tips: [{ ...tip, id }] },
      words: {
        chapter: 14,
        streak: 0,
        passDay: null,
        met: [],
        done: false,
        sessions: 0,
        cards: [],
        trials,
      },
    });
    await page.route('**/rest/v1/review_cards*', (route) =>
      route.fulfill({ json: [{ item_id: id, due: '2026-01-01T00:00:00Z' }] }),
    );
    await page.goto('/caravanserai?open=chat');
    const above = await page.getByRole('button', { name: /Everyone else/ }).boundingBox();
    const below = await page.getByRole('button', { name: /The Coach’s phrases/ }).boundingBox();
    expect((below?.y ?? 0) - ((above?.y ?? 0) + (above?.height ?? 0))).toBeGreaterThanOrEqual(8);
  });

  test('the Coach’s phrases come back when they’re due', async ({ page }) => {
    const tip = { said: 'نعم أريد قهوة', better: 'آه بدّي قهوة', why: 'نعم and أريد are formal.' };
    const id = tipId(tip.better);
    const calls: SubjectCall[] = [];
    const coffee = pathWord(2, 'قهوة', 'the deck’s English');
    const gloss = ECHO_POOL.words.get(coffee.item_id)?.gloss ?? '';
    await signedIn(
      page,
      [],
      calls,
      { ...GUEST, chat: { name: 'Adam', told: {}, chats: 1, tips: [{ ...tip, id }] } },
      [coffee],
    );
    await page.route('**/rest/v1/review_cards*', (route) =>
      route.fulfill({ json: [{ item_id: id, due: '2026-01-01T00:00:00Z' }] }),
    );
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: 'The Coach’s phrases · 1' }).click();
    await expect(page.getByText('نعم أريد قهوة')).toBeVisible();
    await expect(page.getByText('آه بدّي قهوة')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show' }).click();
    await expect(page.getByText('آه بدّي قهوة')).toBeVisible();
    await expect(page.locator('.arabic__bubble-glosses')).toHaveText(`قهوة ${gloss}`);
    await page.getByRole('button', { name: 'I had it' }).click();
    await expect(page.getByText('1 of 1 said the Palestinian way.')).toBeVisible();
    await expect
      .poll(() => calls.filter((c) => c.rpc === 'record_review').map((c) => c.args))
      .toEqual([expect.objectContaining({ p_item: id, p_rating: 3 })]);
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await expect(page.getByRole('button', { name: /The Coach’s phrases/ })).toHaveCount(0);
  });

  test('their line and the Coach’s gloss the word path’s words', async ({ page }) => {
    await page.route('**/api/partner', (route) => {
      const ask = route.request().postDataJSON() as InnAsk;
      const tip = { said: 'الآن', better: 'هلّق، اليوم', why: 'Palestinians say هلّق.' };
      const text =
        ask.kind === 'inn-coach' ? JSON.stringify({ tips: [tip] }) : 'صباح الخير! شو أخبار اليوم؟';
      return route.fulfill({ json: { text, left: 59 } });
    });
    const today = pathWord(1, 'اليوم', 'the deck’s English');
    const gloss = ECHO_POOL.words.get(today.item_id)?.gloss ?? '';
    await signedIn(
      page,
      [],
      [],
      { ...GUEST, chat: { name: 'Adam', told: {}, chats: 0, hebrew: false } },
      [today],
    );
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await page.getByRole('button', { name: /صباح الخير/ }).click();
    const glosses = page.locator('.arabic__bubble-glosses');
    await expect(glosses).toHaveText(`اليوم ${gloss}`);
    await expect(glosses).not.toContainText('the deck’s English');

    await page.getByLabel('Your line, in Arabic').fill('الآن');
    await page.getByRole('button', { name: 'Say it' }).click();
    await page.getByRole('button', { name: 'Leave the table' }).click();
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    await expect(page.getByLabel('The Coach').locator('.arabic__bubble-glosses')).toHaveText(
      `اليوم ${gloss}`,
    );
  });

  test('says how many lines are left today, once only a few are', async ({ page }) => {
    let left = 11;
    await page.route('**/api/partner', (route) =>
      route.fulfill({ json: { text: 'أهلا! كيفك؟', left: left-- } }),
    );
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا! كيفك؟')).toBeVisible();
    await expect(page.getByText(/left today/)).toHaveCount(0);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.getByText('10 lines of talk left today, at every table.')).toBeVisible();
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

  for (const { error, status, why } of [
    {
      error: 'daily-limit',
      status: 429,
      why: 'That’s enough talk for one day. The regulars will be here tomorrow.',
    },
    {
      error: 'site-limit',
      status: 429,
      why: 'The inn is full tonight: everyone’s talk has used up the day. Come back tomorrow.',
    },
    { error: 'not-set-up', status: 503, why: 'It isn’t set up on this site yet.' },
  ]) {
    test(`a Coach refused (${error}) says why, with no asking again (#1412)`, async ({ page }) => {
      await leftTable(page, () => ({ status, json: { error } }));
      // There before its words: a status that arrives with them may not be said (WCAG 4.1.3).
      await page
        .locator('.arabic__chat > [role="status"]')
        .evaluate((e) => e.setAttribute('data-was-there', ''));
      await page.getByRole('button', { name: 'Ask the Coach' }).click();
      const said = page.locator('[data-was-there]');
      await expect(said).toHaveText(`The Coach couldn’t look at this chat. ${why}`);
      await expect(said).toBeFocused();
      await expect(page.getByRole('button', { name: 'Ask the Coach' })).toHaveCount(0);
    });
  }

  /** The partner, unreachable while `down` (a route answers even with the browser offline). */
  async function partner(page: Page, down: () => boolean, line: () => string) {
    await page.route('**/api/partner', (route) =>
      down() ? route.abort() : route.fulfill({ json: { text: line(), left: 50 } }),
    );
  }

  const AGAIN = 'The Coach couldn’t look at this chat. You can ask again.';

  // A 401 with the sign-in still on this device isn't "signed out": a reload would show them in.
  test('a Coach whose call is refused can be asked again (#1412)', async ({ page }) => {
    await chatted(page, () => ({ status: 401, json: { error: 'signed-out' } }));
    await expect(page.getByText(AGAIN)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ask the Coach' })).toBeVisible();
  });

  test('offline with a lapsed token, you are not told you are signed out (#1412)', async ({
    page,
    context,
  }) => {
    test.slow(); // the sign-in client's own retries take half a minute
    await leftTable(page, () => ({ json: { text: '{"tips":[]}', left: 40 } }));
    let renewals = 0;
    await page.route(token, (route) => {
      renewals++;
      return route.abort();
    });
    await context.setOffline(true);
    await lapse(page);
    await page.getByRole('button', { name: 'Ask the Coach' }).click();
    // The sign-in client tries to renew for up to half a minute before it gives up.
    await expect(page.getByRole('button', { name: 'Ask the Coach' })).toBeEnabled({
      timeout: 45_000,
    });
    await expect(page.getByText(AGAIN)).toBeVisible();
    await expect(page.getByText('signed out', { exact: false })).toHaveCount(0);
    expect(renewals).toBeGreaterThan(0);
  });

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
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا 1')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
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
  });

  test('a greeting that fails with no connection is said aloud (#1412)', async ({
    page,
    context,
  }) => {
    await partner(
      page,
      () => true,
      () => '',
    );
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    const salim = page.getByRole('button', { name: /Salim the carter/ });
    await expect(salim).toBeEnabled();
    await context.setOffline(true);
    await salim.click();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: 'The connection dropped.' }),
    ).toHaveCount(1);
  });

  test('a double tap on Say it with no connection leaves you at the table (#1412)', async ({
    page,
    context,
  }) => {
    let down = false;
    await partner(
      page,
      () => down,
      () => 'أهلا!',
    );
    await signedIn(page, [], [], {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا!')).toBeVisible();
    down = true;
    await context.setOffline(true);
    await page.getByLabel('Your line, in Arabic').fill('منيح');
    const say = page.getByRole('button', { name: 'Say it' });
    const at = await say.boundingBox();
    if (!at) throw new Error('no button');
    // The second tap is made in the page, on the same spot, on Leave as soon as the note shows:
    // where it lands by itself hangs on the screen's height.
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
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByText('You leave the table.')).toHaveCount(0);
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
      if (++n === 1) await held;
      await route.fulfill({ json: { text: `أهلا ${n === 1 ? 'متأخر' : 'وسهلا'}`, left: 50 } });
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
    const late = page.waitForResponse('**/api/partner');
    answerFirst();
    await (await late).finished();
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

  test('a reply that fails after you have left does not touch the next chat', async ({ page }) => {
    // The second line's reply is held, then fails once you've left and sat down again.
    let held: (() => Promise<void>) | null = null;
    let n = 0;
    await page.route('**/api/partner', async (route) => {
      n++;
      if (n === 2) {
        held = () => route.fulfill({ status: 503, json: { error: 'busy' } });
        return;
      }
      await route.fulfill({ json: { text: 'أهلا وسهلا! كيفك اليوم؟', left: 50 } });
    });
    const calls: SubjectCall[] = [];
    await signedIn(page, [], calls, {
      ...GUEST,
      chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
    });
    await page.goto('/caravanserai?open=chat');
    const salim = page.getByRole('button', { name: /Salim the carter/ });
    const line = page.getByLabel('Your line, in Arabic');
    await salim.click();
    await line.fill('منيح');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect.poll(() => held !== null).toBe(true);
    await page.getByRole('button', { name: 'Leave the table' }).click();
    await page.getByRole('button', { name: 'Back to the table' }).click();
    await salim.click();
    await expect.poll(() => n).toBe(3);
    await (held as (() => Promise<void>) | null)?.();
    await line.fill('شكرا');
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect.poll(() => n).toBe(4);
    await page.getByRole('button', { name: 'Leave the table' }).click();

    // Two chats, each saved once: the late failure saved nothing of its own.
    const saves = () =>
      calls
        .filter((c) => c.rpc === 'save_subject_state')
        .map((c) => (c.args as { p_state: { chat: { chats: number } } }).p_state.chat.chats);
    await expect.poll(saves).toEqual([1, 2]);
  });

  test('type in Hebrew letters: they read it in Arabic, and the choice is kept', async ({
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
    await page.goto('/caravanserai?open=chat');
    await page.getByRole('button', { name: /Salim the carter/ }).click();
    await expect(page.getByText('أهلا! كيفك؟')).toBeVisible();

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
  });

  const CHAT = { name: 'Adam', told: {}, chats: 0 };
  for (const [name, state, arabic] of [
    ['Hebrew letters at first', { chat: CHAT }, false],
    ['the Arabic keyboard after 3 spelled rounds', { chat: CHAT, spelled: 3 }, true],
  ] as const)
    test(`the keyboard: ${name}`, async ({ page }) => {
      await page.route('**/api/partner', (route) =>
        route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } }),
      );
      await signedIn(page, [], [], { ...GUEST, ...state });
      await page.goto('/caravanserai?open=chat');
      await page.getByRole('button', { name: /Salim the carter/ }).click();
      await expect(page.getByText('أهلا! كيفك؟')).toBeVisible();
      await expect(page.getByRole('group', { name: 'Arabic keyboard' })).toHaveCount(
        arabic ? 1 : 0,
      );
    });

  test('opens from the innkeeper’s table, only for guests', async ({ page }) => {
    const first = pack.items[0]?.data.words[0];
    const row = { ...deckWord(1, 'نعم', first?.gloss ?? 'yes'), item_id: first?.deck ?? '' };
    await signedIn(page, [], [], GUEST, [row]);
    await page.goto('/caravanserai?open=words');
    await page.getByRole('button', { name: 'Sit and talk' }).click();
    await expect(page.getByRole('heading', { name: 'Who will you sit with?' })).toBeVisible();
  });
  test('the table lists the newest regulars first, and the rest behind a button', async ({
    page,
  }) => {
    const trials = Array.from({ length: 12 }, (_, i) => i + 2);
    await signedIn(page, [], [], {
      ...GUEST,
      words: {
        chapter: 14,
        streak: 0,
        passDay: null,
        met: [],
        done: false,
        sessions: 0,
        cards: [],
        trials,
      },
    });
    await page.goto('/caravanserai?open=chat');
    const who = page.locator('.arabic__chat-who button');
    await expect(who).toHaveCount(8);
    // The name on one line, how well you know them on the next.
    const name = await who.first().locator('strong').boundingBox();
    const standing = await who.first().locator('.arabic__chat-standing').boundingBox();
    expect(standing?.y).toBeGreaterThanOrEqual((name?.y ?? Infinity) + (name?.height ?? 0));
    await expect(page.getByText(/written by an AI \(Groq\)/)).toBeInViewport();
    await expect(page.getByRole('button', { name: /Salim the carter/ })).toHaveCount(0);
    await page.getByRole('button', { name: /Everyone else at the inn · 5/ }).click();
    await expect(who).toHaveCount(13);
    await expect(page.getByRole('button', { name: /Salim the carter/ })).toBeVisible();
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

    /**
     * Sits with Salim: a greeting, then a later line, with the voice switched `on`. With `real`,
     * the browser plays for itself, and `window.plays` says how each try ended.
     */
    async function sit(
      page: import('@playwright/test').Page,
      on: boolean,
      voice: object,
      later = 'منيح! وإنت شو بتشتغل؟',
      real = false,
    ) {
      const voices: { regular: number; text: string }[] = [];
      await page.addInitScript((real) => {
        const play = HTMLMediaElement.prototype.play;
        const plays: string[] = [];
        Object.assign(window, { plays });
        HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
          if (!real) return Promise.resolve();
          const tried = play.call(this);
          tried.then(
            () => plays.push('played'),
            (e: DOMException) => plays.push(e.name),
          );
          return tried;
        };
      }, real);
      await page.route('**/api/services', (route) =>
        route.fulfill({ json: { say: true, talk: true, radio: true, voice: on } }),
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
    const hear = (page: import('@playwright/test').Page) =>
      page.getByRole('button', { name: /^Hear it, said by Salim the carter/ });

    test('the “…” while the voice loads starts where “Hear it” did (#1217)', async ({ page }) => {
      await sit(page, true, { body: wav, contentType: 'audio/wav' });
      await page.route('**/api/voice', () => new Promise(() => {}));
      const starts = () =>
        hear(page).evaluate((b) => {
          const words = document.createRange();
          words.selectNodeContents(b);
          return words.getBoundingClientRect().x - b.getBoundingClientRect().x;
        });
      await hear(page).click();
      await expect(hear(page)).toHaveText('…');
      // A narrower button than “Hear it”: the dots stay near its start, not at its far end.
      expect(await starts()).toBeLessThan(20);
    });

    test('on a later line only, fetched once and replayed from memory', async ({ page }) => {
      const voices = await sit(page, true, { body: wav, contentType: 'audio/wav' });
      await expect(hear(page)).toHaveCount(1); // not on the greeting
      await hear(page).click();
      await expect.poll(() => voices.length).toBe(1);
      expect(voices[0]).toEqual({ regular: 2, text: 'منيح! وإنت شو بتشتغل؟' });
      await expect(hear(page)).toBeEnabled();
      await hear(page).click();
      await page.waitForTimeout(200);
      expect(voices).toHaveLength(1);
    });

    test('a later line that holds the name is not offered', async ({ page }) => {
      await sit(page, true, { body: wav, contentType: 'audio/wav' }, 'شو أخبارك يا آدم؟');
      await expect(hear(page)).toHaveCount(0);
    });

    test('the daily limit says the voice is resting, and the text stays', async ({ page }) => {
      await sit(page, true, { status: 429, json: { error: 'daily-limit' } });
      await hear(page).click();
      await expect(
        page.getByText('Salim the carter’s voice is resting until tomorrow.'),
      ).toBeVisible();
      await expect(page.getByText('منيح! وإنت شو بتشتغل؟')).toBeVisible();
      await expect(hear(page)).toHaveCount(0);
    });

    test('another failure says the regular can’t speak just now', async ({ page }) => {
      await sit(page, true, { status: 502, json: { error: 'failed' } });
      await hear(page).click();
      await expect(page.getByText('Salim the carter can’t speak just now.')).toBeVisible();
    });

    test('no button when the site has no voice', async ({ page }) => {
      await sit(page, false, { body: wav, contentType: 'audio/wav' });
      await expect(hear(page)).toHaveCount(0);
    });

    test('an answer that isn’t sound, or an empty one, is said, and the next press plays (#1671)', async ({
      page,
    }) => {
      const first = 'منيح! وإنت شو بتشتغل؟';
      const second = 'أنا بشتغل بالسوق.';
      // A web page where the sound should be, under a sound’s own label.
      const answer = {
        body: Buffer.from('<!doctype html><title>Oops</title>'),
        contentType: 'audio/wav',
      };
      const voices = await sit(page, true, answer, first, true);
      await page.route('**/api/partner', (route) =>
        route.fulfill({ json: { text: second, left: 49 } }),
      );
      await page.getByLabel('Your line, in Arabic').fill('وإنت؟');
      await page.getByRole('button', { name: 'Say it' }).click();
      const line = (text: string) => page.getByRole('listitem').filter({ hasText: text });
      const button = (text: string) =>
        line(text).getByRole('button', { name: /^Hear it, said by Salim the carter/ });
      const cant = (text: string) => line(text).getByText('Salim the carter can’t speak just now.');

      await button(first).click();
      await expect.soft(cant(first), 'not sound: it is said').toBeVisible();
      await expect.soft(button(first), 'not sound: it can be pressed again').toHaveText('Hear it');
      answer.body = Buffer.alloc(0);
      await button(second).click();
      await expect.soft(cant(second), 'empty: it is said').toBeVisible();
      await expect.soft(button(second), 'empty: it can be pressed again').toHaveText('Hear it');
      expect(voices).toHaveLength(2);

      // The voice is well again: each line is asked for anew, plays, and the message goes.
      answer.body = wav;
      const played = () =>
        page.evaluate(
          () =>
            (window as unknown as { plays: string[] }).plays.filter((p) => p === 'played').length,
        );
      for (const [i, text] of [first, second].entries()) {
        await button(text).click();
        await expect.poll(() => voices.length, 'the bad answer isn’t kept').toBe(3 + i);
        await expect.poll(played).toBe(1 + i);
        await expect(button(text)).toHaveText('Hear it');
        await expect(cant(text)).toHaveCount(0);
      }
    });

    // Green before the change: the browser refusing to start a good sound is not the voice failing.
    test('a play the browser refuses says nothing, and the next press plays what was kept (#1671)', async ({
      page,
    }) => {
      const voices = await sit(page, true, { body: wav, contentType: 'audio/wav' });
      await page.evaluate(() => {
        const tries = { n: 0 };
        Object.assign(window, { tries });
        HTMLMediaElement.prototype.play = () =>
          tries.n++
            ? Promise.resolve()
            : Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
      });
      const tries = () =>
        page.evaluate(() => (window as unknown as { tries: { n: number } }).tries.n);
      await hear(page).click();
      await expect.poll(tries).toBe(1);
      await page.waitForTimeout(500);
      await expect(page.getByText(/can’t speak just now/)).toHaveCount(0);
      await hear(page).click();
      await expect.poll(tries).toBe(2);
      expect(voices).toHaveLength(1);
    });
  });

  test('the newest reply scrolls into view, even when it is taller than the wait (2026-11-15)', async ({
    page,
  }) => {
    test.skip(test.info().project.name !== 'phone', 'sets its own phone size; one run is enough');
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
