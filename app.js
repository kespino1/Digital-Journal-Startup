
import express from 'express';
import exphbs from 'express-handlebars';
import {requestLogger, exposeUser} from './middleware.js';
import configRoutes from './routes/index.js';
import session from 'express-session';

const app = express();
const handlebarsInstance = exphbs.create({defaultLayout: 'main'});

app.engine('handlebars', handlebarsInstance.engine);
app.set('view engine', 'handlebars');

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

app.listen(3000, () => {
  console.log("We've now got a server!");
  console.log('Your routes will be running on http://localhost:3000');
});