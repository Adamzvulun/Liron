// Which stories a hall has shown this player on this device (#1009): a chapter's intro and outro
// open by themselves, once each; the parts in between wait behind the chapter’s name. Keyed on
// the subject’s ids, never the words, so an edited line is not news.
const key = (userId: string, subject: string) => `waymark:story-seen:${userId}:${subject}`;

const OPENS = /:(intro|outro)$/;
const chapterOf = (story: string) => story.split(':')[0];
const seenAt = (at: string) => localStorage.getItem(at)?.split(' ') ?? [];

/**
 * The story to open now, if any: this part when it is an intro or outro not seen yet, else the one
 * held back earlier in this chapter. Nothing when storage refuses to read.
 */
export function dueStory(userId: string, subject: string, story: string): string | undefined {
  try {
    const at = key(userId, subject);
    const due = OPENS.test(story) ? story : localStorage.getItem(`${at}:waits`);
    if (due && chapterOf(due) === chapterOf(story) && !seenAt(at).includes(due)) return due;
  } catch (error) {
    console.warn('The story couldn’t be remembered', error);
  }
  return undefined;
}

/** Something was in front of it: it stays due for as long as the player is in that chapter. */
export function holdStory(userId: string, subject: string, story: string): void {
  try {
    localStorage.setItem(`${key(userId, subject)}:waits`, story);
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
