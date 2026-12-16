import { Router } from 'express';
import {
  addComment, createJournal, deleteJournal, deleteJournalComment, getReadableJournal, journalCommentsClosed, journalEditConflict, updateJournal
} from '../data/journals.js';
import { getAllJournalPermissions, getUserPermission, grantJournalEditing, removeUserPermission, updateUserPermission } from '../data/shareLink.js';
import { getJournalVersions } from '../data/journalVersions.js';
import { requireAuthentication } from '../middleware.js';
import { loadJournalPages, registerPageRoutes } from './pages.js';
import {searchOwnedJournals} from '../data/search.js';

import {listJournalPages, getJournalPage} from '../data/pages.js';
import {makeJournalBackup, renderJournalExport} from '../data/journalExport.js';

const router = Router();

const renderJournalError = (res, error) => {
  if (error === 'Comment not found') {
    return res.status(404).render('error', {title: 'Comment not found', error: 'This comment is unavailable.'});
  }
  if (error === 'Journal not found') {
    return res.status(404).render('error', {
      title: 'Journal not found', error: 'This journal is unavailable.'
    });
  }
  if (typeof error === 'string') {
    return res.status(400).render('error', { title: 'Invalid journal request', error });
  }
  return res.status(500).render('error', { title: 'Error', error: 'Internal Server Error' });
};

const renderJournalForm = (res, body = {}, error, status = error ? 400 : 200) => {
  const journal = res.locals.journal;
  const editing = Boolean(journal);
  const {
    title = journal?.title, 
    description = journal?.description, 
    privacy = journal?.privacy,
    tags = (journal?.tags ?? []).map((tag) => tag.name).join(', '),
    editVersion = journal?.editVersion
  } = body;

  return res.status(status).render('journal/new', {
    title: editing ? 'Edit Journal' : 'New Journal',
    editing,
    error,
    editConflict: status === 409,
    formEditVersion: editVersion,
    formTitle: typeof title === 'string' ? title : '',
    formDescription: typeof description === 'string' ? description : '',
    formTags: typeof tags === 'string' ? tags : '',
    publicSelected: privacy === 'public'
  });
};

router.use((req, res, next) => {
  if (req.xhr && !req.session.user) return res.status(401).json({error: 'Sign in again to post a comment.'});
  return requireAuthentication(req, res, next);
});

router.param('journalId', async (req, res, next, journalId) => {
  try {
    const userId = req.session.user._id;
    const journal = await getReadableJournal(userId, journalId, req.session.user.username);
    res.locals.journal = journal;
    res.locals.isOwner = journal.userId === userId;
    res.locals.showComments = journal.privacy === 'public' && journal.allowComments;
    if (res.locals.isOwner) {
      res.locals.canEditJournalPages = true;
    } else {
      try {
        const permission = await getUserPermission(journalId, req.session.user.username);
        res.locals.canEditJournalPages = permission.permission === 'edit';
      } catch {
        res.locals.canEditJournalPages = false;
      }
    }
  } catch (error) {
    return renderJournalError(res, error);
  }
  next();
});

const requireJournalOwner = (req, res, next) => {
  if (!res.locals.isOwner) return renderJournalError(res, 'Journal not found');
  next();
};

router.route('/').get(async (req, res) => {
  try {
    const result = await searchOwnedJournals(
      req.session.user._id,
      req.query ?? {}
    );

    return res.render('journal/index', {
      title: 'Your Journals',
      ...result,
      hasFilters: Boolean(
        result.filters.keyword ||
        result.filters.from ||
        result.filters.to ||
        result.filters.tag
      )
    });
  } catch (error) {
    return renderJournalError(res, error);
  }
});

router.route('/new')
  .get((req, res) => renderJournalForm(res))
  .post(async (req, res) => {
    const body = req.body || {};

    try {
      const journal = await createJournal(req.session.user._id, body.title, body.description, body.privacy, body.tags ?? '');
      return res.redirect(303, `/journals/${journal._id}`);
    } catch (error) {
      if (typeof error === 'string') return renderJournalForm(res, body, error);
      return renderJournalError(res, error);
    }
  });

const journalSettingsUrl = (journalId, section = '1') => `/journals/${journalId}?settings=${section}`;

const renderJournal = async (req, res, status = 200, feedback = {}) => {
  const {journal, isOwner, canEditJournalPages} = res.locals;
  try {
    const recentVersionLimit = 5;
    const [permissions, versions] = await Promise.all([
      isOwner ? getAllJournalPermissions(journal._id) : [],
      canEditJournalPages ? getJournalVersions(journal._id, recentVersionLimit + 1) : []
    ]);
    const collaborators = permissions.map(({username, permission}) => ({
      username,
      canEdit: permission === 'edit'
    }));
    return await loadJournalPages(req, res, () => res.status(status).render('journal/single', {
      title: journal.title,
      collaborators,
      recentVersions: versions.slice(0, recentVersionLimit),
      moreVersions: versions.length > recentVersionLimit,
      historyOpen: canEditJournalPages && ['1', 'saved', 'error'].includes(req.query.history),
      versionSaved: req.query.history === 'saved',
      versionSaveError: req.query.history === 'error',
      settingsOpen: isOwner && (['1', 'security'].includes(req.query.settings) || status >= 400),
      securityOpen: req.query.settings === 'security',
      securitySettings: {
        publicSelected: journal.privacy === 'public',
        commentsPublic: journal.allowComments,
        editVersion: journal.editVersion
      },
      settingsDetails: {
        title: journal.title,
        description: journal.description,
        tags: (journal.tags ?? []).map(({name}) => name).join(', '),
        editVersion: journal.editVersion
      },
      ...feedback
    }));
  } catch (error) {
    return renderJournalError(res, error);
  }
};

router.get('/:journalId', (req, res) => renderJournal(req, res));

// only the owner can download a complete copy of a journal
router.get('/:journalId/export/:format', requireJournalOwner, async (req, res) => {
  const {format} = req.params;
  if (!['html', 'json'].includes(format)) return renderJournalError(res, 'Choose HTML or JSON.');
  try {
    const {journal} = res.locals;
    const ordered = await listJournalPages(journal._id, journal.pageOrder);
    const pages = await Promise.all(ordered.map(page => getJournalPage(journal._id, page._id)));
    const backup = makeJournalBackup(journal, pages);
    res.set('Cache-Control', 'private, no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.attachment(`journal-${journal._id}.${format}`);
    return res.type(format).send(format === 'json' ? JSON.stringify(backup, null, 2) : renderJournalExport(backup));
  } catch (error) {
    return renderJournalError(res, error);
  }
});

router.route('/:journalId/edit')
  .get(requireJournalOwner, (req, res) => renderJournalForm(res))
  .post(requireJournalOwner, async (req, res) => {
    const body = req.body || {};

    const fromSecurity = body.fromSettings === 'security';

    try {
      const journal = await updateJournal(req.session.user._id, req.params.journalId, body);
      const journalUrl = fromSecurity || body.fromSettings === '1'
        ? journalSettingsUrl(journal._id, body.fromSettings)
        : `/journals/${journal._id}`;
      return res.redirect(303, journalUrl);
    } catch (error) {
      if ((fromSecurity || body.fromSettings === '1') && typeof error === 'string' && error !== 'Journal not found') {
        const conflict = error === journalEditConflict;
        const status = conflict ? 409 : 400;
        if (fromSecurity) {
          const {journal} = res.locals;
          return renderJournal(req, res, status, {
            securityOpen: true,
            securityError: error,
            securityConflict: conflict,
            securitySettings: {
              publicSelected: (body.privacy ?? journal.privacy) === 'public',
              commentsPublic: body.commentsPrivacy === undefined
                ? journal.allowComments
                : body.commentsPrivacy === 'public',
              editVersion: body.editVersion
            }
          });
        }
        return renderJournal(req, res, status, {
          detailsError: error,
          detailsConflict: conflict,
          settingsDetails: {
            title: typeof body.title === 'string' ? body.title : '',
            description: typeof body.description === 'string' ? body.description : '',
            tags: typeof body.tags === 'string' ? body.tags : '',
            editVersion: body.editVersion
          }
        });
      }
      if (error === journalEditConflict) return renderJournalForm(res, body, error, 409);
      if (typeof error === 'string' && error !== 'Journal not found') {
        return renderJournalForm(res, body, error);
      }
      return renderJournalError(res, error);
    }
  });

router.route('/:journalId/delete')
  .get(requireJournalOwner, (req, res) => {
    res.render('journal/single', { title: 'Delete Journal', confirmDelete: true });
  })
  .post(requireJournalOwner, async (req, res) => {
    try {
      await deleteJournal(req.session.user._id, req.params.journalId);
      return res.redirect(303, '/journals');
    } catch (error) {
      return renderJournalError(res, error);
    }
});

//Ajax Routes
router.post(['/:journalId/comments', '/:journalId/comments/complete'], async (req, res) => {
  const {comment} = req.body || {};
  const asynchronous = req.is('application/json');
  try {
    if (res.locals.journal.privacy !== 'public') throw 'Journal not found';
    if (!res.locals.showComments) throw journalCommentsClosed;
    const journal = await addComment(req.session.user._id, req.params.journalId, comment);
    if (asynchronous) return res.render('partials/displayComments', {layout: false, journal});
    return res.redirect(303, `/journals/${journal._id}`);
  } catch (error) {
    const closed = error === journalCommentsClosed;
    const status = closed ? 403 : error === 'Journal not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 400 || closed ? error : 'Could not add comment.';
    if (asynchronous) return res.status(status).json({error: message});
    if (closed) return res.status(403).render('error', {title: 'Comments closed', error: message});
    if (status !== 400) return renderJournalError(res, error);
    return renderJournal(req, res, 400, {
      commentError: message,
      commentText: typeof comment === 'string' ? comment : ''
    });
  }
});

router.post('/:journalId/comments/:commentId/delete', requireJournalOwner, async (req, res) => {
  const {journalId, commentId} = req.params;
  try {
    await deleteJournalComment(req.session.user._id, journalId, commentId);
    return res.redirect(303, '/journals/' + res.locals.journal._id);
  } catch (error) {
    return renderJournalError(res, error);
  }
});

router.post('/:journalId/share', requireJournalOwner, async (req, res) => {
  const username = req.body?.['share-username'];
  try {
    await grantJournalEditing(res.locals.journal._id, username, req.session.user.username);
    return res.redirect(303, journalSettingsUrl(res.locals.journal._id));
  } catch (error) {
    const status = typeof error === 'string' ? 400 : 500;
    return renderJournal(req, res, status, {
      shareError: status === 400 ? error : 'Could not add this user.',
      shareUsername: typeof username === 'string' ? username : ''
    });
  }
});

router.post('/:journalId/deleteShare', requireJournalOwner, async (req, res) => {
  const {'share-username': username, revoke} = req.body ?? {};
  try {
    if (revoke === '1') {
      await removeUserPermission(res.locals.journal._id, username);
    } else {
      await updateUserPermission(res.locals.journal._id, username, 'view');
    }
    return res.redirect(303, journalSettingsUrl(res.locals.journal._id));
  } catch (error) {
    const status = typeof error === 'string' ? 400 : 500;
    return renderJournal(req, res, status, {
      shareError: status === 400 ? error : 'Could not update sharing access.'
    });
  }
});

registerPageRoutes(router);

export default router;
