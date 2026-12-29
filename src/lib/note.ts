let current: HTMLElement | undefined;

/** Shows a short message above the search bar for a few seconds, with a button if given one. */
export function showNote(message: string, button?: { label: string; onClick: () => void }) {
  current?.remove();
  const note = document.createElement('div');
  note.className = 'note';
  note.setAttribute('role', 'status');
  note.append(message);
  if (button) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'chip';
    el.textContent = button.label;
    el.addEventListener('click', () => {
      button.onClick();
      note.remove();
    });
    note.append(el);
  }
  document.body.append(note);
  current = note;
  setTimeout(() => note.remove(), button ? 10_000 : 3_000);
}
