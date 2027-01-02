import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { SubjectApi } from '../../../core/subject.ts';
import { Button } from '../../../core/ui/Button.tsx';
import { useRound } from '../../../core/ui/leaveRound.ts';
import { SayLine } from './SayLine.tsx';
import { cleanTyped, fromHebrew, MAX_TYPED } from './innChat.ts';
import { useShowNewest } from './useShowNewest.ts';

// Where a line of yours is typed at the inn (E17): in Arabic on the on-screen keyboard, in Hebrew
// letters turned into Arabic, or said into the microphone. Shared by "Sit and talk" and the
// finale's "Your Story" (task 4.2).

/** The on-screen keyboard: the letters in alphabetical order, then the other forms. */
const LETTERS = [
  ...'ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي'.split(' '),
  ...'ة ى ء أ إ آ ؤ ئ'.split(' '),
];

export function LineInput({
  api,
  hebrew,
  onHebrew,
  disabled,
  onSay,
}: {
  api: SubjectApi;
  /** Typing in Hebrew letters (the player's choice, kept in their progress). */
  hebrew: boolean;
  onHebrew: (on: boolean) => void;
  /** While the other side is answering. */
  disabled: boolean;
  /** The line, cleaned and in Arabic. */
  onSay: (line: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const box = useShowNewest(typed);
  const [sends, setSends] = useState(0);
  useRound(typed.trim() !== ''); // a line not sent yet goes when the station is left
  /** What Whisper heard you say: it goes into the text box in Arabic, to fix before sending. */
  const heard = useCallback((text: string) => setTyped(text.slice(0, MAX_TYPED)), []);
  /** What they'll read: what you typed, from Hebrew letters if that's how you type. */
  const line = cleanTyped(hebrew ? fromHebrew(typed) : typed);
  const mode = (on: boolean) => {
    onHebrew(on);
    setTyped('');
  };
  return (
    <>
      <div className="arabic__chat-mode" role="group" aria-label="Type in">
        <button type="button" aria-pressed={!hebrew} onClick={() => mode(false)}>
          Arabic
        </button>
        <button type="button" aria-pressed={hebrew} onClick={() => mode(true)}>
          Hebrew letters
        </button>
      </div>
      <form
        className="arabic__chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!line || disabled) return;
          setTyped('');
          setSends((n) => n + 1);
          onSay(line);
        }}
      >
        <input
          ref={box}
          lang={hebrew ? 'he' : 'ar'}
          dir="rtl"
          aria-label={hebrew ? 'Your line, in Hebrew letters' : 'Your line, in Arabic'}
          value={typed}
          maxLength={MAX_TYPED}
          autoComplete="off"
          onChange={(e) => setTyped(e.target.value)}
        />
        <Button type="submit" disabled={disabled || !line}>
          Say it
        </Button>
      </form>
      <SayLine api={api} disabled={disabled} sends={sends} onHeard={heard} />
      {hebrew ? (
        <>
          <p className="arabic__chat-reads">
            They read:{' '}
            <bdi lang="ar" dir="rtl">
              {line || '…'}
            </bdi>
          </p>
          <p className="arabic__chat-hint">
            A <bdi lang="he">ה</bdi> at the end is <bdi lang="ar">ة</bdi>; type{' '}
            <bdi lang="he">ה׳</bdi> for <bdi lang="ar">ه</bdi>, as in <bdi lang="he">כלה׳</bdi> (
            <bdi lang="ar">كله</bdi>).
          </p>
        </>
      ) : (
        <ArabicKeys box={box} />
      )}
    </>
  );
}

/** Our keys edit the box at its caret, as a phone's keyboard does, without focusing it (that would
 * bring the phone's keyboard up). A letter takes the place of the selection; with no letter, it's
 * ⌫: the selection, or the one character before the caret. */
function edit(input: HTMLInputElement | null, letter = '') {
  if (!input) return;
  const { value, maxLength } = input;
  let from = input.selectionStart ?? value.length;
  const to = input.selectionEnd ?? value.length;
  if (!letter && from === to) from -= [...value.slice(0, from)].at(-1)?.length ?? 0;
  if (value.length - (to - from) + letter.length <= maxLength) {
    const focused = document.activeElement === input;
    input.setRangeText(letter, from, to, 'end');
    // setRangeText says nothing: this runs the box's onChange and keeps React's record in step.
    input.dispatchEvent(new Event('input', { bubbles: true }));
    // Safari can focus a box whose text is set from code, bringing its keyboard up over ours.
    if (!focused) input.blur();
  }
  showCaret(input);
}

/** A box that lost focus to our key shows the start of the line again: bring the caret back to its
 * middle, or show the end. */
function showCaret(input: HTMLInputElement) {
  if (input.selectionEnd === input.value.length) {
    input.scrollLeft = -input.scrollWidth;
    return;
  }
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return;
  pen.font = getComputedStyle(input).font;
  const before = pen.measureText(input.value.slice(0, input.selectionEnd ?? 0)).width;
  // Right to left: scrolling on from the start is negative, and the browser stops at both ends.
  input.scrollLeft = input.clientWidth / 2 - before;
}

/** The on-screen Arabic keyboard, shared with *Spell it* at the slate. */
export function ArabicKeys({
  box,
  punctuation = true,
}: {
  /** The text box the keys type into. */
  box: RefObject<HTMLInputElement | null>;
  /** Space, the question mark and the comma, for a line; a single word has no use for them. */
  punctuation?: boolean;
}) {
  // Tabbing into a box selects all of it. Tabbing on hides that, and our next letter would replace
  // the line: put the caret at the end on the way out.
  useEffect(() => {
    const input = box.current;
    if (!input) return;
    const toEnd = (e: KeyboardEvent) => {
      const end = input.value.length;
      if (e.key !== 'Tab' || input.selectionStart !== 0 || input.selectionEnd !== end) return;
      input.setSelectionRange(end, end);
    };
    input.addEventListener('keydown', toEnd);
    return () => input.removeEventListener('keydown', toEnd);
  }, [box]);
  return (
    <div className="arabic__keys" role="group" aria-label="Arabic keyboard" dir="rtl" data-answers>
      {LETTERS.map((l) => (
        <button key={l} type="button" onClick={() => edit(box.current, l)}>
          {l}
        </button>
      ))}
      {punctuation &&
        ['؟', '،'].map((c) => (
          <button key={c} type="button" onClick={() => edit(box.current, c)}>
            {c}
          </button>
        ))}
      {punctuation && (
        <button
          type="button"
          className="arabic__key-wide"
          aria-label="Space"
          onClick={() => edit(box.current, ' ')}
        >
          ␣
        </button>
      )}
      <button type="button" aria-label="Delete" onClick={() => edit(box.current)}>
        ⌫
      </button>
    </div>
  );
}
