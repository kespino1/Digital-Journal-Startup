const journalPopovers = document.querySelectorAll('[data-journal-popover]');

for (const popover of journalPopovers) {
  const toggle = popover.querySelector('summary');
  const closeButton = popover.querySelector('[data-popover-close]');
  const closeAndFocusToggle = () => {
    popover.open = false;
    toggle.focus();
  };

  if (closeButton) {
    closeButton.hidden = false;
    closeButton.addEventListener('click', closeAndFocusToggle);
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && popover.open) {
      event.preventDefault();
      closeAndFocusToggle();
    }
  });

  document.addEventListener('click', (event) => {
    if (popover.open && !popover.contains(event.target)) popover.open = false;
  });
}
