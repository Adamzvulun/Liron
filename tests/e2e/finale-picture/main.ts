// A test page for finale-picture.spec.ts, built by that spec alone: never part of the app's build.
import { createElement as el, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/core/theme.css';
import { FinalePicture } from '../../../src/core/places/FinalePicture.tsx';
import type { PlaceId } from '../../../src/core/places/pictures.ts';

const query = new URLSearchParams(location.search);

function Card() {
  const [thanks, setThanks] = useState(false);
  return el(
    'div',
    { className: 'finale__card', style: { margin: '0 auto', padding: 16 } },
    el(FinalePicture, {
      place: query.get('place') as PlaceId,
      light: query.get('light') ?? undefined,
      alt: 'The picture',
    }),
    el('button', { onClick: () => setThanks(true) }, 'Go on'),
    thanks && el('p', null, 'On we go'),
  );
}

createRoot(document.querySelector('#root') ?? document.body).render(el(Card));
