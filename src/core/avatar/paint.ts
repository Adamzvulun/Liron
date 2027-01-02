/** The box a person is drawn in (figure.ts): 200×320, with their feet on y = 300. */
export const AVATAR_BOX = { width: 200, height: 320, feetY: 300 } as const;

/** What is held up past the box, to x = 269 and y = -47 from the front (#1955). */
export const isTall = (look: { gear: { hand?: string | undefined } }) =>
  look.gear.hand === 'parasol';
