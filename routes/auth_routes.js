import { Router } from 'express';
import { createUser, signInUser, updatePassword } from '../data/users.js';
import { checkUsername, checkPassword } from '../helpers.js';
import { redirectIfAuthenticated, requireAuthentication } from '../middleware.js';

const router = Router();

// GET /
router.route('/').get(async (req, res) => {
  res.render('home', { title: 'Digital Journal' });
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
      return res.redirect('/profile');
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

router.route('/profile').get(requireAuthentication, async (req, res) => {
  res.render('profile', { title: 'Profile' });
});

router.route('/profile/password').post(requireAuthentication, async (req, res) => {
  let { currentPassword, newPassword, confirmNewPassword } = req.body || {};

  try {
    currentPassword = checkPassword(currentPassword, 'current password');
    newPassword = checkPassword(newPassword, 'new password');
    if (newPassword !== confirmNewPassword) throw 'New passwords do not match';

    await updatePassword(req.session.user._id, currentPassword, newPassword);
    return res.render('profile', {
      title: 'Profile',
      passwordMessage: 'Your password has been updated'
    });
  } catch (e) {
    if (typeof e !== 'string') {
      return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
    }
    return res.status(400).render('profile', {
      title: 'Profile',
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
