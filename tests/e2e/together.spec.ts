import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { friendCard, signedIn, TODAY, type Extras } from './fake-supabase.ts';

// Fellowship quests and gifts (task 3.5, #330; ADR 0045).

const BASMA = '00000000-0000-0000-0000-0000000000b2';

const quest = (more: Record<string, unknown> = {}) => ({
  id: 'inn-talk',
  metric: 'event',
  subject: 'arabic',
  target: 10,
  gold: 40,
  week: '2026-11-02',
  total: 7,
  mine: 3,
  collected: false,
  ...more,
});

const withFriend = (more: NonNullable<Extras['fellowship']> = {}): Extras => ({
  gold: 130,
  fellowship: { friends: [friendCard(BASMA, 'Basma')], ...more },
});

/** A friends list takes no press for its first moment, as a second tap would land there. */
const pastFirstMoment = (page: Page) => page.waitForTimeout(450);

test.describe('together this week, on the Notice Board', () => {
  test('when it’s done, a helper collects the gold once', async ({ page }) => {
    const extras = withFriend({ quest: quest({ total: 12, mine: 0 }) });
    await signedIn(page, [], [], null, [], extras);
    await page.goto('/notice-board');
    // Finished without your help: no gold to take.
    await expect(
      page.getByText('Your friends finished it. Lend a hand to share the 40 gold.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Collect/ })).toHaveCount(0);
    (extras.fellowship as NonNullable<Extras['fellowship']>).quest = quest({ total: 10 });
    await page.reload();
    await page.getByRole('button', { name: 'Collect 40 gold' }).click();
    await expect(page.getByText('Collected. A new quest is posted on Monday.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Collect/ })).toHaveCount(0);
    expect(
      extras.fellowship?.calls?.filter((c) => c.fn === 'collect_fellowship_quest'),
    ).toHaveLength(1);
  });
});

test.describe('gifts', () => {
  test('a ware can be given to a friend, in your gold', async ({ page }) => {
    const extras = withFriend();
    await signedIn(page, [], [], null, [], extras);
    await page.goto('/market');
    const tarboosh = page.getByRole('listitem').filter({ hasText: 'Red tarboosh' });
    await tarboosh.getByRole('button', { name: 'Give to a friend' }).click();
    await pastFirstMoment(page);
    // A friend who has it already is named, and no gold goes.
    const fellowship = extras.fellowship as NonNullable<Extras['fellowship']>;
    fellowship.refuse = { give_item: 'owned' };
    await tarboosh.getByRole('button', { name: 'Basma' }).click();
    await expect(tarboosh.getByText('Basma already has it.')).toBeVisible();
    await expect(page.getByText('130 gold', { exact: true })).toBeVisible();
    delete fellowship.refuse;
    await pastFirstMoment(page); // the answer moved things: an instant press is ignored
    const pick = tarboosh.getByRole('group', { name: 'Give Red tarboosh to a friend' });
    await expect(pick).toContainText('For 60 gold, to:');
    await pick.getByRole('button', { name: 'Basma' }).click();
    await expect(tarboosh.getByText('Red tarboosh is on its way to Basma.')).toBeVisible();
    await expect(page.getByText('70 gold', { exact: true })).toBeVisible();
    expect(extras.fellowship?.calls?.find((c) => c.fn === 'give_item')?.args).toEqual({
      p_friend: BASMA,
      p_item: 'tarboosh',
    });
    // The shield is for yourself.
    const shield = page.getByRole('listitem').filter({ hasText: /shield/i });
    await expect(shield.getByRole('button', { name: 'Give to a friend' })).toHaveCount(0);
  });

  test('gifts for you are listed in Your House', async ({ page }) => {
    const gifts = [{ id: 1, from: BASMA, name: 'Basma', item: 'tarboosh', day: TODAY.day }];
    await signedIn(page, [], [], null, [], withFriend({ gifts }));
    await page.goto('/house#fellowship');
    const panel = page.getByRole('region', { name: 'Fellowship' });
    await expect(panel.getByRole('heading', { name: 'Gifts for you' })).toBeVisible();
    await expect(panel).toContainText(
      'Basma sent you the Red tarboosh · Today. It’s in your wardrobe.',
    );
  });
});
