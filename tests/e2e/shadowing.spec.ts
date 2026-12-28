import { onChromium } from './engine.ts';
import { expect, test, pastDoubleTap } from './fixtures.ts';
import { deckWord, signedIn, type SubjectCall } from './fake-supabase.ts';
import { secondTap } from './second-tap.ts';
import pack from '../../content/arabic/core-words.json' with { type: 'json' };

// Shadowing at the echo well (#194), with Chromium's fake microphone (a beep) allowed without a
// prompt. Made-up deck-like rows under the ids of the first chapter's words and their sentences
// (content/arabic/core-words.json), not the deck's own.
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

const FIRST = (pack.items[0]?.data.words ?? []).filter((w) => w.sentence).slice(0, 2);
const SENTENCES = ['أيوه أنا جاهز', 'لا مش هلأ والله'];
const ROWS = FIRST.flatMap((w, i) => [
  { ...deckWord(i + 1, 'كلمة', w.gloss), item_id: w.deck },
  {
    ...deckWord(i + 11, SENTENCES[i] ?? 'جملة قصيرة هون', `sentence ${i + 1}`),
    item_id: w.sentence ?? '',
  },
]);

test('shadow two sentences, listen back, judge them, and the round is saved', async ({ page }) => {
  const calls: SubjectCall[] = [];
  await signedIn(page, [], calls, { lesson: 2 }, ROWS);
  const uploads: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && /understood/.test(r.url())) uploads.push(r.url());
  });
  await page.goto('/caravanserai?open=echo');
  await page.getByRole('button', { name: 'Shadow sentences' }).click();

  for (let i = 0; i < 2; i++) {
    await expect(page.getByText(`Shadowing · ${i + 1} of 2`)).toBeVisible();
    await expect(page.getByText(`sentence ${i + 1}`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '● Shadow at 75%' }).click();
    const judge = page.getByRole('group', { name: 'How did it go?' });
    await expect(judge).toBeVisible();
    // A double tap's second half judges nothing (#1217).
    await secondTap(page, judge.getByRole('button', { name: 'In step' }));
    await expect(judge).toBeVisible();
    // The take is kept in the tab: hear it, the speaker, and both together.
    const back = page.getByRole('group', { name: 'Listen back' });
    await expect(back.getByRole('button', { name: '▶ Together' })).toBeVisible();
    await back.getByRole('button', { name: '▶ Together' }).click();
    // The next take is at full speed.
    await expect(page.getByRole('button', { name: '● Shadow at full speed' })).toBeVisible();
    await judge.getByRole('button', { name: i === 0 ? 'In step' : 'Lost' }).click();
  }
  await expect(page.getByText('Shadowing · done')).toBeVisible();
  await expect(page.getByText('+6 XP')).toBeVisible();

  await expect.poll(() => calls.some((c) => c.rpc === 'save_subject_state')).toBe(true);
  const saved = calls.find((c) => c.rpc === 'save_subject_state')?.args as {
    p_state: { echo: { shadowed: number } };
  };
  expect(saved.p_state.echo.shadowed).toBe(2);
  const reviews = calls
    .filter((c) => c.rpc === 'record_review')
    .map((c) => (c.args as { p_item: string }).p_item);
  expect(reviews.sort()).toEqual(FIRST.map((w) => `shadow:${w.sentence}`).sort());
  // Nothing was uploaded: the recordings never left the tab.
  expect(uploads).toEqual([]);
});

test('the start card no longer says flatly that recordings stay on this device (#1791)', async ({
  page,
}) => {
  await signedIn(page, [], [], { lesson: 2 }, ROWS);
  await page.goto('/caravanserai?open=echo');
  await expect(page.getByRole('heading', { name: 'Speak along' })).toBeVisible();
  // Not so once the check is pressed.
  await expect(page.getByText(/recordings stay on this device\./i)).toHaveCount(0);
});

// The speaker’s voice can get into the take, so the echo well keeps its press (#1791).
for (const choice of [null, true, false])
  test(`asks Groq what it heard only on a press, as a hint (#196): choice ${String(choice)}`, async ({
    page,
  }) => {
    await signedIn(page, [], [], { lesson: 2 }, ROWS, {
      recordings: { send_recordings: choice },
    });
    const sent: string[] = [];
    await page.route('**/api/understood', (route) => {
      sent.push(route.request().method());
      return route.fulfill({ status: 200, json: { text: SENTENCES[0], left: 99 } });
    });
    await page.goto('/caravanserai?open=echo');
    await page.getByRole('button', { name: 'Shadow sentences' }).click();
    await page.getByRole('button', { name: '● Shadow at 75%' }).click();
    const ask = page.getByRole('button', { name: 'What would they hear?' });
    await expect(ask).toBeVisible();
    await expect(page.getByText('Wear headphones when you shadow')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yes, send them' })).toHaveCount(0);
    await pastDoubleTap(page); // long enough for a send by itself to have left
    expect(sent).toHaveLength(0);

    await ask.click();
    await expect(page.getByText('It heard:')).toBeVisible();
    // A hint, not a score: a take over the speaker may hold the speaker's voice too.
    await expect(page.getByText('Understood ✓')).toBeHidden();
    expect(sent).toEqual(['POST']);
    // You still judge it yourself.
    await page.getByRole('group', { name: 'How did it go?' }).getByRole('button').first().click();
    await expect(page.getByText('Shadowing · 2 of 2')).toBeVisible();
  });

test('a recording that fails twice says so twice, and Try again keeps the keyboard', async ({
  page,
}) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  let broken = true;
  await page.route('**/object/sign/private-media/**', (route) =>
    broken && route.request().method() === 'GET' ? route.abort() : route.fallback(),
  );
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Shadow sentences' })
    .click();
  const hear = page.getByRole('button', { name: /^▶ Hear it/ });
  await hear.click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('This recording couldn’t play.');
  const first = await alert.elementHandle();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(hear).toBeFocused();
  // A new notice, so it is read out again.
  await expect(alert).toContainText('This recording couldn’t play.');
  expect(await first?.evaluate((e) => e.isConnected)).toBe(false);
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(alert).toHaveCount(0);
  await expect(hear).toBeFocused();
});

test('a recording still not there after ten seconds is said, and is no take', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  await page.route('**/object/sign/private-media/**', (route) =>
    route.request().method() === 'GET' ? undefined : route.fallback(),
  );
  await page.clock.install();
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Shadow sentences' })
    .click();
  // The ten seconds start with the play, which waits for the microphone: “■ Stop” shows sooner.
  const asked = page.waitForRequest(
    (r) => r.method() === 'GET' && r.url().includes('/object/sign/private-media/'),
  );
  await page.getByRole('button', { name: /^● Shadow at/ }).click();
  await asked;
  await expect(page.getByRole('button', { name: '■ Stop' })).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(page.getByRole('alert')).toContainText('This recording couldn’t play.');
  await expect(page.getByRole('button', { name: /^● Shadow at/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);
});

test('Stop and ten seconds both end a take still waiting for its link', async ({ page }) => {
  await signedIn(page, [], [], { words: { chapter: 3 } }, ROWS);
  // Neither the link nor the recording ever answers.
  await page.route('**/object/sign/private-media**', () => {});
  // Says when the microphone has answered and the take is recording; nothing on screen does.
  await page.addInitScript(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (this: MediaRecorder, slice?: number) {
      start.call(this, slice);
      document.body.dataset.recording = 'yes';
    };
  });
  await page.clock.install();
  await page.goto('/caravanserai?open=echo');
  await page
    .getByRole('region', { name: 'The echo well' })
    .getByRole('button', { name: 'Shadow sentences' })
    .click();
  const shadow = page.getByRole('button', { name: /^● Shadow at/ });
  const stop = page.getByRole('button', { name: '■ Stop' });
  await shadow.click();
  // “■ Stop” shows sooner, and until the take has started there is nothing for it to end (#1412).
  await expect(page.locator('body[data-recording]')).toBeAttached();
  // Each takes the other’s place: a player’s pause, or it is a double tap (#1412).
  await pastDoubleTap(page);
  await stop.click();
  await expect(shadow).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await pastDoubleTap(page);
  await shadow.click();
  await expect(stop).toBeVisible();
  // The microphone is asked for before the play: the ten seconds start once it has answered.
  await expect(async () => {
    await page.clock.runFor(10_000);
    await expect(page.getByRole('alert')).toBeVisible({ timeout: 100 });
  }).toPass();
  await expect(page.getByRole('alert')).toContainText('This recording couldn’t play.');
  await expect(shadow).toBeVisible();
  await expect(page.getByRole('group', { name: 'How did it go?' })).toHaveCount(0);
});
