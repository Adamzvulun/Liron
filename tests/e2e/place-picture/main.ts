// A test page for place-picture.spec.ts, built by that spec alone: never part of the app's build.
import { createElement as el } from 'react';
import { createRoot } from 'react-dom/client';
import { PlacePicture } from '../../../src/core/places/PlacePicture.tsx';
import type { PlaceId } from '../../../src/core/places/pictures.ts';

const place = new URLSearchParams(location.search).get('place') as PlaceId;

createRoot(document.querySelector('#root') ?? document.body).render(
  el(
    'main',
    { style: { position: 'relative', isolation: 'isolate', height: '100vh' } },
    el(PlacePicture, { place }),
    el('h1', null, 'The courtyard'),
    el('p', null, el('a', { href: '#slate' }, 'The slate')),
  ),
);
