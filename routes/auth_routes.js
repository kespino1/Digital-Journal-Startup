// Import Express / Router, your data functions, helpers, and the required middleware.
// Attach middleware to the routes exactly as described in the assignment.

import { Router } from 'express';

const router = Router();

// GET /
router.route('/').get(async (req, res) => {
  res.render('home')
})
// GET and POST /register must both use redirectIfAuthenticated.
router
  .route('/register')
  .get(/* redirectIfAuthenticated, */ async (req, res) => {
    // code here
  })
  .post(/* redirectIfAuthenticated, */ async (req, res) => {
    // code here
  });

// GET and POST /signin must both use redirectIfAuthenticated.
router
  .route('/signin')
  .get(/* redirectIfAuthenticated, */ async (req, res) => {
    // code here
  })
  .post(/* redirectIfAuthenticated, */ async (req, res) => {
    // code here
  });

// GET /profile uses requireAuthentication.
router.route('/profile').get(/* requireAuthentication, */ async (req, res) => {
  // code here
});

// GET /signout uses requireAuthentication.
router.route('/signout').get(/* requireAuthentication, */ async (req, res) => {
  // Destroy req.session, clear EventAuthState, then render the signout page.
  // code here
});

export default router;
