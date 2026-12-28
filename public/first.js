// A signed-out visitor at the bare address goes to /welcome/ before the app's bundle is fetched
// (#748, ADR 0060). Mirrors toLanding() and the signed-out wipe in src/core/App.tsx, which stay as
// the fallback. The CSP allows no inline script, so this is a file. Any failure: the app runs as before.
// The build serves a copy under /assets with a hashed name, kept by the browser (vite.config.ts).
// The gold drawing over the page while it opens (src/core/opening/): taken out once it has left,
// so it never returns, and its Try again reloads, which keeps an invite link's code.
// The names are opening.css's: "gone" as the ready page's way out, "fade" with no square picture.
// Under the drawing the app is hidden, so its focus() calls do nothing (a place’s title, the
// house’s). The last one refused is made again at the change that shows the app, before a hall’s
// station finds the focus lost and takes it (screenFocus.ts): Chromium tells observers in the
// order they were made, and this one is made at the first refusal, before the station’s.
const focus = HTMLElement.prototype.focus;
let refused;
let watch;
function give() {
  if (!refused || document.activeElement !== document.body) return;
  const kept = refused;
  focus.call(kept[0], kept[1]);
  // A dialog's focus trap calls focus() at once, inside that call (focusOrKeep, until the drawing
  // leaves): what it left in `refused` stands.
  if (refused === kept && document.activeElement === kept[0]) refused = null;
}
function focusOrKeep(options) {
  focus.call(this, options);
  refused = document.activeElement === this ? null : [this, options];
  const root = document.getElementById('root');
  if (refused && !watch && root) {
    watch = new MutationObserver(give);
    watch.observe(root, { subtree: true, childList: true, attributes: true });
  }
}
// Without :has() there is no drawing (opening.css), so none would leave and put focus() back.
if (CSS.supports('selector(:has(*))')) HTMLElement.prototype.focus = focusOrKeep;
addEventListener('animationstart', function (e) {
  if (e.animationName !== 'opening-gone' && e.animationName !== 'opening-fade') return;
  HTMLElement.prototype.focus = focus;
  // The focus left on Try again goes too: give() only fills an empty focus, and nothing that has
  // it may be hidden from a screen reader.
  if (e.target.contains(document.activeElement)) document.activeElement.blur();
  if (e.animationName === 'opening-gone') {
    e.target.setAttribute('data-leaving', '');
    e.target.setAttribute('aria-hidden', 'true');
  } else e.target.setAttribute('data-fading', '');
  if (watch) watch.disconnect();
  give();
  refused = null;
});
// Its styles go with it: nothing needs them after it, and left in, their `#root:has()` rules have
// the browser check #root again at every change under it.
addEventListener('animationend', function (e) {
  if (e.animationName !== 'opening-gone' && e.animationName !== 'opening-fade') return;
  e.target.remove();
  document.querySelectorAll('link[href*="/opening"]').forEach(function (link) {
    link.remove();
  });
});
addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('.opening button')) location.reload();
});
// The build puts the app’s stylesheet after the drawing, which then paints without it (WebKit
// waits for it all the same, #1780). Its place is in
// the head, before the styles of code loaded later, which must win over it: a copy goes
// there (cached, so no second download), before the title, where the drawing's own is or was, and
// the first one leaves once the copy is in.
addEventListener('DOMContentLoaded', function () {
  document.querySelectorAll('body > link[rel="stylesheet"]').forEach(function (late) {
    const copy = late.cloneNode();
    copy.onload = function () {
      late.remove();
    };
    document.head.querySelector('title').before(copy);
  });
});
// Opened before: the drawing leaves at once; earlier today, it is also there at once (opening.css).
const today = new Date().toDateString();
try {
  const last = localStorage.getItem('waymark:opened');
  if (last) document.documentElement.dataset.back = '';
  if (last === today) document.documentElement.dataset.again = '';
} catch (e) {
  /* storage blocked: the drawing is drawn each time */
}
try {
  const l = location;
  const signedIn = Object.keys(localStorage).some(function (k) {
    return /^sb-.*-auth-token$/.test(k);
  });
  // 'waymark:goodbye' is GOODBYE_KEY (goodbye.ts). Invite links live at /join, never at /.
  if (
    l.pathname === '/' &&
    !l.hash &&
    !signedIn &&
    sessionStorage.getItem('waymark:goodbye') === null
  ) {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      l.replace('/welcome/');
    };
    // Wipe the kept deck first (packCache.ts); leaving the page would cut it short.
    const del = indexedDB.deleteDatabase('waymark-content');
    del.onsuccess = del.onerror = del.onblocked = go;
    setTimeout(go, 300);
    // On to /welcome/: no drawing for the moment before it.
    document.documentElement.dataset.opening = 'none';
  } else if (signedIn && l.pathname === '/' && !l.hash) {
    // The square opens: the drawing lies where its picture will (opening.css).
    document.documentElement.dataset.opening = 'square';
    // The square's picture comes beside the app, not after it (#137). vite.config.ts names it.
    const square = JSON.parse(document.currentScript.dataset.square || 'null');
    if (square) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.fetchPriority = 'high'; // as PlacePicture asks for it
      // The file PlacePicture.tsx takes, or it would come twice: the first query that matches.
      const match = square.sources.find(function (s) {
        return matchMedia(s[0]).matches;
      });
      if (match) link.href = match[1];
      else {
        link.imageSizes = square.sizes;
        link.imageSrcset = square.srcSet;
      }
      document.head.append(link);
    }
  } else if (!signedIn) {
    // The sign-in screens come beside the app, not after it (#991). vite.config.ts names them.
    for (const file of (document.currentScript.dataset.signIn || '').split(' ').filter(Boolean)) {
      const link = document.createElement('link');
      link.rel = file.endsWith('.css') ? 'preload' : 'modulepreload';
      if (link.rel === 'preload') link.as = 'style';
      link.crossOrigin = '';
      link.dataset.signIn = ''; // App.tsx looks for this
      link.href = file;
      document.head.append(link);
    }
  }
} catch (e) {
  /* storage or IndexedDB blocked: the app decides */
}
// “Opened” only where a drawing shows: not on the way to /welcome/, nor without :has().
if (document.documentElement.dataset.opening !== 'none' && CSS.supports('selector(:has(*))'))
  try {
    localStorage.setItem('waymark:opened', today);
  } catch (e) {
    /* storage blocked, as above */
  }
