// Here you will import route files and export the constructor method as shown in lecture code and worked in previous labs.

import sharedRoutes from './shared.js';
import authRoutes from './auth_routes.js';
import journalRoutes from './journals.js';
import journalVersionRoutes from './journalVersions.js';

const constructorMethod = (app) => {
  app.use('/', authRoutes);
  app.use('/shared', sharedRoutes);
  app.use('/journals', journalRoutes);
  app.use('/journalVersion', journalVersionRoutes);

  app.use((req, res) => {
    return res.status(404).render('error', {
      title: 'Error',
      error: 'Page not found'
    });
  });
};

export default constructorMethod;
