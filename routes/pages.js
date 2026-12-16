import {
  createJournalPage, deleteJournalPage, getJournalPage, listJournalPages,
  maxPageMediaBytes, pageConflict, pageNotFound, pageOrderConflict, saveJournalPageOrder, updateJournalPage
} from '../data/pages.js';
import {maxPageTextLength, maxTextRunsLength, pageFonts, pageFontSizes, readTextRuns, textStyle} from '../data/pageText.js';

const canEditPages = (res) => res.locals.canEditJournalPages ?? res.locals.isOwner;

export const loadJournalPages = async (req, res, next) => {
  res.locals.journalPages = await listJournalPages(res.locals.journal._id, res.locals.journal.pageOrder);
  res.locals.canEditJournalPages = canEditPages(res);
  res.locals.canReorderPages = res.locals.journalPages.length > 1;
  next();
};

const pageUrl = (res, page) => '/journals/' + res.locals.journal._id + (page ? '/' + page._id : '');

const renderPageError = (res, error) => {
  if (error === pageNotFound || error === 'Journal not found') {
    return res.status(404).render('error', {title: 'Page not found', error: 'This page is unavailable.'});
  }
  if (typeof error === 'string') {
    return res.status(400).render('error', {title: 'Invalid page request', error});
  }
  return res.status(500).render('error', {title: 'Error', error: 'Could not complete the page request.'});
};

const requirePageEditor = (req, res, next) => {
  if (!canEditPages(res)) return renderPageError(res, pageNotFound);
  next();
};

export const pageContent = (page) => {
  const elements = page?.elements ?? [];
  const text = elements.find((element) => element.type === 'text');
  const image = elements.find((element) => element.type === 'image');
  const drawing = elements.find((element) => element.type === 'drawing');
  const style = textStyle(text?.style);
  return {
    text: text?.content ?? '',
    ...style,
    runs: Array.isArray(text?.runs)
      ? text.runs.map((run) => ({text: run.text, ...textStyle(run)}))
      : undefined,
    image,
    imageAlt: image?.alt ?? '',
    imageAbove: Boolean(image && elements[0].type === 'image'),
    drawing
  };
};

const renderEditor = (res, page, submitted, error) => {
  const content = pageContent(page);
  const form = {...content, title: page?.title ?? '', editVersion: page?.editVersion};
  if (submitted) {
    for (const name of ['title', 'text', 'imageAlt', 'editVersion']) {
      if (typeof submitted[name] === 'string') form[name] = submitted[name];
    }
    form.text = form.text.replace(/\r\n?/g, '\n');
    if (submitted.textRuns) {
      try {
        form.runs = readTextRuns(submitted.textRuns, form.text);
      } catch {
        form.runs = undefined;
      }
    } else if (form.text !== content.text) {
      form.runs = undefined;
      Object.assign(form, textStyle({...submitted, bold: submitted.bold === 'on', italic: submitted.italic === 'on'}));
    }
    form.imageAbove = submitted.imagePosition === 'above';
    form.removeimage = submitted.removeimage === 'on';
  }

  const conflict = error === pageConflict;
  return res.status(error ? (conflict ? 409 : 400) : 200).render('editor', {
    title: page ? 'Edit Page' : 'New Page',
    error,
    conflict,
    mediaNeedsReselecting: Boolean(submitted?.imageData || submitted?.drawingData),
    page,
    form,
    fontOptions: pageFonts.map((value) => ({value, selected: value === form.fontFamily})),
    sizeOptions: pageFontSizes.map((value) => ({value, selected: String(value) === String(form.fontSize)})),
    action: page ? pageUrl(res, page) + '/edit' : pageUrl(res) + '/pages/new',
    maxPageMediaBytes,
    maxPageTextLength,
    maxTextRunsLength
  });
};

export const registerPageRoutes = (router) => {
  router.param('pageId', async (req, res, next, pageId) => {
    try {
      res.locals.page = await getJournalPage(res.locals.journal._id, pageId);
      next();
    } catch (error) {
      return renderPageError(res, error);
    }
  });

  const renderPageOrder = async (req, res, error) => {
    const {journal} = res.locals;
    const journalPages = await listJournalPages(journal._id, journal.pageOrder);
    return res.status(error ? 400 : 200).render('journal/reorder', {
      title: 'Reorder pages',
      journalPages,
      originalOrder: journalPages.map((page) => page._id).join(','),
      orderVersion: journal.pageOrderVersion ?? 0,
      canReorder: journalPages.length > 1,
      error
    });
  };

  router.route('/:journalId/pages/reorder')
    .get(requirePageEditor, (req, res) => renderPageOrder(req, res))
    .post(requirePageEditor, async (req, res) => {
      const {originalOrder, pageOrder, orderVersion} = req.body ?? {};
      try {
        await saveJournalPageOrder(res.locals.journal, originalOrder, pageOrder, orderVersion);
        return res.redirect(303, pageUrl(res));
      } catch (error) {
        if (error === pageOrderConflict) {
          return res.status(409).render('journal/reorder', {
            title: 'Reorder pages', error, orderConflict: true
          });
        }
        if (typeof error === 'string') return renderPageOrder(req, res, error);
        return renderPageError(res, error);
      }
    });

  router.route('/:journalId/pages/new')
    .get(requirePageEditor, (req, res) => renderEditor(res))
    .post(requirePageEditor, async (req, res) => {
      try {
        const page = await createJournalPage(res.locals.journal._id, req.body ?? {});
        return res.redirect(303, pageUrl(res, page));
      } catch (error) {
        if (typeof error === 'string' && error !== 'Journal not found') {
          return renderEditor(res, undefined, req.body, error);
        }
        return renderPageError(res, error);
      }
    });

  router.route('/:journalId/:pageId/edit')
    .get(requirePageEditor, (req, res) => renderEditor(res, res.locals.page))
    .post(requirePageEditor, async (req, res) => {
      const {journal, page} = res.locals;
      try {
        await updateJournalPage(journal._id, page._id, req.body ?? {});
        return res.redirect(303, pageUrl(res, page));
      } catch (error) {
        if (typeof error === 'string' && error !== pageNotFound) {
          return renderEditor(res, page, req.body, error);
        }
        return renderPageError(res, error);
      }
    });

  router.post('/:journalId/:pageId/delete', requirePageEditor, async (req, res) => {
    const {journal, page} = res.locals;
    try {
      await deleteJournalPage(journal._id, page._id, req.body?.editVersion);
      return res.redirect(303, pageUrl(res));
    } catch (error) {
      if (error === pageConflict) {
        return res.status(409).render('journal/page', {
          title: page.title, content: pageContent(page), canEditPage: true, pageError: error
        });
      }
      return renderPageError(res, error);
    }
  });

  router.get('/:journalId/:pageId', (req, res) => {
    const {page} = res.locals;
    return res.render('journal/page', {
      title: page.title,
      content: pageContent(page),
      canEditPage: canEditPages(res)
    });
  });
};
