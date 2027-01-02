import { PROBLEM_TEXT } from './api.ts';

/** The video won’t play outside YouTube: say so, with the way there. */
export const Cant = ({ video }: { video: string }) => (
  <>
    {PROBLEM_TEXT['cant-embed']}{' '}
    <a href={`https://www.youtube.com/watch?v=${video}`} target="_blank" rel="noreferrer">
      watch it on YouTube
    </a>
    .
  </>
);
