import type { Page } from '@playwright/test';
import { codeFor } from '../../src/subjects/morse/code.ts';
import { expect, test } from './fixtures.ts';
import { fakeSession, friendCard, signedIn, type Extras } from './fake-supabase.ts';
import { wireRelay } from './fake-realtime.ts';
import { keyExact } from './key-text.ts';

// The wire: live Morse between friends (task 3.6, #331; ADR 0046). Two pages share one fake
// Realtime relay, each signed in as one of two friends: what one keys, the other hears and reads. Who may join is tested in the
// database (fellowship.test.ts, "the wire").

const BASMA = '00000000-0000-0000-0000-0000000000b2';
const MORSE = { unlocked: 24, met: [...'KMURESNAPTLWI.JZ=FOY,VG5'], trials: [1, 2] };
const ADAM = fakeSession().user.id;
const withFriend: Extras = { fellowship: { friends: [friendCard(BASMA, 'Basma')] } };
const asBasma: Extras = {
  me: { id: BASMA, name: 'Basma' },
  fellowship: { friends: [friendCard(ADAM, 'Adam')] },
};

async function openLine(
  page: Page,
  relay: ReturnType<typeof wireRelay>,
  who: Extras = withFriend,
  friend = 'Basma',
) {
  await relay.connect(page);
  await signedIn(page, [], [], MORSE, [], who);
  await page.goto('/signal-tower?open=wire');
  await page.getByRole('button', { name: `Open a line to ${friend}` }).click();
}

/** Basma keys PARIS HI to the page, which opens its line first; it must read just that. */
async function hearBasmaKeyParisHi(page: Page) {
  const relay = wireRelay();
  await openLine(page, relay);
  await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
  const topic = relay.sent[0]?.topic.replace('realtime:', '') ?? '';
  const say = (d: 0 | 1, t: number) => relay.say(topic, 'key', { d, t, u: BASMA });
  // A key-up with no key-down says nothing, but sets the clock: what follows is 2 s early, so a
  // busy machine can't make a message late, which would stretch a gap by design (ADR 0046).
  say(0, -2_000);
  // Keyed cleanly on Basma’s clock: a dit of 80 ms, one dit inside a letter, three after it.
  const DIT = 80;
  let t = 0;
  for (const word of ['PARIS', 'HI']) {
    for (const letter of word) {
      for (const element of codeFor(letter) ?? '') {
        say(1, t);
        t += element === '.' ? DIT : 3 * DIT;
        say(0, t);
        t += DIT;
      }
      t += 2 * DIT;
    }
    t += 4 * DIT;
  }
  await expect(page.getByTestId('wire-heard')).toHaveText('PARIS HI', { timeout: 15_000 });
}

/** Keys a mark on the space bar for `ms`, then rests `gap` ms. */
async function key(page: Page, ms: number, gap: number) {
  await page.keyboard.down(' ');
  await page.waitForTimeout(ms);
  await page.keyboard.up(' ');
  await page.waitForTimeout(gap);
}

/** Listens in on the friend’s tone (760 Hz), before the page is opened. */
async function hearFriendTone(page: Page) {
  await page.addInitScript(() => {
    const tones: { level: AudioParam; osc: AudioNode; off?: boolean }[] = [];
    Object.assign(window, { friendTones: tones });
    const connect = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (
        this instanceof OscillatorNode &&
        this.frequency.value === 760 &&
        a[0] instanceof GainNode
      )
        tones.push({ level: a[0].gain, osc: this });
      return connect.apply(this, a);
    } as typeof AudioNode.prototype.connect;
    const stop = OscillatorNode.prototype.stop;
    OscillatorNode.prototype.stop = function (this: OscillatorNode, when?: number) {
      for (const t of tones) if (t.osc === this) t.off = true;
      stop.call(this, when);
    };
  });
}

/** Is the friend’s tone sounding now? */
const toneSounds = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { friendTones: { level: AudioParam; off?: boolean }[] }).friendTones.some(
      (t) => !t.off && t.level.value > 0.01,
    ),
  );

/** Where the friend’s newest mark ends on their strip, of 1000: there, it is still running. */
const markEnd = (page: Page) =>
  page
    .locator('.wire__theirs .send__strip rect')
    .evaluateAll((marks) =>
      Math.max(
        0,
        ...marks.map((m) => Number(m.getAttribute('x')) + Number(m.getAttribute('width'))),
      ),
    );

/** The friend’s key is down here: heard, and drawn up to now. */
async function friendHolds(page: Page) {
  await expect.poll(() => toneSounds(page)).toBe(true);
  await expect.poll(() => markEnd(page)).toBeGreaterThan(990);
}

/** No tone, and no mark still running. Soft: what comes after is its own question. */
async function friendLetGo(page: Page, after: string) {
  await expect.soft.poll(() => toneSounds(page), `no tone ${after}`).toBe(false);
  await expect.soft.poll(() => markEnd(page), `no running mark ${after}`).toBeLessThan(950);
}

test.describe('the wire', () => {
  test('friends that couldn’t be read are not called none, and can be read again (#1413)', async ({
    page,
  }) => {
    await signedIn(page, [], [], MORSE, [], withFriend);
    const down = '**/rest/v1/rpc/fellowship';
    await page.route(down, (route) => route.fulfill({ status: 500, json: { message: 'down' } }));
    await page.goto('/signal-tower?open=wire');
    await expect(page.getByRole('alert')).toContainText('Your friends couldn’t be read.');
    await expect(page.getByText('The wire is for friends.')).toHaveCount(0);
    await page.unroute(down);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Open a line to Basma' })).toBeVisible();
  });

  test('two friends on the line hear and read each other’s key', async ({ browser }) => {
    test.setTimeout(60_000);
    const relay = wireRelay();
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await openLine(a, relay);
    await expect(a.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
    await openLine(b, relay, asBasma, 'Adam');
    for (const [p, friend] of [
      [a, 'Basma'],
      [b, 'Adam'],
    ] as const) {
      await expect(p.getByText(`${friend} is on the line.`)).toBeVisible({ timeout: 10_000 });
    }
    // K: dah dit dah, at a slow, clean 12 wpm.
    await key(a, 300, 100);
    await key(a, 100, 100);
    await key(a, 300, 900);
    await expect(b.getByTestId('wire-heard')).toHaveText('K', { timeout: 5_000 });
    expect(relay.sent.filter((m) => m.event === 'key')).toHaveLength(6);
    // Only the key's edges, the sender's clock and who sent it go over the wire.
    expect(relay.sent.find((m) => m.event === 'key')?.payload).toEqual({ d: 1, t: 0, u: ADAM });
    await a.context().close();
    await b.context().close();
  });

  test('timers that fire late keep the friend’s rhythm (#1631)', async ({ page }) => {
    // A busy device: each timer is up to 80 ms late, none overtaking another.
    await page.addInitScript(() => {
      const set = window.setTimeout.bind(window);
      const late = [80, 5, 60, 0, 70, 10, 45];
      let n = 0;
      let last = 0;
      window.setTimeout = ((fn: () => void, ms = 0) => {
        if (ms <= 0 || ms > 8_000) return set(fn, ms);
        last = Math.max(performance.now() + ms + (late[n++ % late.length] ?? 0), last + 1);
        return set(fn, last - performance.now());
      }) as typeof window.setTimeout;
    });
    await hearBasmaKeyParisHi(page);
  });

  // A message that comes late gets a timer of no delay, which can run before the one ahead of it.
  test('timers that fire out of turn still play the friend’s key in order', async ({ page }) => {
    // Every other timer is 600 ms late, so the ones set after it run first.
    await page.addInitScript(() => {
      const set = window.setTimeout.bind(window);
      let n = 0;
      window.setTimeout = ((fn: () => void, ms = 0) =>
        set(fn, ms <= 0 || ms > 8_000 || n++ % 2 ? ms : ms + 600)) as typeof window.setTimeout;
    });
    await hearBasmaKeyParisHi(page);
  });

  test('a dropped line says so, and comes back by itself', async ({ browser }) => {
    test.setTimeout(60_000);
    const relay = wireRelay();
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await openLine(a, relay);
    await openLine(b, relay, asBasma, 'Adam');
    await expect(a.getByText('Basma is on the line.')).toBeVisible({ timeout: 10_000 });
    relay.drop();
    await expect(a.getByText('The line dropped. Reconnecting…')).toBeVisible();
    await expect(a.getByText('Basma is on the line.')).toBeVisible({ timeout: 20_000 });
    await a.context().close();
    await b.context().close();
  });

  test('hanging up tells the friend at once (review, 2026-11-19)', async ({ browser }) => {
    test.setTimeout(60_000);
    const relay = wireRelay();
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await openLine(a, relay);
    await openLine(b, relay, asBasma, 'Adam');
    for (const [p, friend] of [
      [a, 'Basma'],
      [b, 'Adam'],
    ] as const) {
      await expect(p.getByText(`${friend} is on the line.`)).toBeVisible({ timeout: 10_000 });
    }
    await a.getByRole('button', { name: 'Hang up' }).click();
    // Well inside the 16 seconds of silence that would tell b otherwise.
    await expect(b.getByRole('status').filter({ hasText: 'Waiting for Adam' })).toBeVisible({
      timeout: 4_000,
    });
    expect(relay.sent.filter((m) => m.event === 'bye')).toHaveLength(1);
    await a.context().close();
    await b.context().close();
  });

  test('a friend who hangs up with the key down leaves no tone behind (#1662)', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const relay = wireRelay();
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    await hearFriendTone(a);
    await openLine(a, relay);
    await openLine(b, relay, asBasma, 'Adam');
    const heard = a.getByTestId('wire-heard');
    const hangUpHolding = async (after: string) => {
      await expect(a.getByText('Basma is on the line.')).toBeVisible({ timeout: 10_000 });
      await expect(b.getByText('Adam is on the line.')).toBeVisible({ timeout: 10_000 });
      await b.keyboard.down(' ');
      await friendHolds(a);
      await b.getByRole('button', { name: 'Hang up' }).click();
      await b.keyboard.up(' ');
      await expect(a.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible({
        timeout: 4_000,
      });
      await friendLetGo(a, after);
    };

    await hangUpHolding('after they hang up');
    // Back on the line, what they key is read as keyed.
    await b.getByRole('button', { name: 'Open a line to Adam' }).click();
    await expect(a.getByText('Basma is on the line.')).toBeVisible({ timeout: 10_000 });
    await keyExact(b, 'PARIS', 80);
    await expect.soft(heard, 'read right after coming back').toHaveText(/(^| )PARIS$/, {
      timeout: 10_000,
    });
    await expect.soft.poll(() => toneSounds(a), 'quiet once the word is over').toBe(false);
    // And a second time.
    await hangUpHolding('after they hang up again');
    await a.context().close();
    await b.context().close();
  });

  // Basma as a voice on the relay, to drop the line under her key and to say two things at once.
  test('a line dropping with their key down leaves no tone behind (#1662)', async ({ page }) => {
    test.setTimeout(90_000);
    const relay = wireRelay();
    await hearFriendTone(page);
    await openLine(page, relay);
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
    const topic = relay.sent[0]?.topic.replace('realtime:', '') ?? '';
    const say = (d: 0 | 1, t: number) => relay.say(topic, 'key', { d, t, u: BASMA });
    say(0, -500);
    say(1, 0);
    await friendHolds(page);
    relay.drop();
    await expect(page.getByText('The line dropped. Reconnecting…')).toBeVisible();
    await friendLetGo(page, 'after the line drops');

    // The line comes back; her release never did. What she keys next is read as keyed.
    await expect(page.getByText('Basma is on the line.')).toBeVisible({ timeout: 20_000 });
    let t = 10_000;
    for (const letter of 'PARIS') {
      for (const element of codeFor(letter) ?? '') {
        say(1, t);
        t += element === '.' ? 80 : 240;
        say(0, t);
        t += 80;
      }
      t += 160;
    }
    await expect
      .soft(page.getByTestId('wire-heard'), 'read right after the line came back')
      .toHaveText(/(^| )PARIS$/, { timeout: 20_000 });

    // A press and a goodbye on its heels: the press, still on its way, must not sound after.
    say(0, t);
    await expect.poll(() => toneSounds(page)).toBe(false);
    say(1, t + 3_000);
    relay.say(topic, 'bye', { u: BASMA });
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
    // Past the time the press would have played: there is nothing on the screen to wait for.
    await page.waitForTimeout(4_000);
    await friendLetGo(page, 'from a press that was still on its way');
  });

  test('a line refused says so, and can be tried again', async ({ page }) => {
    const relay = wireRelay();
    relay.refuseJoins();
    await openLine(page, relay);
    await expect(page.getByRole('alert')).toHaveText(
      'The line couldn’t be opened. Check your connection, and that Basma is still your friend.',
    );
    relay.refuseJoins(false);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
  });

  test('a refused line hangs up without a goodbye to no one (review, 2026-11-19)', async ({
    page,
  }) => {
    const relay = wireRelay();
    relay.refuseJoins();
    await openLine(page, relay);
    await expect(page.getByRole('alert')).toBeVisible();
    // Off the socket, the client would post the goodbye over HTTP.
    const posted: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/realtime/v1/api/broadcast')) posted.push(r.postData() ?? '');
    });
    await page.getByRole('button', { name: 'Hang up' }).click();
    await expect(page.getByRole('button', { name: 'Open a line to Basma' })).toBeVisible();
    expect(posted).toEqual([]);
  });

  test('the brass key on a phone keys the wire too', async ({ browser }) => {
    const relay = wireRelay();
    const a = await (await browser.newContext({ hasTouch: true })).newPage();
    await openLine(a, relay);
    await expect(a.getByRole('status').filter({ hasText: 'Waiting for Basma' })).toBeVisible();
    const brass = a.getByRole('button', { name: 'Morse key: hold to key' });
    // A real press on the brass key, as a thumb makes it.
    await brass.hover();
    await a.mouse.down();
    await a.waitForTimeout(120);
    await a.mouse.up();
    await expect.poll(() => relay.sent.filter((m) => m.event === 'key').length).toBe(2);
    await a.context().close();
  });

  test('the sending table offers the wire only to a player with a friend', async ({ page }) => {
    await signedIn(page, [], [], MORSE);
    await page.goto('/signal-tower?open=sending');
    await expect(page.getByRole('button', { name: 'Sit at the key' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Key to a friend' })).toHaveCount(0);
  });

  test('from the sending table, a player with a friend opens the wire', async ({ page }) => {
    await signedIn(page, [], [], MORSE, [], withFriend);
    await page.goto('/signal-tower?open=sending');
    await page.getByRole('button', { name: 'Key to a friend' }).click();
    await expect(page.getByRole('heading', { name: 'Key to a friend' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open a line to Basma' })).toBeVisible();
  });
});
