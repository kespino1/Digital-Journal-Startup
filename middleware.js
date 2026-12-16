
export const requestLogger = (req, res, next) => {
  let isAuthenticated = req.session.user ? true : false;
  console.log("[" + new Date().toUTCString() + "] " + req.method + " " + req.path + (isAuthenticated ? " (Authenticated: " + req.session.user.username + ")" : " (Not Authenticated)"));
  next();
};

export const exposeUser = (req, res, next) => {
  res.locals.user = req.session.user;
  res.locals.navNewJournal = /^\/journals\/new\/?$/i.test(req.path);
  res.locals.navProfile = /^\/profile(?:\/|$)/i.test(req.path);
  res.locals.navJournalList = /^\/journals\/?$/i.test(req.path);
  res.locals.navJournals = /^\/journals(?:\/|$)|^\/journalVersion(?:\/|$)/i.test(req.path)
    && !res.locals.navNewJournal;
  next();
};

export const redirectIfAuthenticated = (req, res, next) => {
  if (req.session.user) return res.redirect('/journals');
  next();
};

export const requireAuthentication = (req, res, next) => {
  if (!req.session.user) return res.redirect('/signin');
  next();
};

