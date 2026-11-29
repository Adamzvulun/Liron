// The landing page's moving parts: the viewer's tabs, and Nour walking the trail with you.
// Without this script the page still reads top to bottom: the square stays on show and Nour stays out.

// The viewer: four places on top of each other; a tab fades its place in over the last one.
const tabs = [...document.querySelectorAll('.tab')];
const tablist = document.querySelector('.tabs');

function choose(tab) {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    const pane = document.getElementById(t.getAttribute('aria-controls') ?? '');
    pane?.classList.toggle('is-on', on);
  }
}

if (tablist && tabs.length) {
  tablist.hidden = false;
  choose(tabs[0]);
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => choose(tab));
    // Arrow keys move along the tabs, as in the ARIA tabs pattern.
    tab.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const next = tabs[(i + step + tabs.length) % tabs.length];
      choose(next);
      next.focus();
    });
  });
}

// Nour: walks down the trail as you scroll and says one line beside each signboard.
const LINES = {
  why: [
    'I’m Nour. I light the lamps along this trail. Walk with me.',
    'Adam built this city one hall at a time.',
  ],
  diff: [
    'Try the medallions. Each one does a little something.',
    'No energy bar here. Walk as long as you like.',
  ],
  join: [
    'Pin your name on the board, and I’ll carry your invite.',
    'Tell us what to build on the empty lot!',
  ],
  questions: [
    'Ask away. I keep the lamp lit all night.',
    'That’s the end of the trail. Thanks for walking it.',
  ],
};

const trail = document.querySelector('.trail');
const guide = document.querySelector('.guide');
const legs = trail ? [...trail.querySelectorAll('.leg')] : [];
let here = null;
let said = 0;
let walkTimer;
let stops = []; // each stop's top, measured from the trail's top (set by measure()).
const lit = document.createElement('div');
lit.className = 'trail__lit';
lit.setAttribute('aria-hidden', 'true');

/** Where each stop starts on the trail; only changes when the layout does. */
function measure() {
  stops = legs.map((l) => l.offsetTop);
}

/** Puts a line in a stop's bubble: "Nour" in bold, then the words. */
function write(leg, text) {
  const say = leg.querySelector('.say');
  if (!say) return;
  const name = document.createElement('b');
  name.textContent = 'Nour';
  say.replaceChildren(name, text);
}

/** Says a line at the stop Nour is at (or the first), and quiets the other stops. */
function say(text, leg = here ?? legs[0]) {
  if (!leg) return;
  write(leg, text);
  for (const l of legs) {
    const bubble = l.querySelector('.say');
    // Only the line at Nour's stop is shown, and only it is read out (aria-live in the HTML).
    bubble?.classList.toggle('is-on', l === leg);
    bubble?.setAttribute('aria-hidden', String(l !== leg));
  }
}

function walk() {
  if (!trail || !guide) return;
  // One measurement per frame; everything written below is a transform, so the page never
  // has to lay itself out again while you scroll.
  const box = trail.getBoundingClientRect();
  const h = guide.offsetHeight;
  // Nour keeps to just under the middle of the screen, but never leaves the trail.
  const y = Math.min(Math.max(innerHeight * 0.45 - box.top - h / 2, 0), box.height - h);
  guide.style.transform = `translateY(${y}px)`;
  lit.style.transform = `scaleY(${(y + h / 2) / box.height})`;

  const now = legs.filter((_, i) => box.top + stops[i] < innerHeight * 0.6).pop();
  if (now && now !== here) {
    here?.classList.remove('is-here');
    now.classList.add('is-here', 'is-seen');
    here = now;
    said = 0;
    say(LINES[now.dataset.stop][0]);
  }
  if (!guide.classList.contains('is-walking')) guide.classList.add('is-walking');
  clearTimeout(walkTimer);
  walkTimer = setTimeout(() => guide.classList.remove('is-walking'), 150);
}

if (trail && guide && legs.length) {
  guide.hidden = false;
  trail.prepend(lit);
  // Fill every bubble now, so each one has its size before it shows and nothing jumps.
  for (const leg of legs) {
    write(leg, LINES[leg.dataset.stop][0]);
    leg.querySelector('.say')?.setAttribute('aria-hidden', 'true');
  }
  // Measure once the bubbles are filled, and again whenever the trail's height changes
  // (a resize, the fonts arriving, the form's message), so each stop is found where it is.
  measure();
  new ResizeObserver(() => {
    measure();
    walk();
  }).observe(trail);
  let queued = false;
  addEventListener(
    'scroll',
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        walk();
      });
    },
    { passive: true },
  );
  addEventListener('resize', walk);
  walk();

  // Click Nour for the next line at this stop.
  guide.querySelector('button')?.addEventListener('click', () => {
    const lines = LINES[(here ?? legs[0]).dataset.stop];
    said = (said + 1) % lines.length;
    say(lines[said]);
  });

  const firstName = (value) => value.trim().split(/\s+/)[0] ?? '';
  const join = document.getElementById('join');
  document.getElementById('join-name')?.addEventListener('input', (e) => {
    const name = firstName(e.target.value);
    if (name && here === join) say(`Nice to meet you, ${name}!`, join);
  });
  // form.js tells us when the request went through.
  document.getElementById('join-form')?.addEventListener('joined', (e) => {
    const name = firstName(e.detail?.name ?? '');
    say(name ? `Pinned! See you in the city, ${name}.` : 'Pinned! See you in the city.', join);
  });
}
