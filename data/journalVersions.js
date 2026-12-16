import {ObjectId} from 'mongodb';
import {journalVersions, journals, pages} from '../config/mongoCollections.js';
import {checkId} from '../helpers.js';
import {getEditableJournal} from './journals.js';

export const addJournalVersion = async (journalId) => {
  const journalObjectId = new ObjectId(checkId(journalId, 'Journal ID'));

  const journalCollection = await journals();
  const pageCollection = await pages();
  const versionCollection = await journalVersions();
  const latestVersion = await versionCollection.find(
    {journalId: journalObjectId},
    {projection: {versionNumber: 1}}
  ).sort({versionNumber: -1}).limit(1).next();
  const journal = await journalCollection.findOneAndUpdate(
    {_id: journalObjectId, deletedAt: null},
    [{$set: {lastVersionNumber: {$add: [
      {$max: [{$ifNull: ['$lastVersionNumber', 0]}, latestVersion?.versionNumber ?? 0]},
      1
    ]}}}],
    {returnDocument: 'after'}
  );
  if (!journal) throw 'Journal not found';

  const {lastVersionNumber: versionNumber, ...snapshotJournal} = journal;
  const journalPages = await pageCollection.find({journalId: journalObjectId}).toArray();

  const version = {
    journalId: journalObjectId,
    versionNumber,
    content: {journal: snapshotJournal, pages: journalPages},
    createdAt: new Date()
  };
  const result = await versionCollection.insertOne(version);
  if (!result.acknowledged || !result.insertedId) throw 'Could not save journal version';

  return versionCollection.findOne({_id: result.insertedId});
};

const savedAtFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short'});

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

export const getJournalVersion = async (journalId, versionId) => {
  const journalObjectId = new ObjectId(checkId(journalId, 'Journal ID'));
  const versionObjectId = new ObjectId(checkId(versionId, 'Version ID'));

  const versionCollection = await journalVersions();
  const version = await versionCollection.findOne({
    _id: versionObjectId,
    journalId: journalObjectId
  });
  if (!version) throw 'Journal version not found';

  return {
    ...version,
    _id: version._id.toString(),
    journalId: version.journalId.toString(),
    createdAtLabel: version.createdAt instanceof Date ? savedAtFormat.format(version.createdAt) : ''
  };
};

export const restoreJournalVersion = async (userId, journalId, versionId, username) => {
  const editableJournal = await getEditableJournal(userId, journalId, username);
  const ownerId = new ObjectId(editableJournal.userId);
  const journalObjectId = new ObjectId(checkId(journalId, 'Journal ID'));
  const journalCollection = await journals();
  const currentJournal = await journalCollection.findOne({
    _id: journalObjectId,
    userId: ownerId,
    deletedAt: null
  });
  if (!currentJournal) throw 'Journal not found';

  const version = await getJournalVersion(journalId, versionId);
  const snapshotJournal = version.content.journal;
  const snapshotPages = version.content.pages;
  if (!snapshotJournal || !Array.isArray(snapshotPages)) {
    throw 'Stored journal version is invalid';
  }

  const pagesToRestore = snapshotPages.map((page) => {
    if (!page || typeof page !== 'object' || Array.isArray(page) || !ObjectId.isValid(page._id)) {
      throw 'Stored journal version contains an invalid page';
    }
    return {
      ...page,
      _id: new ObjectId(page._id.toString()),
      journalId: journalObjectId,
      editVersion: Number.isSafeInteger(page.editVersion) ? page.editVersion : 0,
      restoreId: new ObjectId().toHexString()
    };
  });

  await addJournalVersion(journalId);

  const restoredJournalFields = {...snapshotJournal};
  delete restoredJournalFields._id;
  delete restoredJournalFields.userId;
  delete restoredJournalFields.createdAt;
  delete restoredJournalFields.privacy;
  delete restoredJournalFields.allowComments;
  delete restoredJournalFields.editVersion;
  delete restoredJournalFields.lastVersionNumber;
  delete restoredJournalFields.pageOrderVersion;
  restoredJournalFields.pageOrder = snapshotJournal.pageOrder ?? [];
  delete restoredJournalFields.deletedAt;

  const editVersionFilter = currentJournal.editVersion === undefined ? {$exists: false} : currentJournal.editVersion;
  let updateResult;
  try {
    updateResult = await journalCollection.updateOne(
      {
        _id: journalObjectId,
        userId: ownerId,
        deletedAt: null,
        editVersion: editVersionFilter,
        pageOrderVersion: currentJournal.pageOrderVersion ?? {$exists: false}
      },
      {$set: {...restoredJournalFields, deletedAt: null, updatedAt: new Date()}, $inc: {editVersion: 1, pageOrderVersion: 1}}
    );
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.titleKey === 1) {
      throw 'Another journal already uses this title';
    }
    throw error;
  }
  if (!updateResult.acknowledged) throw new Error('Could not restore journal metadata');
  if (updateResult.matchedCount === 0) throw 'Journal changed while restoring. Please try again.';

  const pageCollection = await pages();
  const deletionResult = await pageCollection.deleteMany({journalId: journalObjectId});
  if (!deletionResult.acknowledged) throw new Error('Could not replace journal pages');
  if (pagesToRestore.length > 0) {
    const insertionResult = await pageCollection.insertMany(pagesToRestore);
    if (!insertionResult.acknowledged) throw new Error('Could not restore journal pages');
  }

  return {restored: true, versionNumber: version.versionNumber};
};

