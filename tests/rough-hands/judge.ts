// Whether a second press that nobody meant did harm (#1449). Kept pure, for judge.test.ts.
// When in doubt it is no alarm: a false one costs more than a miss.

/** A click that reached the page, on a button or a link. */
export interface Press {
  /** The same for as long as the element lives. */
  node: string;
  name: string;
  /** Its tag, and where a link leads: a button and a link may wear the same name. */
  what: string;
  /** The address it was pressed at. */
  url: string;
}

export function judge(first: Press, next: Press): 'same' | 'other' | 'unsure' {
  const moved = first.url !== next.url;
  if (first.node === next.node) {
    if (first.name === next.name) return 'same';
    // Pause and Resume are one button, and so may be two jobs that share one: not for a machine.
    return moved ? 'other' : 'unsure';
  }
  // Drawn again, the same button on the same screen.
  return first.name === next.name && first.what === next.what && !moved ? 'same' : 'other';
}

/**
 * The database functions that change nothing on a repeat: they only look, or they write only when
 * first asked (the reason beside each). Every other call, also one added later, is taken for a write.
 */
const UNCHANGED_BY_REPEAT = new Set([
  ...`admin_actions_list admin_error_stack admin_errors admin_listed admin_messages admin_overview
  admin_player_history admin_player_progress admin_players admin_progress admin_requests admin_usage can_invite
  fellowship fellowship_league fellowship_quest fellowship_requests home_of is_admin
  is_content_licensee market_today my_challenges my_gifts my_home my_home_held my_note_for
  my_messages my_records my_song_fixes`.split(/\s+/),
  'set_time_zone', // the same zone (the body is compared) is already saved
  'today_status', // a missed day takes its streak shield once
  'todays_contracts', // each contract, chest and milestone is paid once
  'my_friend_code', // the code is made once
  'my_notes', // old notes are already gone
  'fellowship_feed', // old lines and notes are already gone
  'my_achievements', // each achievement and its gems are given once
]);

export const isRead = (path: string) =>
  path.startsWith('/rest/v1/rpc/') && UNCHANGED_BY_REPEAT.has(path.slice('/rest/v1/rpc/'.length));

/** A request without what differs between two goes at the same thing: ids and times. */
export const shape = (method: string, path: string, body: string) =>
  `${method} ${path} ${body}`
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, 'ID')
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, 'TIME');

/**
 * What the rough go sent more often than one plain press did, and more than once. Reads that go by
 * POST are asked by the plain press too, so they cancel out.
 */
export function sentTwice(rough: string[], plain: string[]): string[] {
  const count = (list: string[], one: string) => list.filter((s) => s === one).length;
  return [...new Set(rough)].filter((s) => count(rough, s) > Math.max(1, count(plain, s)));
}

/** What a player is left with. */
export interface End {
  url: string;
  /** Every button, link, heading and window on show, with what is pressed or ticked. */
  shows: string[];
  sent: string[];
}

const some = (list: string[]) =>
  [...new Set(list)]
    .slice(0, 3)
    .map((s) => `“${s.slice(0, 40)}”`)
    .join(' ');

/** How where the rough go ends differs from one plain press, in words; '' when it doesn’t. */
export function differs(plain: End, rough: End): string {
  const less = (a: string[], b: string[]) => {
    const rest = [...b];
    return a.filter((x) => {
      const i = rest.indexOf(x);
      if (i < 0) return true;
      rest.splice(i, 1);
      return false;
    });
  };
  const sent = less(rough.sent, plain.sent);
  const unsent = less(plain.sent, rough.sent);
  const came = less(rough.shows, plain.shows);
  const went = less(plain.shows, rough.shows);
  return [
    plain.url !== rough.url && `at ${rough.url}, not ${plain.url}`,
    sent.length && `having sent ${sent.map((s) => s.slice(0, 80)).join(' and ')}`,
    unsent.length && `without sending ${unsent.map((s) => s.slice(0, 80)).join(' and ')}`,
    came.length && `seeing ${some(came)}`,
    went.length && `without ${some(went)}`,
  ]
    .filter(Boolean)
    .join(', ');
}
