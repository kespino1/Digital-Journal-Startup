import { Router } from 'express';
import { requireAuthentication } from '../middleware.js';
import { getEditableJournal } from '../data/journals.js';
import { addJournalVersion, getJournalVersion, getJournalVersions, restoreJournalVersion } from '../data/journalVersions.js';
import { orderJournalPages } from '../data/pages.js';
import { pageContent } from './pages.js';

const router = Router();

router.get('/:journalId', requireAuthentication, async (req, res) => {
  try {
    const journal = await getEditableJournal(
      req.session.user._id, req.params.journalId, req.session.user.username
    );
    const versions = await getJournalVersions(req.params.journalId);
    return res.render('journalVersion/index', {
      title: `${journal.title} history`,
      journal,
      versions
    });
  } catch (error) {
    const status = error === 'Journal not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 500 ? 'Could not load journal versions.' : error;
    return res.status(status).render('error', {title: 'Journal history error', error: message});
  }
});

router.get('/:journalId/:versionId/:pageId', requireAuthentication, async (req, res) => {
  try {
    const journal = await getEditableJournal(req.session.user._id, req.params.journalId, req.session.user.username);
    const version = await getJournalVersion(req.params.journalId, req.params.versionId);
    const snapshotPages = version.content?.pages;
    if (!Array.isArray(snapshotPages)) {
      throw new Error('Stored journal version is invalid');
    }
    const page = snapshotPages.find((snapshotPage) => (snapshotPage._id?.toString() === req.params.pageId));
    if (!page) throw 'Journal page version not found';

    return res.render('journalVersion/page', {
      title: `${page.title} - Version ${version.versionNumber}`,
      journal,
      version,
      page,
      content: pageContent(page)
    });
  } catch (error) {
    const status = error === 'Journal not found' || error === 'Journal version not found' ||
    error === 'Journal page version not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 500 ? 'Could not load journal page version.' : error;
    return res.status(status).render('error', {title: 'Journal version error', error: message});
  }
});

router.get('/:journalId/:versionId', requireAuthentication, async (req, res) => {
  try {
    const journal = await getEditableJournal(
      req.session.user._id, req.params.journalId, req.session.user.username
    );
    const version = await getJournalVersion(req.params.journalId, req.params.versionId);
    const snapshotJournal = version.content.journal;
    const snapshotPages = version.content.pages;
    if (!snapshotJournal || !Array.isArray(snapshotPages)) {
      throw new Error('Stored journal version is invalid');
    }

    return res.render('journalVersion/single', {
      title: `${snapshotJournal.title} - Version ${version.versionNumber}`,
      journal,
      version,
      snapshotJournal,
      historyUrl: req.query.from === 'journal'
        ? `/journals/${journal._id}?history=1`
        : `/journalVersion/${journal._id}`,
      pages: orderJournalPages(snapshotPages, snapshotJournal.pageOrder).map((page) => ({...page, _id: page._id.toString()})),
      canEditJournalPages: true
    });
  } catch (error) {
    const status = error === 'Journal not found' || error === 'Journal version not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 500 ? 'Could not load journal version.' : error;
    return res.status(status).render('error', {title: 'Journal version error', error: message});
  }
});

router.post('/:journalId/save', requireAuthentication, async (req, res) => {
  try {
    const journal = await getEditableJournal(req.session.user._id, req.params.journalId, req.session.user.username);
    await addJournalVersion(journal._id);
    const destination = req.body?.fromHistory === '1'
      ? `/journals/${journal._id}?history=saved`
      : `/journalVersion/${journal._id}`;
    return res.redirect(303, destination);
  } catch (error) {
    const status = error === 'Journal not found' ? 404 : typeof error === 'string' ? 400 : 500;
    if (status !== 404 && req.body?.fromHistory === '1') {
      return res.redirect(303, `/journals/${req.params.journalId}?history=error`);
    }
    const message = status === 500 ? 'Could not save journal version.' : error;
    return res.status(status).render('error', {title: 'Journal version error', error: message});
  }
});

router.post('/:journalId/:versionId/restore', requireAuthentication, async (req, res) => {
  try {
    await restoreJournalVersion(
      req.session.user._id,
      req.params.journalId,
      req.params.versionId,
      req.session.user.username
    );
    return res.redirect(303, `/journals/${req.params.journalId}`);
  } catch (error) {
    const status = error === 'Journal not found' || error === 'Journal version not found' ? 404 : typeof error === 'string' ? 400 : 500;
    const message = status === 500 ? 'Could not restore journal version.' : error;
    return res.status(status).render('error', {title: 'Journal version error', error: message});
  }
});

export default router;
