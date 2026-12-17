document.querySelectorAll('[data-shared-permission]').forEach(form => {
  form.addEventListener('submit', event => {
    if (event.submitter?.hasAttribute('data-remove-access') &&
        !window.confirm('Remove this user’s access to the journal?')) {
      event.preventDefault();
    }
  });
});
