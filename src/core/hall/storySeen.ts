// Which stories a hall has shown this player on this device (#1009): a chapter's intro and outro
// open by themselves, once each; the parts in between wait behind the chapter’s name. Keyed on
// the subject’s ids, never the words, so an edited line is not news.
const key = (userId: string, subject: string) => `waymark:story-seen:${userId}:${subject}`;

const OPENS = /:(intro|outro)$/;
export const chapterOf = (story: string) => story.split(':')[0];
const seenAt = (at: string) => localStorage.getItem(at)?.split(' ').filter(Boolean) ?? [];

/**
 * The story to open now, if any: an end not seen yet, else this chapter's start until it or the
 * end has been seen, so a start is late rather than lost when the hall missed its first part.
 * With nothing stored and mid-chapter, that start counts as seen: they were there before stories
 * opened by themselves. Not for a `newcomer` to the hall (Nour's card is up), who may have come
 * to a station straight from the square. Nothing when storage refuses.
 */
export function dueStory(
  userId: string,
  subject: string,
  story: string,
  newcomer = false,
): string | undefined {
  // A chapter entered past its start: nothing of it opens by itself until its end.
  if (story.endsWith(':past')) return undefined;
  try {
    const at = key(userId, subject);
    const seen = seenAt(at);
    if (story.endsWith(':outro')) return seen.includes(story) ? undefined : story;
    const intro = `${chapterOf(story)}:intro`;
    if (!newcomer && localStorage.getItem(at) === null && story !== intro) {
      localStorage.setItem(at, intro);
      return undefined;
    }
    if (!seen.includes(intro) && !seen.includes(`${chapterOf(story)}:outro`)) return intro;
  } catch (error) {
    console.warn('The story couldn’t be remembered', error);
  }
  return undefined;
}

/** Something was in front of it: this player has been here, so it stays due in its chapter. */
export function holdStory(userId: string, subject: string): void {
  try {
    const at = key(userId, subject);
    localStorage.setItem(at, seenAt(at).join(' '));
  } catch (error) {
    console.warn('The story couldn’t be remembered', error);
  }
}

/**
 * Saves an intro or outro as seen and says whether it was new. A part in between is false and
 * leaves the store alone. False too when storage refuses to read or write: a story that can't be
 * remembered would open on every visit.
 */
export function newStory(userId: string, subject: string, story: string): boolean {
  if (!OPENS.test(story)) return false;
  try {
    const at = key(userId, subject);
    // All of them: the Arabic hall goes back and forth between the gate and a regular's table.
    const seen = seenAt(at);
    if (seen.includes(story)) return false;
    localStorage.setItem(at, [...seen, story].join(' '));
    return true;
  } catch (error) {
    console.warn('The story couldn’t be remembered', error);
    return false;
  }
}
