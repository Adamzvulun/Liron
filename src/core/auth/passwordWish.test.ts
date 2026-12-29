import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { savePassword, signOutHere, type AccountClient } from './accounts.ts';
import { passwordWanted, wantPassword } from './passwordWish.ts';

const WISH = 'waymark-wants-password:';

// What keeps and ends the ask for a password after an emailed link (#1797).

const SESSION = 'sb-x-auth-token';
let device: Map<string, string>;

beforeEach(() => {
  device = new Map([[SESSION, JSON.stringify({ access_token: 'a', user: { id: 'A' } })]]);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => device.get(k) ?? null,
    setItem: (k: string, v: string) => void device.set(k, v),
    removeItem: (k: string) => void device.delete(k),
    key: (n: number) => [...device.keys()][n] ?? null,
    get length() {
      return device.size;
    },
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  wantPassword('A');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const client = (updateUser: () => Promise<unknown>) =>
  ({
    auth: {
      updateUser,
      signOut: async () => ({ error: null }),
      admin: { signOut: async () => ({ error: null }) },
    },
  }) as unknown as AccountClient;
const answers = (error: unknown) => client(async () => ({ error }));

it('signing out forgets the ask', async () => {
  await signOutHere(answers(null), 'A');
  expect(passwordWanted('A')).toBe(false);
});

it('a saved password ends it', async () => {
  await savePassword(answers(null), 'a long new password');
  expect(passwordWanted('A')).toBe(false);
});

it('a refused save keeps it, and so does one that fails', async () => {
  await savePassword(answers({ code: 'weak_password' }), 'weak');
  await expect(
    savePassword(
      client(() => Promise.reject(new Error('offline'))),
      'x',
    ),
  ).rejects.toThrow('offline');
  expect(passwordWanted('A')).toBe(true);
});

it('an answer that comes after someone else is in ends it for the one who saved', async () => {
  wantPassword('B');
  const { deviceStorage } = await import('./accounts.ts');
  const storage = deviceStorage();
  await savePassword(
    client(async () => {
      device.set(SESSION, JSON.stringify({ user: { id: 'B' } }));
      storage?.setItem(SESSION, JSON.stringify({ access_token: 'a', user: { id: 'A' } }));
      return { error: null };
    }),
    'a long new password',
  );
  expect([passwordWanted('A'), passwordWanted('B')]).toEqual([false, true]);
});

// Every password change of every account would stay on the device otherwise.
it('a password change keeps nothing for an account that was never asked', async () => {
  device.delete(`${WISH}A`);
  await savePassword(answers(null), 'a long new password');
  expect(device.has(`${WISH}A`)).toBe(false);
});

it.each([
  ['the ask was stored', true],
  ['the ask couldn’t be stored', false],
])('a password set on the screen is noted for the link in history when %s', async (_, stored) => {
  if (!stored) device.delete(`${WISH}A`);
  await savePassword(answers(null), 'a long new password', true);
  expect(device.get(`${WISH}A`)).toBe('done');
});
