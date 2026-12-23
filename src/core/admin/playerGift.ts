export const MAX_GOLD = 1000;
export const MAX_GEMS = 50;
export const MAX_NOTE = 120;

const REFUSALS: [RegExp, string][] = [
  [/player not found/, 'That player has no wallet, so nothing was given.'],
  [/no progress for/, 'That player hasn’t started this road, so there’s nothing to reset.'],
  [/target an admin/, 'You can’t do this to an admin, yourself included.'],
  [/gold must be/, 'Gold must be 0 to 1,000 and gems 0 to 50, not both 0.'],
  [/note must be/, 'The note must be 1 to 120 characters.'],
  [/admins only/, 'Only an admin signed in with two-factor can do this.'],
];

/** Clear text for the database's own refusals; anything else gets `other`. */
export function refusalText(message: string, other = 'Couldn’t do that. Try again later.') {
  return REFUSALS.find(([re]) => re.test(message))?.[1] ?? other;
}

/** The database turned the call away at the door, so this try ran nothing. */
const SIGNED_OUT = /JWT expired|permission denied for function admin_gift/;
/** Names the gift: the next one may be typed by the time this one fails. */
export function giftRefusal(message: string, gift: string) {
  if (SIGNED_OUT.test(message))
    return `You’re no longer signed in, so this try at giving ${gift} did nothing. Sign in again.`;
  const refusal = refusalText(message, '');
  // Without a refusal it may have been paid before the answer was lost.
  return refusal
    ? `The gift of ${gift} was refused. ${refusal}`
    : `Couldn’t confirm the gift of ${gift}: it may or may not have gone through. Giving the same again won’t pay it twice, unless you reload the app first.`;
}
export const GIFT_WAIT_MS = 20_000;

/**
 * The key of every gift not yet known to be paid (the database pays a key once). It outlives the
 * player's page, but not a reload. The values include the player.
 */
export const unpaid = new Map<string, string>();
export const giftKey = (args: object) => {
  const what = JSON.stringify(args);
  const key = unpaid.get(what) ?? crypto.randomUUID();
  unpaid.set(what, key);
  return key;
};
export const giftPaid = (args: object) => unpaid.delete(JSON.stringify(args));

/** The gift's rpc args when the form is valid, else null (the database checks again). */
export function giftArgs(player: string, gold: string, gems: string, note: string) {
  const g = Number(gold || 0);
  const m = Number(gems || 0);
  const n = note.trim();
  const ok =
    Number.isInteger(g) &&
    Number.isInteger(m) &&
    g >= 0 &&
    g <= MAX_GOLD &&
    m >= 0 &&
    m <= MAX_GEMS &&
    g + m > 0 &&
    n.length >= 1 &&
    n.length <= MAX_NOTE;
  return ok ? { p_player: player, p_gold: g, p_gems: m, p_note: n } : null;
}
