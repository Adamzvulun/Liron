import { onChromium } from './engine.ts';
import { expect, pastDoubleTap, test } from './fixtures.ts';
import { signedIn } from './fake-supabase.ts';

// Say your line at the inn (E17, ADR 0014, 0038), with Chromium's fake microphone (a beep)
// allowed without a prompt. Our functions are faked: Whisper "hears" a line, the regular answers.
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

const GUEST = { lesson: 8, done: true, guest: true, ranks: ['guest'] };

test('say your line: Whisper writes it in the box, and you send it', async ({ page }) => {
  const asked: { turns: { who: string; text: string }[] }[] = [];
  await page.route('**/api/partner', async (route) => {
    asked.push(route.request().postDataJSON() as (typeof asked)[number]);
    await route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } });
  });
  let heard = 0;
  await page.route('**/api/understood', (route) => {
    heard++;
    return route.fulfill({ json: { text: 'منيح الحمد لله', left: 90 } });
  });
  await signedIn(page, [], [], {
    ...GUEST,
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await expect(page.getByText(/or say into the microphone/)).toBeVisible();
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await expect(page.getByText('أهلا! كيفك؟')).toBeVisible();
  expect(heard).toBe(0);

  await page.getByRole('button', { name: '🎙 Say your line' }).click();
  await pastDoubleTap(page); // the line is said before it is stopped
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('منيح الحمد لله');
  expect(heard).toBe(1);
  await page.getByRole('button', { name: 'Say it' }).click();
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1]?.turns.at(-1)).toEqual({ who: 'you', text: 'منيح الحمد لله' });
});

test('when the listening fails for everyone, it says so and you can type (ADR 0041)', async ({
  page,
}) => {
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } }),
  );
  await page.route('**/api/understood', (route) =>
    route.fulfill({ status: 429, json: { error: 'site-limit' } }),
  );
  await signedIn(page, [], [], {
    ...GUEST,
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await page.getByRole('button', { name: '🎙 Say your line' }).click();
  await pastDoubleTap(page); // the line is said before it is stopped
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(page.getByText('The listening is used up for everyone today.')).toBeVisible();
  await expect(page.getByLabel('Your line, in Arabic')).toHaveValue('');
  await expect(page.getByLabel('Your line, in Arabic')).toBeEditable();
});

test('when today’s last checks go to others first, it says so and you can type (#1792)', async ({
  page,
}) => {
  await page.route('**/api/partner', (route) =>
    route.fulfill({ json: { text: 'أهلا! كيفك؟', left: 50 } }),
  );
  await page.route('**/api/understood', (route) =>
    route.fulfill({ status: 429, json: { error: 'others-first' } }),
  );
  await signedIn(page, [], [], {
    ...GUEST,
    chat: { name: 'Adam', told: {}, chats: 0, hebrew: false },
  });
  await page.goto('/caravanserai?open=chat');
  await page.getByRole('button', { name: /Salim the carter/ }).click();
  await page.getByRole('button', { name: '🎙 Say your line' }).click();
  await pastDoubleTap(page); // the line is said before it is stopped
  await page.getByRole('button', { name: '■ Stop' }).click();
  await expect(
    page.getByText(
      'Others are practicing too, and today’s last checks go to them first. Type your line instead.',
    ),
  ).toBeVisible();
  await expect(page.getByLabel('Your line, in Arabic')).toBeEditable();
});
