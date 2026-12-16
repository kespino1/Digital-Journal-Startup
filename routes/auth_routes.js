import { Router } from 'express';
import { listOwnedJournals } from '../data/journals.js';
import { createUser, signInUser, updatePassword } from '../data/users.js';
import { checkUsername, checkPassword } from '../helpers.js';
import { redirectIfAuthenticated, requireAuthentication } from '../middleware.js';

const router = Router();

const renderProfile = async (req, res, status = 200, feedback = {}) => {
  const view = { title: 'Profile', ...feedback };

  try {
    view.journals = await listOwnedJournals(req.session.user._id);
  } catch {
    view.journalListError = 'Your journals could not be loaded.';
  }

  return res.status(status).render('profile', view);
};

// GET /
router.route('/').get(async (req, res) => {
  if (req.session.user) return res.redirect('/journals');
  return res.render('home', { title: 'Digital Journal' });
});

router
  .route('/register')
  .get(redirectIfAuthenticated, async (req, res) => {
    res.render('register', { title: 'Register' });
  })
  .post(redirectIfAuthenticated, async (req, res) => {
    let { username, password, confirmPassword } = req.body || {};

    try {
      username = checkUsername(username);
      password = checkPassword(password);
      if (password !== confirmPassword) throw 'Passwords do not match';
    } catch (e) {
      return res.status(400).render('register', {
        title: 'Register',
        error: e,
        username: username
      });
    }

    try {
      const result = await createUser(username, password);
      if (!result || !result.registrationCompleted) {
        return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
      }
      return res.redirect('/signin');
    } catch (e) {
      if (typeof e !== 'string') {
        return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
      }
      return res.status(400).render('register', {
        title: 'Register',
        error: e,
        username: username
      });
    }
  });

router
  .route('/signin')
  .get(redirectIfAuthenticated, async (req, res) => {
    res.render('signin', { title: 'Sign In' });
  })
  .post(redirectIfAuthenticated, async (req, res) => {
    let { username, password } = req.body || {};

    try {
      username = checkUsername(username);
      password = checkPassword(password);
    } catch (e) {
      return res.status(400).render('signin', {
        title: 'Sign In',
        error: 'Either the username or password is invalid',
        username: username
      });
    }

    try {
      const user = await signInUser(username, password);
      req.session.user = { _id: user._id, username: user.username };
      return res.redirect('/journals');
    } catch (e) {
      if (typeof e !== 'string') {
        return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
      }
      return res.status(400).render('signin', {
        title: 'Sign In',
        error: e,
        username: username
      });
    }
  });

router.route('/profile').get(requireAuthentication, (req, res) => renderProfile(req, res));

router.route('/profile/password').post(requireAuthentication, async (req, res) => {
  let { currentPassword, newPassword, confirmNewPassword } = req.body || {};

  try {
    currentPassword = checkPassword(currentPassword, 'current password');
    newPassword = checkPassword(newPassword, 'new password');
    if (newPassword !== confirmNewPassword) throw 'New passwords do not match';

    await updatePassword(req.session.user._id, currentPassword, newPassword);
    return renderProfile(req, res, 200, {
      passwordMessage: 'Your password has been updated'
    });
  } catch (e) {
    if (typeof e !== 'string') {
      return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
    }
    return renderProfile(req, res, 400, {
      passwordError: e
    });
  }
});

router.route('/signout').get(requireAuthentication, async (req, res) => {
  req.session.destroy();
  res.clearCookie('AuthState');
  res.locals.user = undefined;
  res.render('signout', { title: 'Signed Out' });
});

export default router;
