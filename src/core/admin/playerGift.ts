export const MAX_GOLD = 1000;
export const MAX_GEMS = 50;
export const MAX_NOTE = 120;
export const NAMES: Record<string, string> = { morse: 'Morse road', arabic: 'Arabic road' };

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
