/** Keeps what you just typed in view: through our keys the box isn't focused, so it would show the
 * start of your line. A caret put in the middle is left alone. */
export function showNewest(input: HTMLInputElement | null) {
  if (input && input.selectionStart === input.value.length) input.scrollLeft = -input.scrollWidth;
}
