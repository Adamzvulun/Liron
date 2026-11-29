// "Join the private testing": sends #join-form to /api/testing and says how it went in #join-status.
const MESSAGES = {
  ok: 'Thank you! You’re on the list.',
  full: 'We’ve had a lot of requests today. Please try again tomorrow.',
  error: 'Something went wrong. Please try again in a moment.',
};

const form = document.getElementById('join-form');
const status = document.getElementById('join-status');

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = new FormData(form);
  const button = form.querySelector('button[type="submit"], button:not([type])');
  if (button) button.disabled = true;
  let message = MESSAGES.error;
  try {
    const res = await fetch('/api/testing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: data.get('name'),
        email: data.get('email'),
        learn: data.get('learn') || undefined,
        consent: form.elements.consent?.checked === true,
        website: data.get('website') ?? '',
      }),
    });
    if (res.ok) {
      message = MESSAGES.ok;
      form.reset();
    } else if (res.status === 429) message = MESSAGES.full;
  } catch {
    // The network failed: the generic message stands.
  }
  if (status) status.textContent = message;
  if (button) button.disabled = false;
});
