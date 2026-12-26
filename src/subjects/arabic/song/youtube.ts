// YouTube's IFrame Player API, typed for the little we use (https://developers.google.com/youtube/iframe_api_reference).
// The script is loaded once; the video plays only in YouTube's own player, on its no-cookie host.

import { chosenLoudness } from '../../../core/sound/sound.ts';

export interface YtPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  setVolume(percent: number): void;
  destroy(): void;
}

/**
 * The player at the voices' volume. YouTube keeps a volume of its own, so a player who never
 * moved the slider gets no call.
 */
export function setVoices(player: YtPlayer) {
  const level = chosenLoudness('voices');
  if (level !== null) player.setVolume(Math.round(level * 100));
}

interface YtApi {
  Player: new (
    el: HTMLElement,
    options: {
      videoId: string;
      host: string;
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: { onReady: () => void; onError: (e: { data: number }) => void };
    },
  ) => YtPlayer;
}

declare global {
  interface Window {
    YT?: YtApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YtApi> | null = null;

/** The API, once its script has loaded (the script is added to the page only the first time). */
export function loadYouTube(): Promise<YtApi> {
  loading ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => window.YT && resolve(window.YT);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      loading = null; // a later try may load it
      reject(new Error('The YouTube player did not load'));
    };
    document.head.append(script);
  });
  return loading;
}

export const YT_HOST = 'https://www.youtube-nocookie.com';
