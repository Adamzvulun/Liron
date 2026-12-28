import type { Page } from '@playwright/test';
import { onChromium } from './engine.ts';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn } from './fake-supabase.ts';

// "Would they understand me?" (ADR 0014) in the coffee corner, with Chromium's fake microphone
// (a beep) allowed without a prompt, and our function (api/understood.ts) faked.
test.use({
  permissions: ['microphone'],
  launchOptions: onChromium({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--disable-best-effort-tasks', // as in playwright.config.ts, which this replaces
    ],
  }),
});

/** From the coffee corner to its first Say it card, hearing on the way that only that card checks. */
async function toSayIt(page: Page) {
  await page.getByRole('button', { name: 'Meet the phrases' }).click();
  // Meeting a phrase has the recorder but no check.
  // Record comes where “Meet the phrases” was, on a phone: a player’s pause (#1412).
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByRole('button', { name: '▶ You' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Would they understand me?' })).toBeHidden();
  for (let i = 0; i < 14; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start practice' }).click();
  for (let i = 0; i < 15; i++) {
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Say it · 1 of 15')).toBeVisible();
}

/** One take: Record (or Record again), a player's pause, Stop. */
async function record(page: Page, name = '● Record yourself') {
  await page.getByRole('button', { name }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
}

test('sends a recording to Groq only when asked, and shows what it heard', async ({ page }) => {
  await signedIn(page, [], [], null, GREETINGS);
  // Our function, faked: it hears whatever the test says.
  const sent: { auth: string | null; type: string | null }[] = [];
  let answer: { status: number; json: object } = { status: 200, json: {} };
  await page.route('**/api/understood', (route) => {
    const r = route.request();
    sent.push({
      auth: r.headers()['authorization'] ?? null,
      type: r.headers()['content-type'] ?? null,
    });
    return route.fulfill(answer);
  });
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await toSayIt(page);
  const target = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
  await page.getByRole('button', { name: '● Record yourself' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
  const ask = page.getByRole('button', { name: 'Would they understand me?' });
  await expect(ask).toBeVisible();
  await expect(page.getByText('Sends this recording to Groq')).toBeVisible();
  expect(sent).toHaveLength(0);

  answer = { status: 200, json: { text: target, left: 99 } };
  await ask.click();
  await expect(page.getByText('Understood ✓ · Groq heard')).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.auth).toMatch(/^Bearer \S+/);
  expect(sent[0]?.type).toMatch(/^multipart\/form-data/);

  // Recording again offers a fresh check; a wrong answer says so.
  answer = { status: 200, json: { text: 'شكرا كتير', left: 98 } };
  await page.getByRole('button', { name: '● Record again' }).click();
  await pastDoubleTap(page);
  await page.getByRole('button', { name: '■ Stop' }).click();
  await ask.click();
  await expect(page.getByText('Not quite · Groq heard')).toBeVisible();

  // The learner still rates the phrase; the check only advises.
  await page.getByRole('button', { name: 'Close enough' }).click();
  await expect(page.getByText('Say it · 2 of 15')).toBeVisible();
  expect(sent).toHaveLength(2);
});

// Everyone shares the day's checks (#1778): each refusal says why, and nothing on the card ends.
for (const [error, words] of [
  ['site-limit', 'Today’s checks are used up for everyone. Compare by ear; more tomorrow.'],
  [
    'others-first',
    'Others are practicing too, and today’s last checks go to them first. Compare by ear for now, and try again later.',
  ],
] as const) {
  test(`${error}: the card says why, and still plays, checks again and is rated`, async ({
    page,
  }) => {
    await signedIn(page, [], [], null, GREETINGS);
    const refused: { status: number; json: object } = { status: 429, json: { error } };
    let answer = refused;
    await page.route('**/api/understood', (route) => route.fulfill(answer));
    await page.goto('/caravanserai');
    await openStation(page, 'Common room', /Coffee corner/);
    await toSayIt(page);
    const target = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
    const ask = page.getByRole('button', { name: 'Would they understand me?' });

    await record(page);
    await ask.click();
    await expect(page.getByText(words)).toBeVisible();
    await expect(page.getByText(/in a minute/)).toHaveCount(0);

    // The take is still theirs to hear: it really starts.
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
        await play.call(this);
        if (this.src.startsWith('blob:')) document.body.dataset.played = 'you';
      };
    });
    await page.getByRole('button', { name: '▶ You' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-played', 'you');

    // Later there is a check again: a new take is heard.
    answer = { status: 200, json: { text: target, left: 1 } };
    await record(page, '● Record again');
    await ask.click();
    await expect(page.getByText('Understood ✓ · Groq heard')).toBeVisible();
    await page.getByRole('button', { name: 'Close enough' }).click();
    await expect(page.getByText('Say it · 2 of 15')).toBeVisible();

    // Refused again on the next card, which is rated and left all the same.
    answer = refused;
    await record(page);
    await ask.click();
    await expect(page.getByText(words)).toBeVisible();
    await page.getByRole('button', { name: 'Close enough' }).click();
    await expect(page.getByText('Say it · 3 of 15')).toBeVisible();
  });
}
