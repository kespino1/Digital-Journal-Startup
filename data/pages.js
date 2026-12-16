import {ObjectId} from 'mongodb';
import {journals, pages} from '../config/mongoCollections.js';
import {checkId, checkString} from '../helpers.js';
import {maxPageTextLength, pageFonts, pageFontSizes, readTextRuns, textStyle} from './pageText.js';

export const maxPageMediaBytes = 256 * 1024;
export const pageConflict = 'This page changed since you opened it. Open the latest page before saving or deleting.';
export const pageOrderConflict = 'The page list changed. Review the current order and try again.';
export const pageNotFound = 'Page not found';

const pngHeader = Buffer.from('89504e470d0a1a0a', 'hex');
const jpegHeader = Buffer.from('ffd8ff', 'hex');

// A restore writes a new set before switching the journal to it.
export const activePagesFilter = (journal) => ({
  journalId: new ObjectId(journal._id),
  pageSet: journal.pageSet ?? null
});

export const pageIdOf = (page) => page.pageId ?? page._id;

// Serialize editor writes, snapshots, and restores for a journal in this server.
const pageChanges = new Map();
export const withPageChanges = async (journalId, change) => {
  const key = new ObjectId(checkId(journalId, 'journal id')).toHexString();
  const previous = pageChanges.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(change);
  pageChanges.set(key, next);
  try {
    return await next;
  } finally {
    if (pageChanges.get(key) === next) pageChanges.delete(key);
  }
};

const getPageJournal = async (journalId, error = 'Journal not found') => {
  const collection = await journals();
  const journal = await collection.findOne(
    {_id: new ObjectId(checkId(journalId, 'journal id')), deletedAt: null},
    {projection: {pageSet: 1, pageOrder: 1, pageOrderVersion: 1}}
  );
  if (!journal) throw error;
  return journal;
};

const pageFilter = (journal, pageId) => ({
  ...activePagesFilter(journal),
  [journal.pageSet ? 'pageId' : '_id']: new ObjectId(checkId(pageId, 'page id'))
});

const pageRevision = ({editVersion = 0, restoreId}) =>
  restoreId ? `${restoreId}:${editVersion}` : editVersion;

const withStringIds = (page) => ({
  ...page,
  _id: pageIdOf(page).toString(),
  journalId: page.journalId.toString(),
  editVersion: pageRevision(page)
});

const mediaContent = (value, type) => {
  if (typeof value !== 'string' || value.length > Math.ceil(maxPageMediaBytes / 3) * 4 + 24) {
    throw 'Each image or drawing must be 256 KB or smaller.';
  }

  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || (type === 'drawing' && match[1] !== 'png')) {
    throw 'Choose a PNG or JPEG image.';
  }

  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > maxPageMediaBytes) throw 'Each image or drawing must be 256 KB or smaller.';
  const header = match[1] === 'png' ? pngHeader : jpegHeader;
  if (bytes.length <= header.length || !bytes.subarray(0, header.length).equals(header) ||
      bytes.toString('base64') !== match[2]) {
    throw 'The image data is invalid.';
  }

  return value;
};

const readPageFields = (body, previous = []) => {
  const title = checkString(body.title, 'page title');
  if (title.length > 100) throw 'Page titles must be 100 characters or fewer.';
  const text = typeof body.text === 'string' ? body.text.replace(/\r\n?/g, '\n') : body.text;
  if (typeof text !== 'string' || text.length > maxPageTextLength) {
    throw 'Page text must be 12,000 characters or fewer.';
  }

  const fontFamily = body.fontFamily ?? pageFonts[0];
  const fontSize = Number(body.fontSize ?? 16);
  const color = body.color ?? '#1f2937';
  if (!pageFonts.includes(fontFamily) || !pageFontSizes.includes(fontSize) ||
      typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) {
    throw 'Choose a supported font, text size, and color.';
  }

  const imagePosition = body.imagePosition ?? 'below';
  if (!['above', 'below'].includes(imagePosition)) throw 'Choose a valid image position.';
  const alt = body.imageAlt ?? '';
  if (typeof alt !== 'string' || alt.length > 160) {
    throw 'Image descriptions must be 160 characters or fewer.';
  }

  const oldText = previous.find((element) => element.type === 'text');
  const hasStyleFields = ['fontFamily', 'fontSize', 'color', 'bold', 'italic'].some((field) => body[field] !== undefined);
  const style = hasStyleFields
    ? {fontFamily, fontSize, color, bold: body.bold === 'on', italic: body.italic === 'on'}
    : textStyle(oldText?.style);
  const textElement = {
    _id: oldText?._id ?? new ObjectId(),
    type: 'text',
    content: text,
    style
  };
  if (body.textRuns !== undefined && body.textRuns !== '') {
    textElement.runs = readTextRuns(body.textRuns, text);
  } else if (oldText?.content === text && oldText.runs && !hasStyleFields) {
    textElement.runs = oldText.runs;
  }
  const elements = [textElement];
  const image = readMediaElement(body, previous, 'image', alt.trim());
  const drawing = readMediaElement(body, previous, 'drawing', 'Drawing');
  if (image && imagePosition === 'above') elements.unshift(image);
  if (image && imagePosition === 'below') elements.push(image);
  if (drawing) elements.push(drawing);
  return {title, elements};
};

const readMediaElement = (body, previous, type, alt) => {
  const existing = previous.find((element) => element.type === type);
  const supplied = body[type + 'Data'];
  if (supplied === '' || supplied === undefined) {
    if (!existing || body['remove' + type] === 'on') return null;
    return {...existing, alt};
  }

  return {
    _id: existing?._id ?? new ObjectId(),
    type,
    content: mediaContent(supplied, type),
    alt
  };
};

const checkVersion = (submitted) => {
  if (typeof submitted === 'string' && /^[a-f0-9]{24}(?::[0-9]+)?$/.test(submitted)) return submitted;
  const version = typeof submitted === 'string' && /^\d+$/.test(submitted) ? Number(submitted) : submitted;
  if (!Number.isSafeInteger(version) || version < 0) throw pageConflict;
  return version;
};

const getPageForChange = async (collection, filter, submittedRevision) => {
  const revision = checkVersion(submittedRevision);
  const page = await collection.findOne(filter);
  if (!page) throw pageNotFound;
  if (pageRevision(page) !== revision) throw pageConflict;
  return page;
};

const pageRevisionFilter = ({editVersion, restoreId}) => ({
  editVersion: editVersion ?? {$exists: false},
  restoreId: restoreId ?? {$exists: false}
});

const pageDateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});

export const orderJournalPages = (items, pageOrder = []) => {
  const positions = new Map(pageOrder.map((id, index) => [id.toString(), index]));
  const position = (page) => positions.get(pageIdOf(page).toString()) ?? pageOrder.length;
  return [...items].sort((a, b) =>
    position(a) - position(b) ||
    (a.pageNumber ?? 0) - (b.pageNumber ?? 0) ||
    pageIdOf(a).toString().localeCompare(pageIdOf(b).toString())
  );
};

const readJournalPageList = async (journal) => {
  const collection = await pages();
  const items = await collection.find(
    activePagesFilter(journal),
    {projection: {pageId: 1, title: 1, pageNumber: 1, createdAt: 1, elements: {$elemMatch: {type: 'text'}}}}
  ).toArray();
  return orderJournalPages(items, journal.pageOrder).map((page) => {
    const {title, pageNumber, createdAt, elements} = page;
    const text = elements?.[0]?.content;
    const preview = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
    const characters = [...preview];
    return {
      _id: pageIdOf(page).toString(),
      title,
      pageNumber,
      createdAtLabel: createdAt instanceof Date ? pageDateFormat.format(createdAt) : '',
      preview: characters.length > 160 ? characters.slice(0, 160).join('') + '…' : preview
    };
  });
};

export const listJournalPages = async (journalId) =>
  withPageChanges(journalId, async () => readJournalPageList(await getPageJournal(journalId)));

export const saveJournalPageOrder = async (journal, original, desired, version) => {
  const validOrder = (value) => typeof value === 'string' && /^(?:[a-f0-9]{24})(?:,[a-f0-9]{24})*$/i.test(value);
  if (!validOrder(original) || !validOrder(desired)) throw 'Choose a valid page order.';

  return withPageChanges(journal._id, async () => {
    const currentJournal = await getPageJournal(journal._id);
    const submitted = desired.split(',');
    const current = await readJournalPageList(currentJournal);
    const currentIds = new Set(current.map((page) => page._id));
    if (current.map((page) => page._id).join(',') !== original ||
        String(currentJournal.pageOrderVersion ?? 0) !== version) throw pageOrderConflict;
    if (submitted.length !== currentIds.size || new Set(submitted).size !== currentIds.size ||
        !submitted.every((id) => currentIds.has(id))) throw 'The new order must include each page once.';
    if (original === desired) return;

    const collection = await journals();
    const result = await collection.updateOne(
      {
        _id: currentJournal._id, deletedAt: null, pageSet: currentJournal.pageSet ?? null,
        pageOrderVersion: currentJournal.pageOrderVersion ?? {$exists: false}
      },
      {$set: {pageOrder: submitted}, $inc: {pageOrderVersion: 1}}
    );
    if (!result.matchedCount) throw pageOrderConflict;
  });
};

export const getJournalPage = async (journalId, pageId) => withPageChanges(journalId, async () => {
  const journal = await getPageJournal(journalId, pageNotFound);
  const collection = await pages();
  const page = await collection.findOne(pageFilter(journal, pageId));
  if (!page) throw pageNotFound;
  return withStringIds(page);
});

export const createJournalPage = async (journalId, body) => {
  const fields = readPageFields(body);
  return withPageChanges(journalId, async () => {
    const current = await getPageJournal(journalId);
    const collection = await pages();
    const journalCollection = await journals();

    // Use the highest existing number when a journal predates the page counter.
    const latest = await collection.find(activePagesFilter(current), {projection: {pageNumber: 1}})
      .sort({pageNumber: -1}).limit(1).next();
    const journal = await journalCollection.findOneAndUpdate(
      {_id: current._id, deletedAt: null, pageSet: current.pageSet ?? null},
      [{$set: {lastPageNumber: {$add: [{$max: [{$ifNull: ['$lastPageNumber', 0]}, latest?.pageNumber ?? 0]}, 1]}}}],
      {returnDocument: 'after', projection: {lastPageNumber: 1}}
    );
    if (!journal) throw 'Journal not found';

    const now = new Date();
    const page = {
      _id: new ObjectId(), journalId: current._id, pageNumber: journal.lastPageNumber,
      tags: [], ...fields, editVersion: 0, createdAt: now, updatedAt: now
    };
    if (current.pageSet) {
      page.pageSet = current.pageSet;
      page.pageId = page._id;
    }
    const result = await collection.insertOne(page);
    if (!result.acknowledged) throw new Error('Could not save page');
    return withStringIds(page);
  });
};

export const updateJournalPage = async (journalId, pageId, body) => withPageChanges(journalId, async () => {
  const journal = await getPageJournal(journalId, pageNotFound);
  const filter = pageFilter(journal, pageId);
  const collection = await pages();
  const current = await getPageForChange(collection, filter, body.editVersion);
  const changes = {...readPageFields(body, current.elements), updatedAt: new Date()};
  // Pages saved with the earlier local patch stored the revision as a string.
  if (typeof current.editVersion === 'string') {
    changes.restoreId = current.editVersion;
    changes.editVersion = 1;
  } else {
    changes.editVersion = (current.editVersion ?? 0) + 1;
  }

  const page = await collection.findOneAndUpdate(
    {...filter, ...pageRevisionFilter(current)},
    {$set: changes},
    {returnDocument: 'after'}
  );
  if (!page) throw pageConflict;
  return withStringIds(page);
});

export const deleteJournalPage = async (journalId, pageId, submittedVersion) => withPageChanges(journalId, async () => {
  const journal = await getPageJournal(journalId, pageNotFound);
  const filter = pageFilter(journal, pageId);
  const collection = await pages();
  const current = await getPageForChange(collection, filter, submittedVersion);
  const result = await collection.deleteOne({...filter, ...pageRevisionFilter(current)});
  if (!result.acknowledged) throw new Error('Could not delete page');
  if (result.deletedCount === 0) {
    if (await collection.findOne(filter, {projection: {_id: 1}})) throw pageConflict;
    throw pageNotFound;
  }
});
