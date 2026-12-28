import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn } from './fake-supabase.ts';
import { fakeMic, record, toSayIt } from './say-it.ts';

// "Would they understand me?" (ADR 0014) in the coffee corner, with Chromium's fake microphone
// and our function (api/understood.ts) faked. It is the press of a player who said no to sending
// every recording (#1791, ask-once.spec.ts).
test.use(fakeMic);

const SAID_NO = { recordings: { send_recordings: false } };

test('sends a recording to Groq only when asked, and shows what it heard', async ({ page }) => {
  await signedIn(page, [], [], null, GREETINGS, SAID_NO);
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
    await signedIn(page, [], [], null, GREETINGS, SAID_NO);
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
