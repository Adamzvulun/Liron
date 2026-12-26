/**
 * A step's number (#1554), as in M3.4: the story's first letter, the chapter, and the step's place
 * among that chapter's steps, ranks counted. A step added at a chapter's end changes no other.
 */
export const stepNumber = (subject: string, chapter: number, inChapter: number) =>
  `${subject.charAt(0).toUpperCase()}${chapter}.${inChapter}`;

/** A road's steps, each with its number. */
export function numberSteps<S extends { chapter: number }>(subject: string, steps: readonly S[]) {
  const at = new Map<number, number>();
  return steps.map((step) => {
    const n = (at.get(step.chapter) ?? 0) + 1;
    at.set(step.chapter, n);
    return { step, number: stepNumber(subject, step.chapter, n) };
  });
}
