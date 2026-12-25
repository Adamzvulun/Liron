/** One row of admin_players(). */
export type Player = {
  id: string;
  name: string;
  email: string;
  created_at: string;
  last_day: string | null;
  level: number;
  gold: number;
  gems: number;
  banned: boolean;
};

/** Players whose name or email holds `query` (case-insensitive, trimmed); empty query keeps all. */
export function searchPlayers(players: readonly Player[], query: string): Player[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...players];
  return players.filter((p) => `${p.name}\n${p.email}`.toLowerCase().includes(q));
}

/** Up to two capitals for a card's badge; `?` when there is no name. */
export function initials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  const first = w[0] ?? '?';
  return (
    w.length > 1 ? first.charAt(0) + (w[w.length - 1] ?? '').charAt(0) : first.slice(0, 2)
  ).toUpperCase();
}

export const NAMES: Record<string, string> = { morse: 'Morse road', arabic: 'Arabic road' };

/** 'Mar 1, 2027' from a day or an ISO timestamp, read in UTC. */
export const dayText = (iso: string): string =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
