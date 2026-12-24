import { useLayoutEffect, useRef } from 'react';

const FIT_FONT = '700 100px "Noto Naskh Arabic"';

/**
 * Arabic that shrinks where its widest word wouldn't fit (#1208): large text on a small phone.
 * CSS can't know how wide a word is, so it is measured here, in em; arabic.css does the sizing.
 * The widths go on the parent, which arabic.css makes the size container.
 */
export function FitWord({ children }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pen = document.createElement('canvas').getContext('2d');
    if (!pen) return;
    // Measured as `.arabic__fit` draws it: unhinted.
    pen.textRendering = 'geometricPrecision';
    const measure = () => {
      pen.font = FIT_FONT;
      const em = (text: string) => pen.measureText(text).width / 100;
      const place = ref.current?.parentElement;
      place?.style.setProperty('--em', String(Math.max(...children.split(/\s+/).map(em))));
      place?.style.setProperty('--line', String(em(children)));
    };
    measure();
    // Again once the font is here: before that, the fallback font was measured.
    document.fonts
      .load(FIT_FONT, children)
      .then(measure)
      .catch((error: unknown) => console.warn('The Arabic font did not load', error));
  }, [children]);
  return (
    <span ref={ref} className="arabic__fit">
      {children}
    </span>
  );
}

/** English story text with each Arabic run isolated (bdi), so punctuation stays on its side. */
export function ArabicText({ text }: { text: string }) {
  return (
    <>
      {text.split(/([؀-ۿ]+(?:\s+[؀-ۿ]+)*)/).map((part, i) =>
        i % 2 ? (
          <bdi key={i} lang="ar" dir="rtl" className="arabic-run">
            {part}
          </bdi>
        ) : (
          part
        ),
      )}
    </>
  );
}
