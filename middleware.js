
export const requestLogger = (req, res, next) => {
  let isAuthenticated = req.session.user ? true : false;
  console.log("[" + new Date().toUTCString() + "] " + req.method + " " + req.path + (isAuthenticated ? " (Authenticated: " + req.session.user.username + ")" : " (Not Authenticated)"));
  next();
};

export const exposeUser = (req, res, next) => {
  res.locals.user = req.session.user;
  next();
};

export const redirectIfAuthenticated = (req, res, next) => {
  if (req.session.user) return res.redirect('/profile');
  next();
};

export const requireAuthentication = (req, res, next) => {
  if (!req.session.user) return res.redirect('/signin');
  next();
};

//we need a middleware function that checks if the user can access their page
//we need permission functions
