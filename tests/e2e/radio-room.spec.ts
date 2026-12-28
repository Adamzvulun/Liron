import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { signedIn, type SaveSessionArgs } from './fake-supabase.ts';
import { grows } from './grows.ts';
import { ditSeconds, schedule } from '../../src/subjects/morse/timing.ts';

// The Radio Room on the air (E16): after the Far Station, operators call CQ each day. Keying a
// whole contact right is too slow for a test, so this checks the door, setting up your station,
// who's calling, QRS, the operator's own AGN, and a contact that misses the log.
const KOCH = 'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X';
const keyer = {
  unlocked: 41,
  met: [...KOCH],
  trials: [1, 2, 3, 4, 5],
  sending: { drills: 20, ditMs: 80 },
  rankTrials: ['lamp-signal'],
  ranks: ['listener', 'keyer'],
};
const operator = {
  ...keyer,
  rankTrials: ['lamp-signal', 'far-station'],
  ranks: ['listener', 'keyer', 'operator'],
};

const saves = (page: Page) => {
  const sent: SaveSessionArgs[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/rpc/save_session_on')) sent.push(r.postDataJSON() as SaveSessionArgs);
  });
  return sent;
};

/** One short press on the brass key, then Done. */
async function keyOnce(page: Page) {
  const pad = page.getByRole('button', { name: /Morse key/ });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no key');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
  await page.getByRole('button', { name: 'Done' }).click();
}

/** Three long presses, a letter gap apart, then Done: three letters for the free turn. */
async function keyThree(page: Page) {
  const pad = page.getByRole('button', { name: /Morse key/ });
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  if (!box) throw new Error('no key');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 3; i++) {
    await page.mouse.down();
    await page.waitForTimeout(240);
    await page.mouse.up();
    await page.waitForTimeout(330);
  }
  await page.getByRole('button', { name: 'Done' }).click();
}

/** All eight turns with a ragchewer, as fast as possible: nothing here needs to be right. */
async function workTurns(page: Page, afterNews: () => Promise<unknown>) {
  for (let turn = 1; turn <= 8; turn++) {
    await expect(page.getByText(new RegExp(`Turn ${turn} of 8`))).toBeVisible();
    if (turn === 6) await keyThree(page);
    else if (turn === 7 || (turn % 2 === 0 && turn < 6)) {
      await keyOnce(page);
      await keyOnce(page);
    } else {
      for (const box of await page.getByRole('textbox').all()) await box.fill('1');
      await page.getByRole('button', { name: 'Over' }).click();
    }
    // Your own news was turn 6: they answer it before they sign.
    if (turn === 6) await afterNews();
  }
}

/** Keeps the dits and dahs of everything sent to the speakers, one string per sending. */
const listen = (page: Page) =>
  page.addInitScript((dit) => {
    const sent = new Map<AudioParam, { from: number; marks: string }>();
    (window as unknown as { onAir: () => string[] }).onAir = () =>
      [...sent.values()].map((s) => s.marks);
    const set = AudioParam.prototype.setValueAtTime;
    AudioParam.prototype.setValueAtTime = function (value, at) {
      const s = sent.get(this) ?? { from: 0, marks: '' };
      sent.set(this, s);
      // The player sets 0 where a tone starts, and its level again just before it ends.
      if (value === 0) s.from = at;
      else s.marks += at - s.from > 2 * dit ? '-' : '.';
      return set.call(this, value, at);
    };
  }, ditSeconds(15)); // Marta's speed

/** Marta's sign-off with the plain answer in front of it, as dits and dahs. */
const PLAIN_SIGN_OFF = schedule('R R FB <BT> TNX FER QSO ADAM 73 <SK> MI2RK DE QM2RTA', {
  charWpm: 15,
})
  .tones.map((t) => (t.dur > 2 * ditSeconds(15) ? '-' : '.'))
  .join('');

/** How often that sign-off was sent. Stopping it mid-tone can leave one mark more at the end. */
const plainSignOffs = async (page: Page) =>
  (await page.evaluate(() => (window as unknown as { onAir: () => string[] }).onAir())).filter(
    (marks) => marks.startsWith(PLAIN_SIGN_OFF),
  ).length;

/** The script stood in for the AI, the try is in the logbook, and nothing says anything broke. */
async function endsFromTheScript(page: Page, sent: SaveSessionArgs[], contacts: number) {
  expect(await plainSignOffs(page)).toBe(contacts);
  await expect(page.getByText('MARTA’s news: MY CLASS IS LISTENING')).toBeVisible();
  await expect(page.getByText(/You told them: [A-Z0-9]/)).toBeVisible();
  await expect(page.getByText(/MARTA answered/)).toHaveCount(0);
  await expect.poll(() => sent.length).toBe(contacts);
  const radio = (sent.at(-1)?.p_state as { radio: { log: unknown[] } }).radio;
  expect(radio.log).toHaveLength(contacts);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(
    /error|went wrong|failed|busy|\blimit|not set up|unavailable/i,
  );
}

const onAirAlready = {
  ...operator,
  radio: { call: 'MI2RK', name: 'ADAM', qth: 'HAIFA', contacts: 0, cleanFast: false, log: [] },
};

test.describe('The Radio Room on the air (E16)', () => {
  test('names, the log’s count and the copy field grow with the text (#1217)', async ({ page }) => {
    const radio = {
      call: 'MI2RK',
      name: 'ADAM',
      qth: 'HAIFA',
      contacts: 0,
      cleanFast: false,
      log: [],
    };
    await signedIn(page, [], [], { ...operator, radio });
    await page.goto('/signal-tower?open=radio');
    await grows(page, '.qso__op h3', '.qso__count strong');
    await page
      .getByRole('button', { name: /^Answer / })
      .first()
      .click();
    await grows(page, '.qso__field input');
  });

  test('the operators’ names fit a small phone at 200% text (#1217)', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const radio = {
      call: 'MI2RK',
      name: 'ADAM',
      qth: 'HAIFA',
      contacts: 0,
      cleanFast: false,
      log: [],
    };
    await signedIn(page, [], [], { ...operator, radio });
    await page.goto('/signal-tower?open=radio');
    await expect(page.getByRole('heading', { name: 'Marta, a schoolteacher' })).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 225% !important }' });
    await page.evaluate(() => document.fonts.ready);
    const over = await page.evaluate(() => {
      const right = (s: string) => document.querySelector(s)?.getBoundingClientRect().right ?? 0;
      return {
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        past: Math.max(0, right('.qso__room') - right('section.qso')),
      };
    });
    expect(over).toEqual({ sideways: 0, past: 0 });
  });

  test('stays shut until the Far Station is passed', async ({ page }) => {
    await signedIn(page, [], [], keyer);
    await page.goto('/signal-tower?open=radio');
    await expect(
      page.getByText(/come on the air once you’ve worked the Far Station/),
    ).toBeVisible();
    // Both stand in the Radio Room's own picture (#1044), not the tower's.
    const room = page.locator('.hall-backdrop[data-hall="radio"]');
    await expect(room.locator('picture img')).toHaveClass(/place-picture--in/);
    await page.getByRole('button', { name: 'The Far Station' }).click();
    await expect(page.getByRole('heading', { name: 'The Far Station' })).toBeVisible();
    await expect(room).toHaveCount(1);
    await page.getByRole('button', { name: '← Tower hall' }).click();
    // The lessons sit at the listening desk (#1043); the trials face the ground floor.
    for (const [open, hall] of [
      ['koch', 'desk'],
      ['trial', 'ground'],
    ]) {
      await page.goto(`/signal-tower?open=${open}`);
      await expect(page.locator(`.hall-backdrop[data-hall="${hall}"] picture img`)).toHaveClass(
        /place-picture--in/,
      );
    }
  });

  test('set up your station, answer a CQ, ask for QRS, and log the try', async ({ page }) => {
    const sent = saves(page);
    await signedIn(page, [], [], operator);
    await page.goto('/signal-tower');
    await page.getByRole('tab', { name: /^Lamp room/ }).click();
    await page.getByRole('button', { name: /Radio Room.*On the air · 3 calling/ }).click();

    // Your station: a name and a town, letters only, and a callsign to keep.
    const go = page.getByRole('button', { name: 'Get my callsign' });
    await expect(go).toBeDisabled();
    await page.getByLabel('Your name on the air').fill('Ad4m');
    await expect(page.getByLabel('Your name on the air')).toHaveValue('ADM');
    await page.getByLabel('Your town (QTH)').fill('Haifa');
    await go.click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]?.p_xp).toBe(0);
    const radio = (sent[0]?.p_state as { radio: { call: string; name: string } }).radio;
    expect(radio).toMatchObject({ name: 'ADM', qth: 'HAIFA', contacts: 0 });
    expect(radio.call).toMatch(/^[A-Z0-9]+$/);

    // Who's calling: the three who are open at once.
    await expect(page.getByText(`your call ${radio.call}`)).toBeVisible();
    for (const who of ['Nils, a fellow newcomer', 'Marta, a schoolteacher', 'Captain Ivo']) {
      await expect(page.getByRole('heading', { name: new RegExp(who) })).toBeVisible();
    }
    await expect(
      page.getByText('Next on the air: Kai, on a mountaintop, after 3 more'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Answer MARTA' }).click();
    await expect(page.getByText(/Turn 1 of 8 · Marta, a schoolteacher · 15 wpm/)).toBeVisible();

    // QRS, even while she sends: 5 wpm slower, and no slower than 10.
    await page.getByRole('button', { name: /QRS/ }).click();
    await expect(page.getByText(/· 10 wpm ·/)).toBeVisible();
    await expect(page.getByRole('button', { name: /QRS/ })).toHaveCount(0);
    await page.getByLabel('Their call').fill('qm2rta');
    await page.getByRole('button', { name: 'Over' }).click();

    // Answer with the key; garbled keying gets her own PSE AGN.
    await keyOnce(page);
    await expect(page.getByText('PSE AGN')).toBeVisible();
    await keyOnce(page);

    // Her report.
    await page.getByLabel('Signal report (RST)').fill('579');
    await page.getByLabel('Their name').fill('MARTA');
    await page.getByLabel('Their town (QTH)').fill('PORTO');
    await page.getByRole('button', { name: 'Over' }).click();
    await keyOnce(page);
    await keyOnce(page);

    // Her chatter: the temperature.
    await page.getByLabel('Their temperature (°C)').fill('99');
    await page.getByRole('button', { name: 'Over' }).click();

    // Your own news (ADR 0037): free, not scored, and you can skip it.
    await expect(page.getByText(/Turn 6 of 8/)).toBeVisible();
    await expect(page.getByText(/key a few words of your own news for MARTA/)).toBeVisible();
    await page.getByRole('button', { name: 'Skip: no news today' }).click();
    await keyOnce(page);
    await keyOnce(page);

    // Her sign-off: nothing to copy.
    await expect(page.getByText('Turn 8 of 8')).toBeVisible();
    await page.getByRole('button', { name: 'Over' }).click();

    await expect(
      page.getByRole('heading', { name: 'The contact didn’t make the log' }),
    ).toBeVisible();
    await expect(page.getByText('+5 XP')).toBeVisible();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1]?.p_xp).toBe(5);
    expect(sent[1]?.p_events).toEqual([{ kind: 'qso', count: 1 }]);
    const after = (sent[1]?.p_state as { radio: { contacts: number; log: unknown[] } }).radio;
    expect(after.contacts).toBe(0);
    expect(after.log).toEqual([{ op: 'marta', day: expect.any(String), ok: false }]);

    await page.getByRole('button', { name: 'The Radio Room' }).click();
    await expect(page.getByText('0 contacts logged')).toBeVisible();
    await expect(page.getByText('didn’t make the log')).toBeVisible();
  });

  test('an operator’s news is written live, they answer yours, and both are remembered (E15)', async ({
    page,
  }) => {
    const sent = saves(page);
    const asked: { kind: string; heard?: string }[] = [];
    await page.route('**/api/partner', async (route) => {
      const ask = route.request().postDataJSON() as { kind: string };
      asked.push(ask);
      const text = ask.kind === 'radio-reply' ? 'FB on ur news, GL 73' : 'Cat caught a mouse, 73!';
      await route.fulfill({ json: { text, left: 39 } });
    });
    await signedIn(page, [], [], {
      ...operator,
      radio: { call: 'MI2RK', name: 'ADAM', qth: 'HAIFA', contacts: 0, cleanFast: false, log: [] },
    });
    await page.goto('/signal-tower?open=radio');
    await expect(
      page.getByText(/Operators’ news, and their answer to yours, is written live by an AI/),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Answer MARTA' }).click();
    await expect.poll(() => asked.length).toBe(1);
    expect(asked[0]).toMatchObject({
      kind: 'radio-news',
      operator: 'marta',
      learner: { name: 'ADAM', place: 'HAIFA', contacts: 0 },
      past: [],
      told: [],
    });

    await workTurns(page, () => expect.poll(() => asked.length).toBe(2));
    await expect(page.getByText('MARTA’s news: CAT CAUGHT A MOUSE')).toBeVisible();
    expect(asked[1]).toMatchObject({ kind: 'radio-reply', news: 'CAT CAUGHT A MOUSE' });
    const heard = asked[1]?.heard ?? '';
    expect(heard.replace(/ /g, '')).toMatch(/^[A-Z0-9]{3,}$/);
    await expect(page.getByText('MARTA answered: FB ON UR NEWS, GL')).toBeVisible();
    await expect.poll(() => sent.length).toBe(1);
    const radio = (
      sent[0]?.p_state as {
        radio: { notes?: Record<string, string[]>; told?: Record<string, string[]> };
      }
    ).radio;
    expect(radio.notes).toEqual({ marta: ['CAT CAUGHT A MOUSE'] });
    expect(radio.told).toEqual({ marta: [heard] });
  });

  test('the room’s note names Groq as who writes live, not Google (#1771)', async ({ page }) => {
    await signedIn(page, [], [], onAirAlready);
    await page.goto('/signal-tower?open=radio');
    await expect(page.locator('.qso__ai-note')).toContainText('Groq');
    await expect(page.locator('body')).not.toContainText(/Google|Gemini/i);
  });

  test('when the AI refuses, twice over, the operator speaks from the script (#1771)', async ({
    page,
  }) => {
    const sent = saves(page);
    // Every way the function says no, in the order they're met: news, answer, news, answer.
    const no = [
      { status: 502, error: 'failed' },
      { status: 503, error: 'busy' },
      { status: 429, error: 'site-limit' },
      { status: 503, error: 'not-set-up' },
    ];
    let asked = 0;
    await page.route('**/api/partner', (route) => {
      const { status, error } = no[asked++] as (typeof no)[number];
      return route.fulfill({ status, json: { error } });
    });
    await listen(page);
    await signedIn(page, [], [], onAirAlready);
    await page.goto('/signal-tower?open=radio');
    await page.getByRole('button', { name: 'Answer MARTA' }).click();
    for (const contacts of [1, 2]) {
      await workTurns(page, () => expect.poll(() => asked).toBe(contacts * 2));
      await endsFromTheScript(page, sent, contacts);
      if (contacts === 1) await page.getByRole('button', { name: 'Try again' }).click();
    }
    expect(asked).toBe(no.length);
    await page.getByRole('button', { name: 'The Radio Room' }).click();
    await expect(page.getByText('didn’t make the log')).toHaveCount(2);
  });

  test('when the AI never answers, the operator stops waiting and signs off (#1771)', async ({
    page,
  }) => {
    const sent = saves(page);
    let asked = 0;
    await page.route('**/api/partner', () => void asked++);
    await listen(page);
    await page.clock.install();
    await signedIn(page, [], [], onAirAlready);
    await page.goto('/signal-tower?open=radio');
    await page.getByRole('button', { name: 'Answer MARTA' }).click();
    await workTurns(page, async () => {
      await expect(page.getByText(/is keying an answer/)).toBeVisible();
      await expect.poll(() => asked).toBe(2);
      await page.clock.runFor(6_000);
    });
    await endsFromTheScript(page, sent, 1);
    await page.getByRole('button', { name: 'The Radio Room' }).click();
    await expect(page.getByText('didn’t make the log')).toBeVisible();
  });

  for (const width of [390, 320])
    test(`a long town to key breaks between letters at ${width} px (#1374)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const radio = {
        call: 'MI2RK',
        name: 'ADAM',
        qth: 'LLANFAIRPG',
        contacts: 0,
        cleanFast: false,
        log: [],
      };
      await signedIn(page, [], [], { ...operator, radio });
      await page.goto('/signal-tower?open=radio');
      await page.getByRole('button', { name: 'Answer MARTA' }).click();
      await page.getByLabel('Their call').fill('qm2rta');
      await page.getByRole('button', { name: 'Over' }).click();
      await keyOnce(page);
      await keyOnce(page);
      await page.getByLabel('Signal report (RST)').fill('579');
      await page.getByLabel('Their name').fill('MARTA');
      await page.getByLabel('Their town (QTH)').fill('PORTO');
      await page.getByRole('button', { name: 'Over' }).click();
      await expect(page.getByText(/Turn 4 of 8/)).toBeVisible();
      await expect(page.locator('.send__target')).toHaveAttribute('aria-label', /LLANFAIRPG/);
      const wider = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(wider).toBe(0);
    });
});
