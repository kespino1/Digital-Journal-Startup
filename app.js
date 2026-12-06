
import express from 'express';
import exphbs from 'express-handlebars';
import {requestLogger} from './middleware.js';
import configRoutes from './routes/index.js';
import session from 'express-session';

const app = express();
const handlebarsInstance = exphbs.create({defaultLayout: 'main'});

app.engine('handlebars', handlebarsInstance.engine);
app.set('view engine', 'handlebars');

app.use(express.urlencoded({ extended: true }));

app.use(express.static('public'));

app.use(
  session({
    name: 'EventAuthState',
    secret: 'some secret string!',
    resave: false,
    saveUninitialized: false
  })
);

app.use(requestLogger);

configRoutes(app);

app.listen(3000, () => {
  console.log("We've now got a server!");
  console.log('Your routes will be running on http://localhost:3000');
});