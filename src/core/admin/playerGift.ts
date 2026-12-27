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
/** Whether the answer says this try paid nothing; without one it may have been paid. */
export const notPaid = (message: string) =>
  SIGNED_OUT.test(message) || refusalText(message, '') !== '';
/** Names the gift: the next one may be typed by the time this one fails. */
export function giftRefusal(message: string, gift: string, earlier = false) {
  if (!notPaid(message))
    return `Couldn’t confirm the gift of ${gift}: it may or may not have gone through. Giving the same gold and gems with the same reason again won’t pay it twice, unless you reload the app first.`;
  const said = SIGNED_OUT.test(message)
    ? `You’re no longer signed in, so this try at giving ${gift} did nothing. Sign in again.`
    : `The gift of ${gift} was refused. ${refusalText(message)}`;
  return earlier
    ? `${said} That is about this try only: an earlier one may have gone through.`
    : said;
}
export const GIFT_WAIT_MS = 20_000;

/**
 * Every gift the keeper hasn’t seen paid (the database pays a key once). It outlives the player’s
 * page, but not a reload. The values include the player. `tries` counts those that may have paid;
 * `late` says one did, with no answer on the screen.
 */
export const unpaid = new Map<string, { key: string; tries: number; late: boolean }>();
export const giftFor = (args: object) => {
  const what = JSON.stringify(args);
  const gift = unpaid.get(what) ?? { key: crypto.randomUUID(), tries: 0, late: false };
  unpaid.set(what, gift);
  return gift;
};
/** Sent before with no word that it wasn’t paid. */
export const maybePaid = (args: object) => !!unpaid.get(JSON.stringify(args))?.tries;
export const giftPaid = (args: object) => unpaid.delete(JSON.stringify(args));

/** What is wrong with a form `giftArgs` turns down. */
export function giftProblem(gold: string, gems: string, note: string) {
  const fits = (s: string, max: number) => {
    const n = Number(s || 0);
    return Number.isInteger(n) && n >= 0 && n <= max;
  };
  if (!fits(gold, MAX_GOLD)) return `Gold must be a whole number from 0 to ${MAX_GOLD}.`;
  if (!fits(gems, MAX_GEMS)) return `Gems must be a whole number from 0 to ${MAX_GEMS}.`;
  if (!Number(gold || 0) && !Number(gems || 0)) return 'Give at least 1 gold or 1 gem.';
  if (!note.trim()) return 'Write why: it is kept in the log.';
  return `Keep the reason to ${MAX_NOTE} characters.`;
}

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
