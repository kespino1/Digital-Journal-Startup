import {Router} from 'express';
import {requireAuthentication} from '../middleware.js';
import {getOwnedJournal} from '../data/journals.js';
import {getAllJournalPermissions, updateUserPermission, removeUserPermission} from '../data/shareLink.js';
import {getSharedDashboard} from '../data/shared.js';

const router = Router();
router.use(requireAuthentication);
router.get('/', async (req, res) => {
  try {
    const dashboard = await getSharedDashboard(req.session.user);
    return res.render('journal/shared', {title: 'Shared', navShared: true, ...dashboard});
  } catch {
    return res.status(500).render('error', {title: 'Shared', error: 'Could not load shared journals.'});
  }
});

router.post('/:journalId/permission', async (req, res) => {
  try {
    const journal = await getOwnedJournal(req.session.user._id, req.params.journalId);
    const {username, permission: selected, remove} = req.body ?? {};
    const permission = remove === '1' ? 'remove' : selected;
    if (typeof username !== 'string' || !['view', 'edit', 'remove'].includes(permission)) throw 'Invalid permission request.';
    const collaborators = await getAllJournalPermissions(journal._id);
    if (!collaborators.some(user => user.username.toLowerCase() === username.toLowerCase())) throw 'Collaborator not found.';
    if (permission === 'remove') await removeUserPermission(journal._id, username);
    else await updateUserPermission(journal._id, username, permission);
    return res.redirect(303, '/shared');
  } catch (error) {
    return res.status(typeof error === 'string' ? 400 : 500).render('error', {
      title: 'Sharing error', error: typeof error === 'string' ? error : 'Could not update access.'
    });
  }
});
export default router;
