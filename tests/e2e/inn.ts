import type { Page } from '@playwright/test';

/**
 * Presses a station's sign in the Caravanserai (#1008). The hall opens on the room with the next
 * step, so the station's own room is chosen first.
 */
export async function openStation(page: Page, room: 'Courtyard' | 'Common room', sign: RegExp) {
  await page.getByRole('tab', { name: new RegExp(`^${room}`) }).click();
  await page.getByRole('tabpanel').getByRole('button', { name: sign }).click();
}
