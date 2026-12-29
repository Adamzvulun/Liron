// Which accounts still owe a password after an emailed link (#1797), so a reload doesn't lose the
// ask. It picks a screen and grants nothing: storage that is blocked, full or rubbish never asks.
// An account id and one of two words, never anything of the link.

const KEY = 'waymark-wants-password:';
const SWITCHED = 'waymark-switched-under';

function read(id: string): string {
  try {
    return localStorage.getItem(KEY + id) ?? '';
  } catch {
    return ''; // storage blocked
  }
}

function write(id: string, value: 'wanted' | 'done' | null): void {
  if (!id) return;
  try {
    localStorage.removeItem(KEY + id); // first: a full storage still takes this
    if (value) localStorage.setItem(KEY + id, value);
  } catch (e) {
    console.error('Waymark: noting whether a password is wanted failed', e);
  }
}

export const passwordWanted = (id: string) => read(id) === 'wanted';
export const wantPassword = (id: string) => write(id, 'wanted');
export const passwordWasSet = (id: string) => read(id) === 'done';
/**
 * Ends the ask. `asked`: the screen asked, whether or not that could be stored. Nothing is kept for
 * an account that was never asked.
 */
export function passwordSet(id: string, asked = false): void {
  if (asked || passwordWanted(id)) write(id, 'done');
}
/** On signing out: a password that was set stays noted, for the link still in history. */
export function forgetPasswordWish(id: string): void {
  if (passwordWanted(id)) write(id, null);
}
/** For a new link: what an older one set says nothing about it. */
export function forgetPasswordSet(id: string): void {
  if (passwordWasSet(id)) write(id, null);
}

/** This tab is about to reload because another account came in under it. */
export function noteSwitchedUnder(): void {
  try {
    sessionStorage.setItem(SWITCHED, '1');
  } catch {
    // storage blocked: the reloaded tab may then ask too
  }
}

/**
 * Whether this load is that reload, so it doesn't ask for the password another tab is choosing.
 * Once: the next reload of this tab asks.
 */
export const switchedUnder = (() => {
  try {
    const noted = sessionStorage.getItem(SWITCHED) !== null;
    sessionStorage.removeItem(SWITCHED);
    return noted;
  } catch {
    return false;
  }
})();
