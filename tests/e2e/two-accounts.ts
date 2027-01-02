import type { Page } from '@playwright/test';
import { expect, pastDoubleTap } from './fixtures.ts';
import { fakeSession, KEEPER_ID, lessonWord, signedIn, type SubjectCall } from './fake-supabase.ts';

// What the specs about two accounts on one device share (#925, #1111, #1142, #1146).
export const ADAM = fakeSession().user.id;
export const KEPT = 'waymark-other-account';
export const CURRENT = 'sb-127-auth-token';
export const keeperToken = fakeSession(KEEPER_ID).access_token;
export const REFRESH = /\/auth\/v1\/token\?grant_type=refresh_token/;

export const WORDS = ['بيت', 'تين', 'أنا', 'بنت', 'نبي', 'يابا', 'بنّ', 'تبن', 'باب', 'بابا'].map(
  (w, i) => lessonWord(i + 1, w, `word ${i + 1}`),
);

/** Who the device holds: [signed in, kept for the next switch]. */
export const held = (page: Page) =>
  page.evaluate(
    ([c, k]) => [
      JSON.parse(localStorage.getItem(c) ?? 'null')?.user?.id ?? null,
      JSON.parse(localStorage.getItem(k) ?? 'null')?.userId ?? null,
    ],
    [CURRENT, KEPT] as const,
  );

/** The keeper's token once its hour is up, as a kept one usually is. */
export const runOut = () => {
  const [head, , sig] = keeperToken.split('.');
  const old = Buffer.from(JSON.stringify({ sub: KEEPER_ID, exp: 1 })).toString('base64url');
  return `${head}.${old}.${sig}`;
};

/** Signed in as Adam, with the keeper kept: seeded once a tab, so a switch isn't undone. */
export const besideKeeper = async (page: Page, token = keeperToken) => {
  await signedIn(page);
  await page.addInitScript(
    ([key, token, id]) => {
      if (sessionStorage.getItem('kept-seeded')) return;
      localStorage.setItem(
        key,
        JSON.stringify({ userId: id, name: 'Keeper', access_token: token, refresh_token: 'r' }),
      );
      sessionStorage.setItem('kept-seeded', '1');
    },
    [KEPT, token, KEEPER_ID] as const,
  );
};

/**
 * A slow network: the sign-in service doesn't answer the switch until `answer()`, or gives up on
 * it with `answer('offline')`.
 */
export const slowSwitch = async (page: Page, inSettings = async () => {}) => {
  let answer: (how?: 'offline') => void = () => {};
  const answered = new Promise<'offline' | undefined>((done) => (answer = done));
  // Registered after the fake database's, so it answers first, then hands on.
  await page.route('**/auth/v1/user', async (route) => {
    if ((await answered) === 'offline') await route.abort();
    else await route.fallback();
  });
  await page.getByRole('link', { name: 'Settings' }).click();
  await inSettings();
  const asked = page.waitForRequest('**/auth/v1/user');
  await page.getByRole('button', { name: 'Switch to Keeper' }).click();
  await asked;
  return answer;
};

/** Signed in as Adam with the keeper kept: a tab for a hall, seeded once a tab. */
export const besideKeeperInHall = async (
  page: Page,
  calls: SubjectCall[] = [],
  stored: Parameters<typeof signedIn>[3] = null,
) => {
  await signedIn(page, [], calls, stored, WORDS);
  await page.addInitScript(
    ([key, token, id]) => {
      if (sessionStorage.getItem('kept-seeded')) return;
      if (!localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({ userId: id, name: 'Keeper', access_token: token, refresh_token: 'r' }),
        );
      sessionStorage.setItem('kept-seeded', '1');
    },
    [KEPT, fakeSession(KEEPER_ID).access_token, KEEPER_ID] as const,
  );
};

export const who = (page: Page) =>
  page
    .evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.user?.id ?? null, CURRENT)
    .catch(() => undefined);

export const startMorse = async (page: Page) => {
  await page.goto('/signal-tower?open=koch&run=short');
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.getByText('This is K.')).toBeVisible();
};

/**
 * Meets K and M and copies a short run, from the first letter's card. `answered` runs after each
 * answer while meeting a letter: where a spec plays the pause there on the page’s clock.
 */
export const playMorse = async (page: Page, answered = async () => {}) => {
  for (const letter of ['K', 'M']) {
    await expect(page.getByText(`This is ${letter}.`)).toBeVisible();
    await page.getByRole('button', { name: 'I’ve got it' }).click();
    for (let i = 1; i <= 10; i++) {
      await expect(page.getByText(`Which one was it? ${i} / 10`)).toBeVisible();
      await page.getByRole('button', { name: 'K', exact: true }).click();
      await answered();
    }
  }
  for (const c of 'KMKMKK')
    await page.locator('.lesson__key', { hasText: new RegExp(`^${c}$`) }).click();
  await expect(page.locator('.lesson__pct')).toBeVisible({ timeout: 20_000 });
};

export const startArabic = async (page: Page) => {
  await page.goto('/caravanserai');
  await page.getByRole('button', { name: /The scribe’s table/ }).click();
  await page.getByRole('button', { name: 'Start from the beginning' }).click();
  await expect(page.getByText('Meet a letter · 1 of 8')).toBeVisible();
};

export const playArabic = async (page: Page) => {
  // A card at a time: a second press at once turns none (#1412).
  for (let i = 0; i < 7; i++) {
    await pastDoubleTap(page);
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await pastDoubleTap(page);
  await page.getByRole('button', { name: 'Start practice' }).click();
  for (let i = 0; i < 30; i++) {
    if (await page.getByText('Session done').isVisible()) break;
    await page.getByRole('group', { name: 'Choices' }).getByRole('button').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
  }
  await expect(page.getByText('Session done')).toBeVisible();
};
