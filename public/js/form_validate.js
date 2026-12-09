const checkUsername = (username) => {
  username = username.trim();
  if (username.length === 0) throw 'You must supply a username';
  if (username.length < 3 || username.length > 20) throw 'Username must be between 3 and 20 characters long';
  if (!/^[A-Za-z0-9_]+$/.test(username)) throw 'Username can only contain letters, numbers, and underscores';
  return username;
};

const checkPassword = (password, varName = 'password') => {
  if (password.length === 0) throw `You must supply a ${varName}`;
  if (password.length < 8) throw `${varName} must be at least 8 characters long`;
  if (new TextEncoder().encode(password).length > 72) throw `${varName} is too long (72 characters max, fewer with emoji or accented letters)`;
  if (/\s/.test(password)) throw `${varName} cannot contain spaces`;
  if (!/[A-Z]/.test(password)) throw `${varName} must contain at least one uppercase letter`;
  if (!/[0-9]/.test(password)) throw `${varName} must contain at least one number`;
  if (!/[^A-Za-z0-9]/.test(password)) throw `${varName} must contain at least one special character`;
  return password;
};

const showError = (message) => {
  const errorBox = document.getElementById('client-error');
  if (errorBox) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }
};

const registerForm = document.getElementById('register-form');
if (registerForm) {
  registerForm.addEventListener('submit', (event) => {
    try {
      checkUsername(registerForm.username.value);
      checkPassword(registerForm.password.value);
      if (registerForm.password.value !== registerForm.confirmPassword.value) throw 'Passwords do not match';
    } catch (e) {
      event.preventDefault();
      showError(e);
    }
  });
}

const signinForm = document.getElementById('signin-form');
if (signinForm) {
  signinForm.addEventListener('submit', (event) => {
    try {
      checkUsername(signinForm.username.value);
      checkPassword(signinForm.password.value);
    } catch (e) {
      event.preventDefault();
      showError('Either the username or password is invalid');
    }
  });
}

const passwordForm = document.getElementById('password-form');
if (passwordForm) {
  passwordForm.addEventListener('submit', (event) => {
    try {
      checkPassword(passwordForm.currentPassword.value, 'current password');
      checkPassword(passwordForm.newPassword.value, 'new password');
      if (passwordForm.newPassword.value !== passwordForm.confirmNewPassword.value) throw 'New passwords do not match';
    } catch (e) {
      event.preventDefault();
      showError(e);
    }
  });
}
