// Setup your Express server, Handlebars view engine, request-body parsing,
// static assets, express-session, custom middleware, routes, and server here.

/*
Important middleware/order requirements from the Lab 10 specification:

1. Enable URL-encoded form parsing before your application routes:
   app.use(express.urlencoded({ extended: true }));

2. Serve the public folder for CSS and client-side JavaScript.

3. Configure express-session BEFORE any custom middleware that reads req.session.
   The session cookie MUST be named: EventAuthState

   Example configuration from the assignment:

   app.use(
     session({
       name: 'EventAuthState',
       secret: 'some secret string!',
       resave: false,
       saveUninitialized: false
     })
   );

4. Register the global requestLogger middleware after express-session so it can
   inspect req.session.user.

5. Register your application routes after the required middleware.

Your four custom middleware functions are:
- requestLogger
- redirectIfAuthenticated
- requireAuthentication
- requireOrganizer

The route-specific middleware should be attached in the routes file as described
in the assignment. In particular, GET /organizer must use middleware chaining:

requireAuthentication -> requireOrganizer -> route handler

Do not create separate middleware functions for routes that share the same behavior.
*/
