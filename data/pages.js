import {ObjectId} from 'mongodb';
import {journals, pages} from '../config/mongoCollections.js';
import {checkId, checkString} from '../helpers.js';

export const pageFonts = ['Georgia', 'Arial', 'Verdana', 'Courier New'];
export const pageFontSizes = [14, 16, 18, 22, 28, 36];
export const maxPageMediaBytes = 256 * 1024;
export const pageConflict = 'This page changed since you opened it. Open the latest page before saving or deleting.';
export const pageNotFound = 'Page not found';

const pngHeader = Buffer.from('89504e470d0a1a0a', 'hex');
const jpegHeader = Buffer.from('ffd8ff', 'hex');

const pageFilter = (journalId, pageId) => ({
  journalId: new ObjectId(checkId(journalId, 'journal id')),
  _id: new ObjectId(checkId(pageId, 'page id'))
});

const pageRevision = ({editVersion = 0, restoreId}) =>
  restoreId ? `${restoreId}:${editVersion}` : editVersion;

const withStringIds = (page) => ({
  ...page,
  _id: page._id.toString(),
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
  const text = body.text;
  if (typeof text !== 'string' || text.length > 12000) {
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
  const textElement = {
    _id: oldText?._id ?? new ObjectId(),
    type: 'text',
    content: text,
    style: {fontFamily, fontSize, color, bold: body.bold === 'on', italic: body.italic === 'on'}
  };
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

const pageDateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium'});

export const listJournalPages = async (journalId) => {
  const collection = await pages();
  const items = await collection.find(
    {journalId: new ObjectId(checkId(journalId, 'journal id'))},
    {projection: {title: 1, pageNumber: 1, createdAt: 1, elements: {$elemMatch: {type: 'text'}}}}
  ).sort({pageNumber: 1, _id: 1}).toArray();
  return items.map(({_id, title, pageNumber, createdAt, elements}) => {
    const text = elements?.[0]?.content;
    const preview = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
    const characters = [...preview];
    return {
      _id: _id.toString(),
      title,
      pageNumber,
      createdAtLabel: createdAt instanceof Date ? pageDateFormat.format(createdAt) : '',
      preview: characters.length > 160 ? characters.slice(0, 160).join('') + '…' : preview
    };
  });
};

export const getJournalPage = async (journalId, pageId) => {
  const collection = await pages();
  const page = await collection.findOne(pageFilter(journalId, pageId));
  if (!page) throw pageNotFound;
  return withStringIds(page);
};

export const createJournalPage = async (journalId, body) => {
  const fields = readPageFields(body);
  const parentId = new ObjectId(checkId(journalId, 'journal id'));
  const collection = await pages();
  const journalCollection = await journals();

  // use the highest existing number when a journal predates the page counter
  const latest = await collection.find({journalId: parentId}, {projection: {pageNumber: 1}})
    .sort({pageNumber: -1}).limit(1).next();
  const journal = await journalCollection.findOneAndUpdate(
    {_id: parentId, deletedAt: null},
    [{$set: {lastPageNumber: {$add: [{$max: [{$ifNull: ['$lastPageNumber', 0]}, latest?.pageNumber ?? 0]}, 1]}}}],
    {returnDocument: 'after', projection: {lastPageNumber: 1}}
  );
  if (!journal) throw 'Journal not found';

  const now = new Date();
  const page = {
    journalId: parentId,
    pageNumber: journal.lastPageNumber,
    tags: [],
    ...fields,
    editVersion: 0,
    createdAt: now,
    updatedAt: now
  };
  const result = await collection.insertOne(page);
  if (!result.acknowledged) throw new Error('Could not save page');
  return withStringIds({...page, _id: result.insertedId});
};

export const updateJournalPage = async (journalId, pageId, body) => {
  const filter = pageFilter(journalId, pageId);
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
};

export const deleteJournalPage = async (journalId, pageId, submittedVersion) => {
  const filter = pageFilter(journalId, pageId);
  const collection = await pages();
  const current = await getPageForChange(collection, filter, submittedVersion);
  const result = await collection.deleteOne({...filter, ...pageRevisionFilter(current)});
  if (!result.acknowledged) throw new Error('Could not delete page');
  if (result.deletedCount === 0) {
    if (await collection.findOne(filter, {projection: {_id: 1}})) throw pageConflict;
    throw pageNotFound;
  }
};
