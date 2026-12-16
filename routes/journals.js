import { Router } from 'express';
import {
  addComment, createJournal, deleteJournal, deleteJournalComment, getReadableJournal, journalEditConflict, listOwnedJournals, updateJournal
} from '../data/journals.js';
import { getAllJournalPermissions, getUserPermission, grantJournalEditing, updateUserPermission } from '../data/shareLink.js';
import { getJournalVersions } from '../data/journalVersions.js';
import { requireAuthentication } from '../middleware.js';
import { loadJournalPages, registerPageRoutes } from './pages.js';

const router = Router();

const queryString = (value, label) => {
  if (value === undefined) return ''
  if (typeof value !== 'string') throw `${label} must be text`
  return value.trim()
};

const parseSearchDate = (value, label) => {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw `${label} must be a valid date`

  const date = new Date(`${value}T00:00:00.000Z`)

  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw `${label} must be a valid date`

  return date
};

const normalizeTagName = (name) => name.trim().normalize('NFC').toLowerCase()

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
    res.locals.showComments = journal.privacy === 'public';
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
    const query = req.query ?? {};
    const keyword = queryString(query.keyword, 'Keyword');
    const from = queryString(query.from, 'Start date');
    const to = queryString(query.to, 'End date');
    const tag = queryString(query.tag, 'Tag');

    const fromDate = parseSearchDate(from, 'Start date');
    const toDate = parseSearchDate(to, 'End date');

    if (fromDate && toDate && fromDate > toDate) {
      throw 'Start date must be on or before end date';
    }

    const allJournals = await listOwnedJournals(req.session.user._id);
    const keywordKey = keyword.toLocaleLowerCase();
    const tagKey = normalizeTagName(tag);
    const endExclusive = toDate
      ? new Date(toDate.getTime() + 86400000)
      : null;

    const journals = allJournals.filter((journal) => {
      const searchableText = `${journal.title} ${journal.description ?? ''}`
        .toLocaleLowerCase();

      const matchesKeyword =
        !keyword || searchableText.includes(keywordKey);

      const createdAt = journal.createdAt;
      const matchesFrom = !fromDate || createdAt >= fromDate;
      const matchesTo = !endExclusive || createdAt < endExclusive;

      const matchesTag = !tag || (journal.tags ?? []).some(
        (journalTag) => normalizeTagName(journalTag.name) === tagKey
      );

      return matchesKeyword && matchesFrom && matchesTo && matchesTag;
    });

    const tagNamesByKey = new Map();

    for (const journal of allJournals) {
      for (const journalTag of journal.tags ?? []) {
        if (typeof journalTag.name !== 'string' || !journalTag.name.trim()) continue;

        const name = journalTag.name.trim();
        tagNamesByKey.set(normalizeTagName(name), name);
      }
    }
    
    const tagOptions = [...tagNamesByKey.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      selected: normalizeTagName(name) === tagKey
    }));
    
    return res.render('journal/index', {
      title: 'Your Journals',
      journals,
      filters: {keyword, from, to, tag},
      hasFilters: Boolean(keyword || from || to || tag),
      tagOptions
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

const journalSettingsUrl = (journalId) => `/journals/${journalId}?settings=1`;

const renderJournal = async (req, res, status = 200, feedback = {}) => {
  const {journal, isOwner, canEditJournalPages} = res.locals;
  try {
    const recentVersionLimit = 5;
    const [permissions, versions] = await Promise.all([
      isOwner ? getAllJournalPermissions(journal._id) : [],
      canEditJournalPages ? getJournalVersions(journal._id, recentVersionLimit + 1) : []
    ]);
    const editors = permissions.filter(({permission}) => permission === 'edit');
    return await loadJournalPages(req, res, () => res.status(status).render('journal/single', {
      title: journal.title,
      editors,
      recentVersions: versions.slice(0, recentVersionLimit),
      moreVersions: versions.length > recentVersionLimit,
      historyOpen: canEditJournalPages && ['1', 'saved', 'error'].includes(req.query.history),
      versionSaved: req.query.history === 'saved',
      versionSaveError: req.query.history === 'error',
      settingsOpen: isOwner && (req.query.settings === '1' || status >= 400),
      settingsDetails: {
        title: journal.title,
        publicSelected: journal.privacy === 'public',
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

router.route('/:journalId/edit')
  .get(requireJournalOwner, (req, res) => renderJournalForm(res))
  .post(requireJournalOwner, async (req, res) => {
    const body = req.body || {};

    try {
      const journal = await updateJournal(req.session.user._id, req.params.journalId, body);
      return res.redirect(303, body.fromSettings === '1'
        ? journalSettingsUrl(journal._id)
        : `/journals/${journal._id}`);
    } catch (error) {
      if (body.fromSettings === '1' && typeof error === 'string' && error !== 'Journal not found') {
        const conflict = error === journalEditConflict;
        return renderJournal(req, res, conflict ? 409 : 400, {
          detailsError: error,
          detailsConflict: conflict,
          settingsDetails: {
            title: typeof body.title === 'string' ? body.title : '',
            publicSelected: (body.privacy ?? res.locals.journal.privacy) === 'public',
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
    if (!res.locals.showComments) throw 'Journal not found';
    const journal = await addComment(req.session.user._id, req.params.journalId, comment);
    if (asynchronous) return res.render('partials/displayComments', {layout: false, journal});
    return res.redirect(303, `/journals/${journal._id}`);
  } catch (error) {
    const status = error === 'Journal not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 400 ? error : 'Could not add comment.';
    if (asynchronous) return res.status(status).json({error: message});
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
  try {
    await updateUserPermission(res.locals.journal._id, req.body?.['share-username'], 'view');
    return res.redirect(303, journalSettingsUrl(res.locals.journal._id));
  } catch (error) {
    const status = typeof error === 'string' ? 400 : 500;
    return renderJournal(req, res, status, {
      shareError: status === 400 ? error : 'Could not remove editing access.'
    });
  }
});

registerPageRoutes(router);

export default router;
