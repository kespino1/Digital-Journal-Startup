const settings = document.querySelector('#journal-settings');
const settingsToggle = settings.querySelector('summary');
const closeSettings = settings.querySelector('.settings-close');

const closeAndFocusToggle = () => {
  settings.open = false;
  settingsToggle.focus();
};

closeSettings.hidden = false;
closeSettings.addEventListener('click', closeAndFocusToggle);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && settings.open) {
    event.preventDefault();
    closeAndFocusToggle();
  }
});
document.addEventListener('click', (event) => {
  if (settings.open && !settings.contains(event.target)) settings.open = false;
});
