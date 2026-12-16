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

const securityForm = document.querySelector('[data-journal-security]');

if (securityForm) {
  const visibility = securityForm.elements.privacy;
  const commentsSetting = securityForm.querySelector('[data-comments-setting]');
  const updateCommentsSetting = () => {
    const publicJournal = visibility.value === 'public';
    commentsSetting.hidden = !publicJournal;
    securityForm.elements.commentsPrivacy.disabled = visibility.disabled || !publicJournal;
  };

  visibility.addEventListener('change', updateCommentsSetting);
  updateCommentsSetting();
}
