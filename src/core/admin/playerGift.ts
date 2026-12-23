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

/** A gift that failed without a refusal: it may have been paid before the answer was lost. */
export const GIFT_UNSURE =
  'No answer, so the gift may or may not have gone through. Give the same again before leaving this page: it won’t be paid twice.';
export const GIFT_WAIT_MS = 20_000;

export type GiftKey = { what: string; key: string } | null;
/** One key for one gift (the database pays a key once): the same values keep it until it works. */
export const giftKey = (last: GiftKey, args: object) => {
  const what = JSON.stringify(args);
  return last?.what === what ? last : { what, key: crypto.randomUUID() };
};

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
