// "Join the private testing": sends #join-form to /api/testing and says how it went in #join-status.
// A plain script in public/, not a module in the bundle: it runs where it stands, under the form, so
// the form is there at the first paint. The form comes hidden, and the last line here shows it: if
// anything fails before that, the page says the form needs JavaScript instead.
{
  const MESSAGES = {
    sending: 'Sending your request…',
    ok: 'Thank you! You’re on the list.',
    full: 'We’ve had a lot of requests. Please try again later.',
    error: 'Something went wrong. Please try again in a moment.',
  };

  const form = document.getElementById('join-form');
  const status = document.getElementById('join-status');

  // The server's rules (api/testing.ts) that the browser's own checks let through.
  const RULES = {
    name: [(v) => v.trim() !== '', 'Type your name. Spaces alone don’t count.'],
    email: [
      (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
      'Finish the email address with its ending, such as name@example.com.',
    ],
  };
  const checks = Object.entries(RULES).flatMap(([name, [passes, says]]) => {
    const field = form?.elements.namedItem(name);
    if (!field) return [];
    // The field's own error, there before it has words so that screen readers hear them arrive.
    const error = document.createElement('span');
    error.id = `${field.id}-error`;
    error.className = 'field__error';
    error.setAttribute('aria-live', 'polite');
    field.after(error);
    const show = (wrong) => {
      error.textContent = wrong ? says : '';
      for (const [attribute, value] of [
        ['aria-invalid', 'true'],
        ['aria-describedby', error.id],
      ]) {
        if (wrong) field.setAttribute(attribute, value);
        else field.removeAttribute(attribute);
      }
    };
    field.addEventListener('input', () => {
      if (field.hasAttribute('aria-invalid') && passes(field.value)) show(false);
    });
    return [{ field, show, wrong: () => !passes(field.value) }];
  });

  // A double or triple click on the button can find the consent box moved under its later clicks. Only then
  // are those ignored: on the box itself, every click counts.
  let onButton = false; // whether the last run of clicks began on the button
  let tap; // the last click on the button, until something is typed: the next one is then no second tap
  form?.addEventListener('click', (event) => {
    if (onButton && event.detail > 1 && event.target.closest('.check')) event.preventDefault();
    if (event.detail < 2) onButton = Boolean(event.target.closest('button')); // a run keeps its start
    if (event.detail > 0 && !event.defaultPrevented && event.target.closest('button')) tap = event;
  });

  // A double tap on the button: a refusal moves the page to the wrong field, so the second tap lands on
  // something else and would take the focus off it. A phone may call both taps single, so it is known
  // by the clock, as in the app's dialogs (Panel.tsx), and by the place. A key's click has no detail.
  for (const type of ['input', 'keydown'])
    document.addEventListener(type, () => (tap = undefined), true);
  for (const type of ['mousedown', 'click']) {
    const second = (event) => {
      if (!tap || event.detail < 1 || event.timeStamp - tap.timeStamp >= 400) return;
      if (Math.hypot(event.clientX - tap.clientX, event.clientY - tap.clientY) < 40)
        event.preventDefault();
    };
    document.addEventListener(type, second, true); // on the document: it may land outside the form
  }

  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    // One request at a time. aria-disabled, not disabled: a disabled button drops the focus.
    if (button?.hasAttribute('aria-disabled') || !form.reportValidity()) return;
    const top = () => button?.getBoundingClientRect().top ?? 0;
    const before = top();
    for (const check of checks) check.show(check.wrong());
    const first = checks.find((check) => check.wrong());
    // Nour's line is above the form, so it changes before the button's place is put back.
    if (first) form.dispatchEvent(new CustomEvent('refused')); // tour.js
    // The words push the button down: it stays where it is on screen, under a second tap.
    scrollBy({ top: top() - before, behavior: 'instant' });
    if (first) {
      if (status) status.textContent = ''; // the last answer was to something else
      // The field whole, with its label and its words: that comes before the button staying put. By
      // hand, since a field that has the focus already is not scrolled to.
      first.field.focus({ preventScroll: true });
      first.field.closest('.field').scrollIntoView({ block: 'nearest', behavior: 'instant' });
      return;
    }
    const data = new FormData(form);
    button?.setAttribute('aria-disabled', 'true');
    // Read out by screen readers, and takes the last answer's place.
    if (status) status.textContent = MESSAGES.sending;
    let message = MESSAGES.error;
    try {
      const res = await fetch('/api/testing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.get('name'),
          email: data.get('email'),
          learn: data.get('learn') || undefined,
          consent: data.has('consent'),
          hp_url: data.get('hp_url') ?? '',
        }),
      });
      if (res.ok) {
        message = MESSAGES.ok;
        // tour.js listens, so Nour can say something.
        form.dispatchEvent(new CustomEvent('joined', { detail: { name: data.get('name') } }));
        form.reset();
      } else if (res.status === 429) message = MESSAGES.full;
    } catch {
      // The network failed: the generic message stands.
    }
    if (status) status.textContent = message;
    button?.removeAttribute('aria-disabled');
  });

  if (form) form.hidden = false; // last: everything above is in place
}
