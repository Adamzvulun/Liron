// “Show the sounds in writing” (#1913): one switch for both subjects, kept on this device.
import { useState } from 'react';

const KEY = 'waymark:pairs-writing';

export function readWriting(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch (e) {
    console.warn('Couldn’t read the writing switch', e);
    return false;
  }
}

export function keepWriting(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch (e) {
    // Private browsing: the choice holds while the screen is open.
    console.warn('Couldn’t keep the writing switch', e);
  }
}

export function useWriting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readWriting);
  return [
    on,
    (next) => {
      setOn(next);
      keepWriting(next);
    },
  ];
}
