// What is said of a send, in Settings and over a screen.
import type { News } from './draft.ts';

const WORDS = {
  blank: 'Write your message first.',
  sent: 'Sent. Adam will read it, and any answer appears here.',
  failed: 'Couldn’t send it. Try again.',
  limit: 'You’ve sent 5 in the last day. Try again tomorrow.',
  full: 'Waymark has had too many messages today. Try again tomorrow.',
};
export const said = (news: News) => (news === '' || news === 'sending' ? '' : WORDS[news]);
