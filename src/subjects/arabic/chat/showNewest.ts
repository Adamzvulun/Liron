/** A line with a row of its own (large text on a small phone) scrolls to what you just typed: the
 * browser does that only while you type into the box itself, not through our keys. */
export function showNewest(input: HTMLInputElement | null) {
  if (!input?.form || input.selectionStart !== input.value.length) return;
  if (getComputedStyle(input.form).flexWrap === 'wrap') input.scrollLeft = -input.scrollWidth;
}
