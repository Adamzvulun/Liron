// Adds the night, stars and lantern glows over the CSS dusk, and tells CSS which place is in view.
const scene = document.querySelector('.scene');
if (scene) {
  for (const cls of [
    'night',
    'stars',
    'glow glow--1',
    'glow glow--2',
    'glow glow--3',
    'glow glow--4',
  ]) {
    const el = document.createElement('div');
    el.className = cls
      .split(' ')
      .map((c) => `scene__${c}`)
      .join(' ');
    scene.append(el);
  }
  const places = document.querySelectorAll('[data-scene]');
  // The place whose top has passed 60% of the way down the screen is the one "in view".
  const seen = new Map();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) seen.set(e.target, e.isIntersecting);
      let n = 0;
      for (const p of places) if (seen.get(p)) n = Math.max(n, Number(p.dataset.scene));
      document.body.dataset.scene = String(n);
    },
    { rootMargin: '-40% 0px -59% 0px' },
  );
  places.forEach((p) => io.observe(p));
}
