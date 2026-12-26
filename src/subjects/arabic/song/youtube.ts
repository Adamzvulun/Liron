// YouTube's IFrame Player API, typed for the little we use (https://developers.google.com/youtube/iframe_api_reference).
// The script is loaded once; the video plays only in YouTube's own player, on its no-cookie host.
import { lessonsPaused, onPause } from '../../../core/pause.ts';

import { chosenLoudness } from '../../../core/sound/sound.ts';

export interface YtPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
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
      events: {
        onReady: () => void;
        onStateChange: () => void;
        onError: (e: { data: number }) => void;
      };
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

const PLAYING = 1;
const BUFFERING = 3;

/**
 * One player under lessons' pause (#1555): a video that is sounding stops, and only one the pause
 * stopped goes on. Make it with the player, hand it the player once ready, and call `off` with
 * `destroy`.
 */
export function holdVideo() {
  let player: YtPlayer | null = null;
  let goesOn = false;
  let pending: (() => void) | null = null;
  let end: ReturnType<typeof setInterval> | undefined;
  const hold = () => {
    const state = player?.getPlayerState();
    if (state !== PLAYING && state !== BUFFERING) return;
    goesOn = true;
    player?.pauseVideo();
  };
  const unfollow = onPause((paused) => {
    if (paused) return hold();
    const clip = pending;
    pending = null;
    if (clip) clip();
    else if (goesOn) player?.playVideo();
    goesOn = false;
  });
  /** Plays from `from` and pauses at `to`, in seconds; asked for under a pause, it waits. */
  const clip = (from: number, to: number) => {
    const p = player;
    if (!p) return;
    // `seekTo` alone starts a video that was only cued, so it waits too.
    if (lessonsPaused()) {
      pending = () => clip(from, to);
      return;
    }
    clearInterval(end);
    p.seekTo(from, true);
    p.playVideo();
    end = setInterval(() => {
      if (p.getCurrentTime() < to) return;
      // Over: not one to go on with, even if the pause had just stopped it.
      goesOn = false;
      p.pauseVideo();
      clearInterval(end);
    }, 200);
  };
  return {
    clip,
    ready(p: YtPlayer) {
      player = p;
    },
    /** `onStateChange`: one asked to play just before the pause starts only now. */
    changed() {
      if (lessonsPaused()) hold();
    },
    off() {
      unfollow();
      clearInterval(end);
      player = null;
      pending = null;
    },
  };
}
