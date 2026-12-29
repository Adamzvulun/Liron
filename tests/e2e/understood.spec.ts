import { expect, test, pastDoubleTap } from './fixtures.ts';
import { openStation } from './inn.ts';
import { GREETINGS, signedIn } from './fake-supabase.ts';
import { fakeMic, record, toSayIt } from './say-it.ts';

// "Would they understand me?" (ADR 0014) in the coffee corner, with Chromium's fake microphone
// and our function (api/understood.ts) faked. It is the press of a player who said no to sending
// every recording (#1791; the question itself is ask-once.spec.ts).
test.use(fakeMic);

test('after a no nothing goes by itself; the button sends the one recording, and says what came of it', async ({
  page,
}) => {
  const choice = { send_recordings: null as boolean | null };
  await signedIn(page, [], [], null, GREETINGS, { recordings: choice });
  // Our function, faked: it answers whatever the test says.
  const sent: { auth: string | null; type: string | null; take: string }[] = [];
  let answer: { status: number; json: object } = { status: 429, json: { error: 'others-first' } };
  await page.route('**/api/understood', (route) => {
    const r = route.request();
    const body = r.postDataBuffer()?.toString('latin1') ?? '';
    sent.push({
      auth: r.headers()['authorization'] ?? null,
      type: r.headers()['content-type'] ?? null,
      // The recording as sent, less the form’s boundary, which is new each time.
      take: body.replaceAll(body.slice(0, body.indexOf('\r\n')), ''),
    });
    return route.fulfill(answer);
  });
  await page.goto('/caravanserai');
  await openStation(page, 'Common room', /Coffee corner/);
  await toSayIt(page);
  const target = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
  const ask = page.getByRole('button', { name: 'Would they understand me?' });
  const no = page.getByRole('button', { name: 'No, keep them here' });
  await record(page);
  await no.click();
  await expect(ask).toBeVisible();
  await expect(page.getByText('Sends this recording to Groq')).toBeVisible();
  await expect.poll(() => choice.send_recordings).toBe(false);
  await pastDoubleTap(page);
  expect(sent).toHaveLength(0);

  // Everyone shares the day’s checks (#1778): a refusal says why, and the card goes on.
  await ask.click();
  await expect(
    page.getByText(
      'Others are practicing too, and the last checks go to them first. Compare by ear for now, and try again later.',
    ),
  ).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(sent[0]?.auth).toMatch(/^Bearer \S+/);
  expect(sent[0]?.type).toMatch(/^multipart\/form-data/);

  // Comparing by ear still works: the player’s own take really plays.
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function (this: HTMLMediaElement) {
      await play.call(this);
      if (this.src.startsWith('blob:')) document.body.dataset.played = 'you';
    };
  });
  await page.getByRole('button', { name: '▶ You' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-played', 'you');

  // A new take isn’t sent either, until it is asked for.
  answer = { status: 200, json: { text: target, left: 1 } };
  await record(page, '● Record again');
  await pastDoubleTap(page);
  expect(sent).toHaveLength(1);
  await ask.click();
  await expect(page.getByText('Understood ✓ · Groq heard')).toBeVisible();

  // The learner still rates; the next card asks nothing and sends nothing by itself.
  answer = { status: 429, json: { error: 'site-limit' } };
  await page.getByRole('button', { name: 'Close enough' }).click();
  await expect(page.getByText('Say it · 2 of 15')).toBeVisible();
  await record(page);
  await pastDoubleTap(page);
  await expect(no).toHaveCount(0);
  expect(sent).toHaveLength(2);
  await ask.click();
  await expect(
    page.getByText(
      'The checks everyone shares are used up for now. They come back little by little. Compare by ear, and try again in a while.',
    ),
  ).toBeVisible();
  expect(sent).toHaveLength(3);

  // A refused “Check again” keeps the focus, and a key still held presses it no second time (#1828).
  const again = page.getByRole('button', { name: 'Check again' });
  await pastDoubleTap(page);
  await again.focus();
  await page.keyboard.down('Enter');
  await expect.poll(() => sent.length).toBe(4);
  await expect(again).toBeFocused();
  await page.keyboard.down('Enter'); // held: a repeat
  await page.keyboard.up('Enter');
  await pastDoubleTap(page); // time for a second send to arrive
  expect(sent).toHaveLength(4);

  // Nor does a double tap: the second is made in the page, on the same spot, as the refusal shows.
  await again.scrollIntoViewIfNeeded();
  const at = await again.boundingBox();
  if (!at) throw new Error('no button');
  await again.evaluate(
    (button, [x, y]) => {
      let listening = false;
      new MutationObserver((_, watch) => {
        if (button.textContent !== 'Check again') listening = true;
        else if (listening) {
          watch.disconnect();
          document.body.dataset.tappedAgain = 'yes';
          button.dispatchEvent(
            new MouseEvent('click', { bubbles: true, detail: 1, clientX: x, clientY: y }),
          );
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    },
    [at.x + at.width / 2, at.y + at.height / 2] as const,
  );
  await again.click();
  await expect(page.locator('body')).toHaveAttribute('data-tapped-again', 'yes');
  await pastDoubleTap(page);
  expect(sent).toHaveLength(5);

  // Checks come back: one press sends the same recording, and the keyboard keeps its place.
  const second = (await page.locator('.arabic__phrase-ar').textContent()) ?? '';
  answer = { status: 200, json: { text: second, left: 1 } };
  await again.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Understood ✓ · Groq heard')).toBeVisible();
  await expect(again).toHaveCount(0);
  await expect(page.locator('.arabic__say-check :focus')).toHaveCount(1);
  expect(sent).toHaveLength(6);
  expect(sent[5]?.take).toBe(sent[2]?.take);
});
