import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlaceScreen } from '../city/PlaceScreen.tsx';
import { lessonsPaused } from '../pause.ts';
import type { RoadAnswer } from '../road/road.ts';
import type { Client } from './api.ts';
import { fetchBoard } from './boardPart.ts';
import { editDraft, forgetDraft, readDraft, submitDraft } from './draft.ts';
import { fitKeyboard } from './fit.ts';
import { holdLesson } from './hold.ts';
import { lastPlace, onScreen, questWords, stoodAt, stoodIn } from './lastPlace.ts';
import { MessageForm } from './MessageForm.tsx';
import { setMessageOpen } from './open.ts';

beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '9.9.9');
  vi.stubGlobal('window', { innerWidth: 320, innerHeight: 640 });
  forgetDraft();
  setMessageOpen(false);
  stoodIn('the square');
});
afterEach(() => vi.unstubAllGlobals());

const client = {
  rpc: vi.fn(() => ({ abortSignal: () => Promise.resolve({ data: 'ok', error: null }) })),
} as unknown as Client;

describe('the form over a screen', () => {
  // The form looks at the screen under it: here, the square.
  beforeEach(() => vi.stubGlobal('document', { querySelector: () => null }));

  it('pressed before its file has come, is there to say so and to close', () => {
    setMessageOpen(true);
    const html = renderToStaticMarkup(<MessageForm client={client} />);
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Opening…');
  });

  it('is there only once opened, with the draft in it and the place it was opened at', async () => {
    await fetchBoard();
    const draw = () => renderToStaticMarkup(<MessageForm client={client} />);
    expect(draw()).toBe('');
    stoodIn('Signal Tower');
    editDraft({ words: 'Half a thought' });
    setMessageOpen(true);
    const html = draw();
    expect(html).toContain('Half a thought');
    expect(html).toContain('<strong>Signal Tower</strong>');
    expect(html).toContain('Nothing you typed or recorded in');
  });

  it('is quiet over a hall or a station, and clicks on the square as before (#1674)', () => {
    setMessageOpen(true);
    const over = (hall: boolean) => {
      // What the page under the form has: a hall’s screen marks itself quiet.
      vi.stubGlobal('document', {
        querySelector: (s: string) => (hall && s === '[data-sound="quiet"]' ? {} : null),
      });
      return renderToStaticMarkup(<MessageForm client={client} />);
    };
    expect(over(true)).toContain('data-sound="quiet"');
    expect(over(false)).not.toContain('data-sound');
  });

  it('is not there with no database', () => {
    setMessageOpen(true);
    expect(renderToStaticMarkup(<MessageForm client={null} />)).toBe('');
  });

  it('sends the place it showed, though the screen under it has moved on', async () => {
    editDraft({ words: 'A bell' });
    await submitDraft(client, 'Signal Tower');
    expect(client.rpc).toHaveBeenCalledWith(
      'send_message',
      expect.objectContaining({ p_place: 'Signal Tower' }),
    );
    expect(readDraft().news).toBe('sent');
  });

  it('every place screen has its icon, named', () => {
    const html = renderToStaticMarkup(<PlaceScreen place="market">x</PlaceScreen>);
    expect(html).toContain('message-icon');
    expect(html).toContain('aria-label="Report a problem or send an idea"');
  });
});

/** A page that keeps its listeners, and a key pressed on it. */
function fakePage() {
  const on = new Map<string, (e: Event) => void>();
  const page = {
    addEventListener: (type: string, hear: (e: Event) => void) => void on.set(type, hear),
    removeEventListener: (type: string) => void on.delete(type),
  } as unknown as EventTarget;
  /** True when the key went no further, to `window` and the lessons. */
  const kept = (type: 'keydown' | 'keyup', code: string, repeat = false) => {
    const stopPropagation = vi.fn();
    on.get(type)?.({ code, repeat, stopPropagation } as unknown as Event);
    return stopPropagation.mock.calls.length > 0;
  };
  return { page, kept, on };
}

describe('what the open form holds back', () => {
  it('pauses lessons until let go', () => {
    const { page, on } = fakePage();
    const release = holdLesson(page);
    expect(lessonsPaused()).toBe(true);
    release();
    release();
    expect(lessonsPaused()).toBe(false);
    expect(on.size).toBe(0);
  });

  it('keeps typed keys from the lesson, and lets a key held from before be let go', () => {
    const { page, kept } = fakePage();
    const release = holdLesson(page);
    expect(kept('keydown', 'KeyK')).toBe(true);
    expect(kept('keyup', 'KeyK')).toBe(true);
    // Space was down on the sending key when the form opened: its repeats stay, its release goes on.
    expect(kept('keydown', 'Space', true)).toBe(true);
    expect(kept('keyup', 'Space')).toBe(false);
    release();
  });
});

describe('the phone’s keyboard', () => {
  const el = () => {
    const set = new Map<string, string>();
    return {
      set,
      style: {
        setProperty: (k: string, v: string) => void set.set(k, v),
        removeProperty: (k: string) => (set.delete(k), ''),
      },
    };
  };

  it('keeps the form above it, and does nothing while zoomed', () => {
    const at = el();
    fitKeyboard(at, { height: 340, offsetTop: 100, scale: 1 }, 640);
    expect(Object.fromEntries(at.set)).toEqual({ '--above': '100px', '--below': '200px' });
    fitKeyboard(at, { height: 320, offsetTop: 100, scale: 2 }, 640);
    expect(at.set.size).toBe(0);
  });
});

describe('where a message says it is from', () => {
  const step = { id: 'a', chapter: 1, kind: 'lesson', door: 'koch', title: 'The First Two Sounds' };
  const start = {
    now: { kind: 'step', index: 0, step },
    position: { step },
  } as unknown as RoadAnswer;

  it('names the road’s step behind its own door, else the door', () => {
    expect(questWords(start, 'koch', 'Lessons')).toBe('chapter 1, The First Two Sounds');
    expect(questWords(start, 'recognition', 'Instant Recognition')).toBe(
      'chapter 1, Instant Recognition',
    );
  });

  it('says the square on it, and the last place visited again from Settings', () => {
    stoodIn('Your House');
    const leave = onScreen('the square');
    expect(lastPlace()).toBe('the square');
    leave();
    expect(lastPlace()).toBe('Your House');
  });

  it('adds it to the place while its screen is open, and no longer', () => {
    stoodIn('Signal Tower');
    const leave = stoodAt('chapter 1, The First Two Sounds');
    expect(lastPlace()).toBe('Signal Tower, chapter 1, The First Two Sounds');
    const next = stoodAt('chapter 1, Lamp U');
    leave(); // the screen before, leaving late
    expect(lastPlace()).toBe('Signal Tower, chapter 1, Lamp U');
    next();
    expect(lastPlace()).toBe('Signal Tower');
  });
});
