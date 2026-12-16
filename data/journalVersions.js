import {ObjectId} from 'mongodb';
import {journalVersionPages, journalVersions, journals, pages} from '../config/mongoCollections.js';
import {checkId, checkString} from '../helpers.js';
import {duplicateTitle, getAvailableTitleKey, getEditableJournal} from './journals.js';
import {activePagesFilter, pageIdOf, withPageChanges} from './pages.js';

const savedAtFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short'});

const snapshotDetails = (journal) => ({
  title: journal.title ?? journal.name,
  description: journal.description ?? '',
  tags: journal.tags ?? [],
  pageOrder: journal.pageOrder ?? [],
  privacy: journal.privacy ?? 'private'
});

const snapshotPage = ({_id, pageId, pageSet, ...page}) => ({...page, _id: pageId ?? _id});

const writePageBatches = async (collection, source, mapPage) => {
  let count = 0;
  let batch = [];
  const flush = async () => {
    if (batch.length === 0) return;
    const result = await collection.insertMany(batch);
    if (!result.acknowledged || result.insertedCount !== batch.length) {
      throw new Error('Could not save all journal pages');
    }
    count += result.insertedCount;
    batch = [];
  };

  for await (const page of source) {
    batch.push(mapPage(page));
    if (batch.length === 16) await flush();
  }
  await flush();
  return count;
};

const discardPages = async (collection, filter) => {
  try {
    await collection.deleteMany(filter);
  } catch (error) {
    // Cleanup can leave unused rows, but cannot change the active page set.
    console.warn('Could not clean up unused journal pages', error.message);
  }
};

const saveVersion = async (journalId) => {
  const journalCollection = await journals();
  const pageCollection = await pages();
  const versionCollection = await journalVersions();
  const versionPages = await journalVersionPages();
  await versionPages.createIndex({versionId: 1, 'page._id': 1}, {unique: true});

  const latestVersion = await versionCollection.find(
    {journalId}, {projection: {versionNumber: 1}}
  ).sort({versionNumber: -1}).limit(1).next();
  const journal = await journalCollection.findOneAndUpdate(
    {_id: journalId, deletedAt: null},
    [{$set: {lastVersionNumber: {$add: [
      {$max: [{$ifNull: ['$lastVersionNumber', 0]}, latestVersion?.versionNumber ?? 0]},
      1
    ]}}}],
    {returnDocument: 'after'}
  );
  if (!journal) throw 'Journal not found';

  const versionId = new ObjectId();
  const cursor = pageCollection.find(activePagesFilter(journal)).batchSize(16);
  let pageCount;
  try {
    pageCount = await writePageBatches(versionPages, cursor, (page) => ({
      versionId, page: snapshotPage(page)
    }));
  } catch (error) {
    await discardPages(versionPages, {versionId});
    throw error;
  } finally {
    await cursor.close();
  }

  const version = {
    _id: versionId,
    journalId,
    versionNumber: journal.lastVersionNumber,
    content: {journal: snapshotDetails(journal)},
    pageCount,
    createdAt: new Date()
  };
  // Publish the version only after its complete set of pages exists.
  const result = await versionCollection.insertOne(version);
  if (!result.acknowledged) throw new Error('Could not confirm journal version save');
  return version;
};

export const addJournalVersion = async (journalId) => {
  const id = new ObjectId(checkId(journalId, 'Journal ID'));
  return withPageChanges(id.toString(), () => saveVersion(id));
};

export const getJournalVersions = async (journalId, limit = 0) => {
  const journalObjectId = new ObjectId(checkId(journalId, 'Journal ID'));
  const versionCollection = await journalVersions();
  const versions = await versionCollection.find(
    {journalId: journalObjectId},
    {projection: {journalId: 1, versionNumber: 1, createdAt: 1}}
  ).sort({versionNumber: -1, _id: -1}).limit(limit).toArray();

  return versions.map((version) => ({
    ...version,
    _id: version._id.toString(),
    journalId: version.journalId.toString(),
    createdAtLabel: version.createdAt instanceof Date ? savedAtFormat.format(version.createdAt) : ''
  }));
};

const findVersion = async (journalId, versionId) => {
  const versionCollection = await journalVersions();
  const version = await versionCollection.findOne({
    _id: new ObjectId(checkId(versionId, 'Version ID')),
    journalId: new ObjectId(checkId(journalId, 'Journal ID'))
  });
  if (!version) throw 'Journal version not found';
  if (!version.content?.journal || (!Array.isArray(version.content.pages) &&
      !(Number.isSafeInteger(version.pageCount) && version.pageCount >= 0))) {
    throw 'Stored journal version is invalid';
  }
  return version;
};

const displayVersion = ({_id, journalId, versionNumber, createdAt}) => ({
  _id: _id.toString(), journalId: journalId.toString(), versionNumber, createdAt
});

export const getJournalVersion = async (journalId, versionId) => {
  const version = await findVersion(journalId, versionId);
  const collection = await journalVersionPages();
  const result = version.content.pages ?? await collection.find(
    {versionId: version._id}, {projection: {'page._id': 1, 'page.title': 1, 'page.pageNumber': 1}}
  ).map((row) => row.page).toArray();
  if (version.pageCount !== undefined && result.length !== version.pageCount) {
    throw 'Stored journal version is incomplete';
  }
  return {
    ...displayVersion(version),
    content: {journal: version.content.journal, pages: result}
  };
};

export const getJournalVersionPage = async (journalId, versionId, pageId) => {
  const id = new ObjectId(checkId(pageId, 'Page ID'));
  const version = await findVersion(journalId, versionId);
  const collection = await journalVersionPages();
  const page = Array.isArray(version.content.pages)
    ? version.content.pages.find((entry) => entry._id?.toString() === id.toString())
    : (await collection.findOne({versionId: version._id, 'page._id': id}))?.page;
  if (!page) throw 'Journal page version not found';
  return {version: displayVersion(version), page};
};

export const restoreJournalVersion = async (userId, journalId, versionId, username) =>
  withPageChanges(journalId, async () => {
    const editable = await getEditableJournal(userId, journalId, username);
    const journalObjectId = new ObjectId(checkId(journalId, 'Journal ID'));
    const ownerId = new ObjectId(editable.userId);
    const journalCollection = await journals();
    const current = await journalCollection.findOne({_id: journalObjectId, userId: ownerId, deletedAt: null});
    if (!current) throw 'Journal not found';

    const version = await findVersion(journalId, versionId);
    const details = snapshotDetails(version.content.journal);
    const title = checkString(details.title, 'journal title');
    const titleChanges = {};
    if (title !== (current.title ?? current.name)) {
      try {
        titleChanges.titleKey = await getAvailableTitleKey(
          journalCollection, {userId: ownerId, deletedAt: null}, title, journalObjectId
        );
        titleChanges.title = title;
      } catch (error) {
        if (error === duplicateTitle) throw 'Another journal already uses this title';
        throw error;
      }
    }

    const pageSet = new ObjectId();
    const pageCollection = await pages();
    const versionPages = await journalVersionPages();
    const restoredPageIds = new Set();
    const cursor = Array.isArray(version.content.pages) ? null :
      versionPages.find({versionId: version._id}).batchSize(16).map((row) => row.page);
    try {
      const count = await writePageBatches(pageCollection, cursor ?? version.content.pages, (page) => {
        if (!page || typeof page !== 'object' || !ObjectId.isValid(page._id)) {
          throw 'Stored journal version contains an invalid page';
        }
        const pageId = new ObjectId(page._id.toString());
        if (restoredPageIds.has(pageId.toString())) throw 'Stored journal version contains duplicate pages';
        restoredPageIds.add(pageId.toString());
        return {
          ...page,
          _id: new ObjectId(),
          pageId,
          journalId: journalObjectId,
          pageSet,
          editVersion: Number.isSafeInteger(page.editVersion) ? page.editVersion : 0,
          restoreId: pageSet.toHexString()
        };
      });
      if (version.pageCount !== undefined && count !== version.pageCount) {
        throw 'Stored journal version is incomplete';
      }
      await saveVersion(journalObjectId);
    } catch (error) {
      await discardPages(pageCollection, {journalId: journalObjectId, pageSet});
      throw error;
    } finally {
      await cursor?.close();
    }

    // Activate the complete set and update the restored metadata in one journal write.
    let result;
    try {
      result = await journalCollection.updateOne(
        {
          _id: journalObjectId, userId: ownerId, deletedAt: null, pageSet: current.pageSet ?? null,
          editVersion: current.editVersion ?? {$exists: false},
          pageOrderVersion: current.pageOrderVersion ?? {$exists: false}
        },
        {
          $set: {
            ...titleChanges, description: details.description, tags: details.tags,
            pageOrder: details.pageOrder, pageSet, updatedAt: new Date()
          },
          $inc: {editVersion: 1, pageOrderVersion: 1}
        }
      );
    } catch (error) {
      if (error.code === 11000 && error.keyPattern?.titleKey === 1) {
        await discardPages(pageCollection, {journalId: journalObjectId, pageSet});
        throw 'Another journal already uses this title';
      }
      // If the reply was lost, the new set might already be active.
      const published = await journalCollection.findOne({_id: journalObjectId, pageSet}).catch(() => null);
      if (!published) throw error;
    }
    if (result && !result.acknowledged) throw new Error('Could not confirm journal restore');
    if (result && result.matchedCount === 0) {
      await discardPages(pageCollection, {journalId: journalObjectId, pageSet});
      throw 'Journal changed while restoring. Please try again.';
    }

    await discardPages(pageCollection, activePagesFilter(current));
    return {restored: true, versionNumber: version.versionNumber};
  });
