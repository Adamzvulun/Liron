// The FAQ's "Open all" / "Close all" button. Without this script the questions still open one by one.
const button = document.getElementById('faq-toggle');
const items = [...document.querySelectorAll('.window details')];

const sync = () => {
  if (button) button.textContent = items.every((d) => d.open) ? 'Close all' : 'Open all';
};

if (button) {
  button.hidden = false;
  button.addEventListener('click', () => {
    const open = !items.every((d) => d.open);
    for (const d of items) d.open = open;
    sync();
  });
  for (const d of items) d.addEventListener('toggle', sync);
}
