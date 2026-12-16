
import express from 'express';
import exphbs from 'express-handlebars';
import {requestLogger, exposeUser} from './middleware.js';
import configRoutes from './routes/index.js';
import session from 'express-session';

const app = express();
const handlebarsInstance = exphbs.create({defaultLayout: 'main'});

app.engine('handlebars', handlebarsInstance.engine);
app.set('view engine', 'handlebars');

// only editor forms need room for image and drawing data
const pageForm = express.urlencoded({extended: false, limit: '2mb', parameterLimit: 25});
app.post(['/journals/:journalId/pages/new', '/journals/:journalId/:pageId/edit'], (req, res, next) => {
  pageForm(req, res, (error) => {
    if (error?.status === 413) {
      return res.status(413).render('error', {title: 'Page is too large', error: 'Use an image and drawing under 256 KB each.'});
    }
    next(error);
  });
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/public', express.static('public'));

app.use(
  session({
    name: 'AuthState',
    secret: 'some secret string!',
    resave: false,
    saveUninitialized: false
  })
);

app.use(requestLogger);
app.use(exposeUser);

configRoutes(app);

app.listen(3000, (error) => {
  if (error) {
    console.error(error.code === 'EADDRINUSE'
      ? 'Port 3000 is already in use. Stop the previous server with Ctrl+C before starting this one.'
      : `Could not start Digital Journal: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  console.log("We've now got a server!");
  console.log('Your routes will be running on http://localhost:3000');
});
