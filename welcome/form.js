// "Join the private testing": sends #join-form to /api/testing and says how it went in #join-status.
const MESSAGES = {
  sending: 'Sending your request…',
  ok: 'Thank you! You’re on the list.',
  full: 'We’ve had a lot of requests. Please try again later.',
  error: 'Something went wrong. Please try again in a moment.',
};

const form = document.getElementById('join-form');
const status = document.getElementById('join-status');

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button');
  // One request at a time. aria-disabled, not disabled: a disabled button drops the focus.
  if (button?.hasAttribute('aria-disabled') || !form.reportValidity()) return;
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
