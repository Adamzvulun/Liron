// The contents' icons for the pages without a picture (#976). The HUD's own are in
// player/icons.tsx; these stay here so the first load doesn't carry them.
import type { ReactNode } from 'react';
import { CoinIcon, FlameIcon, HourglassIcon, LockIcon } from '../player/icons.tsx';

const drawn = (children: ReactNode) => (
  <svg
    aria-hidden="true"
    width="24"
    height="24"
    viewBox="0 0 20 20"
    stroke="#24160e"
    strokeWidth="2"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const PAGE_ICONS: Partial<Record<string, ReactNode>> = {
  xp: drawn(
    <path d="M10 2l2.4 5 5.4.7-4 3.8 1 5.5-4.8-2.7L5.2 17l1-5.5-4-3.8L7.6 7z" fill="#e8a93a" />,
  ),
  gold: <CoinIcon />,
  streak: <FlameIcon lit={false} />,
  goal: <HourglassIcon filled={0.5} />,
  ranks: drawn(
    <>
      <path d="M5.5 2h9L12 9H8z" fill="#c7563f" />
      <circle cx="10" cy="13.5" r="4.5" fill="#e8a93a" />
    </>,
  ),
  songs: drawn(
    <>
      <path d="M7 15V4l10-2v11" fill="none" />
      <circle cx="4.8" cy="15" r="2.4" fill="#c7563f" />
      <circle cx="14.8" cy="13" r="2.4" fill="#c7563f" />
    </>,
  ),
  leaving: <LockIcon className="guidebook__lock" />,
};
