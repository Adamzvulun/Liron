// Which story a hall last showed this player on this device (#1009), so a new one opens by itself
// only once. Keyed on the subject's ids, never the words, so an edited line is not news.
const key = (userId: string, subject: string) => `waymark:story-seen:${userId}:${subject}`;

/**
 * Saves the story as seen and says whether it was new. False too when storage refuses to read or
 * write: a story that can't be remembered would open on every visit.
 */
export function newStory(userId: string, subject: string, story: string): boolean {
  try {
    const at = key(userId, subject);
    if (localStorage.getItem(at) === story) return false;
    localStorage.setItem(at, story);
    return true;
  } catch (error) {
    console.warn('The story couldn’t be remembered', error);
    return false;
  }
}
