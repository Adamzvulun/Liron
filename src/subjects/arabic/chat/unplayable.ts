/**
 * How a recording’s play() ended: true when what it holds can’t be played (#1671). The browser
 * refusing to start one, or a play cut short, says nothing about the sound.
 */
export const unplayable = (playing: Promise<void>): Promise<boolean> =>
  playing.then(
    () => false,
    (e: unknown) =>
      !['NotAllowedError', 'AbortError'].includes((e as { name?: string } | null)?.name ?? ''),
  );
