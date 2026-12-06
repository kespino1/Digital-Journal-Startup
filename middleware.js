
export const requestLogger = (req, res, next) => {
  let isAuthenticated = req.session.user ? true : false;
  console.log("[" + new Date().toUTCString() + "] " + req.method + " " + req.path + (isAuthenticated ? " (Authenticated: " + req.session.user.accountRole + ")" : " (Not Authenticated)"));
  next();
};

export const redirectIfAuthenticated = (req, res, next) => {
  // code here
};


export const requireAuthentication = (req, res, next) => {
  // code here
};

//we need a middleware function that checks if the user can access their page
//we need permission functions 