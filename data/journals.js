import {ObjectId} from 'mongodb';
import {journals, shareLinks} from '../config/mongoCollections.js';
import {checkId, checkString, checkUsername} from '../helpers.js';
import {getUserById} from './users.js';

const usernameMatches = (username) => ({
  $expr: {$eq: [{$toLower: '$username'}, checkUsername(username).toLowerCase()]}
});

const checkDescription = (description) => {
  if (typeof description !== 'string') throw 'description must be a string';
  return description.trim();
};

const checkPrivacy = (privacy) => {
  privacy = checkString(privacy, 'privacy').toLowerCase();
  if (privacy !== 'private' && privacy !== 'public') {
    throw 'Privacy must be private or public';
  }
  return privacy;
};

const activeJournalsOwnedBy = (userId) => ({
  userId: new ObjectId(checkId(userId, 'user id')),
  deletedAt: null
});

const ownedJournalFilter = (userId, journalId) => ({
  ...activeJournalsOwnedBy(userId),
  _id: new ObjectId(checkId(journalId, 'journal id'))
});

export const duplicateTitle = 'You already have a journal with that title';
const journalTitleKey = (title) => title.trim().toLowerCase().normalize('NFC');
export const journalCommentsClosed = 'Comments are closed for this journal.';
export const journalEditConflict = 'This edit form is out of date. Copy any changes you want to keep before opening the latest version.';

export const getAvailableTitleKey = async (collection, ownerFilter, title, journalId) => {
  const titleKey = journalTitleKey(title);
  // Leave older records untouched, even if they already have duplicate titles.
  await collection.createIndex({userId: 1, titleKey: 1}, {
    unique: true,
    partialFilterExpression: {titleKey: {$type: 'string'}, deletedAt: null}
  });

  const titleFilter = {...ownerFilter};
  if (journalId) titleFilter._id = {$ne: journalId};
  const existingTitles = await collection.find(titleFilter, {projection: {title: 1, name: 1}}).toArray();
  const alreadyUsed = existingTitles.some((journal) => {
    const storedTitle = journal.title ?? journal.name;
    return typeof storedTitle === 'string' && journalTitleKey(storedTitle) === titleKey;
  });
  if (alreadyUsed) throw duplicateTitle;

  return titleKey;
};

const commentDateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeStyle: 'short'});

const journalComments = (comments = {}) => {
  const items = Array.isArray(comments) ? comments : Object.values(comments ?? {});
  return items.map((comment) => ({
    ...comment,
    postedAt: comment.createdAt instanceof Date ? commentDateFormat.format(comment.createdAt) : comment.createdAt
  }));
};

const withStringIds = (journal) => {
  const createdAt = journal.createdAt instanceof Date && !Number.isNaN(journal.createdAt.getTime())
    ? journal.createdAt
    : journal._id.getTimestamp();

  return {
    ...journal,
    _id: journal._id.toString(),
    userId: journal.userId.toString(),
    title: journal.title ?? journal.name,
    privacy: journal.privacy ?? 'private',
    allowComments: journal.allowComments !== false,
    editVersion: journal.editVersion ?? 0,
    createdAt,
    createdAtLabel: journalDateFormat.format(createdAt),
    tags: (journal.tags ?? []).map((tag) => ({
      ...tag,
      name: typeof tag.name === 'string' ? normalizeTagName(tag.name) : tag.name,
      _id: tag._id.toString(),
      userId: tag.userId.toString()
    })),
    comments: journalComments(journal.comments)
  };
};

export const createJournal = async (
  userId, title, description = '', privacy = 'private', tagInput = '', createdAt = new Date()
) => {
  userId = checkId(userId, 'user id');
  title = checkString(title, 'journal title');
  description = checkDescription(description);
  privacy = checkPrivacy(privacy);
  if (!(createdAt instanceof Date) || Number.isNaN(createdAt.getTime())) {
    throw 'Creation date must be a valid date';
  }

  const user = await getUserById(userId);

  const journalCollection = await journals();
  const ownerFilter = activeJournalsOwnedBy(userId);
  const journal = {
    ...ownerFilter,
    title,
    titleKey: await getAvailableTitleKey(journalCollection, ownerFilter, title),
    description,
    privacy,
    allowComments: true,
    createdAt,
    editVersion: 0,
    tags: buildJournalTags(tagInput, userId),
    journalPages: [],
    journalMembers: [],
    comments: []
  };

  let insertResult;
  try {
    insertResult = await journalCollection.insertOne(journal);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.titleKey === 1) throw duplicateTitle;
    throw error;
  }
  const {acknowledged, insertedId} = insertResult;
  if (!acknowledged || !insertedId) throw 'Could not add journal';

  return withStringIds({...journal, _id: insertedId});

};

export const listOwnedJournals = async (userId) => {
  const filter = activeJournalsOwnedBy(userId);
  const journalCollection = await journals();
  const ownedJournals = await journalCollection.find(filter).sort({_id: -1}).toArray();
  return ownedJournals.map(withStringIds);
};

export const getOwnedJournal = async (userId, journalId) => {
  const filter = ownedJournalFilter(userId, journalId);
  const journalCollection = await journals();
  const journal = await journalCollection.findOne(filter);
  if (!journal) throw 'Journal not found';

  return withStringIds(journal);

};

export const getEditableJournal = async (userId, journalId, username) => {
  const filter = ownedJournalFilter(userId, journalId);
  const journalCollection = await journals();
  const journal = await journalCollection.findOne({
    _id: filter._id,
    deletedAt: null
  });
  if (!journal) throw 'Journal not found';

  if (!journal.userId.equals(filter.userId)) {
    const shareLinkCollection = await shareLinks();
    const shareLink = await shareLinkCollection.findOne({
      journalId: filter._id,
      ...usernameMatches(username),
      permission: 'edit'
    });
    if (!shareLink) throw 'Journal not found';
  }

  return withStringIds(journal);
};

export const getReadableJournal = async (userId, journalId, username) => {
  const ownerFilter = ownedJournalFilter(userId, journalId);
  const journalCollection = await journals();
  const journal = await journalCollection.findOne({_id: ownerFilter._id, deletedAt: null});
  if (!journal) throw 'Journal not found';

  const isOwner = journal.userId.equals(ownerFilter.userId);
  if (!isOwner && journal.privacy !== 'public') {
    const shareLinkCollection = await shareLinks();
    const shareLink = await shareLinkCollection.findOne({
      journalId: ownerFilter._id,
      ...usernameMatches(username)
    });
    if (!shareLink) throw 'Journal not found';
  }

  return withStringIds(journal);
};

// older journals stored comments in an object keyed by comment id
const storedComments = {
  $cond: [
    {$isArray: '$comments'},
    '$comments',
    {$map: {input: {$objectToArray: {$ifNull: ['$comments', {}]}}, as: 'entry', in: '$$entry.v'}}
  ]
};

export const addComment = async (userId, journalId, text) => {
  const ownerFilter = ownedJournalFilter(userId, journalId);
  text = checkString(text, 'comment');
  const author = await getUserById(userId);
  const comment = {_id: new ObjectId(), authorId: ownerFilter.userId, author: author.username, text, createdAt: new Date()};

  const journalCollection = await journals();
  const journal = await journalCollection.findOneAndUpdate(
    {
      _id: ownerFilter._id,
      userId: {$ne: ownerFilter.userId},
      privacy: 'public',
      allowComments: {$ne: false},
      deletedAt: null
    },
    [{$set: {comments: {$concatArrays: [storedComments, {$literal: [comment]}]}}}],
    {returnDocument: 'after'}
  );
  if (!journal) throw 'Journal not found';

  return withStringIds(journal);
};

export const deleteJournalComment = async (userId, journalId, commentId) => {
  const ownerFilter = ownedJournalFilter(userId, journalId);
  const id = new ObjectId(checkId(commentId, 'comment id'));
  const matchesComment = {$in: ['$$comment._id', [id, id.toHexString()]]};
  const commentList = (cond) => ({$filter: {input: storedComments, as: 'comment', cond}});
  const collection = await journals();
  const result = await collection.updateOne(
    {
      ...ownerFilter,
      privacy: 'public',
      $expr: {$gt: [{$size: commentList(matchesComment)}, 0]}
    },
    [{$set: {comments: commentList({$not: [matchesComment]})}}]
  );
  if (!result.acknowledged) throw new Error('Could not delete comment');
  if (result.matchedCount === 0) throw 'Comment not found';
};

export const updateJournal = async (userId, journalId, details) => {
  const filter = ownedJournalFilter(userId, journalId);

  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    throw 'Journal details must be an object';
  }

  const submittedVersion = details.editVersion;
  const editVersion = typeof submittedVersion === 'string' && /^\d+$/.test(submittedVersion)
    ? Number(submittedVersion)
    : submittedVersion;
  if (!Number.isSafeInteger(editVersion) || editVersion < 0) throw journalEditConflict;

  const changes = {};
  if (details.title !== undefined) changes.title = checkString(details.title, 'journal title');
  if (details.description !== undefined) changes.description = checkDescription(details.description);
  if (details.privacy !== undefined) changes.privacy = checkPrivacy(details.privacy);

  const hasTagInput = details.tags !== undefined;
  const commentsPrivacy = details.commentsPrivacy;
  if (commentsPrivacy !== undefined && !['public', 'private'].includes(commentsPrivacy)) {
    throw 'Comments must be public or private';
  }

  if (Object.keys(changes).length === 0 && !hasTagInput && commentsPrivacy === undefined) {
    throw 'Supply a title, description, visibility, comments setting, or tags to update';
  }

  const journalCollection = await journals();
  const current = await journalCollection.findOne(filter);
  if (!current) throw 'Journal not found';
  if ((current.editVersion ?? 0) !== editVersion) throw journalEditConflict;

  if (commentsPrivacy !== undefined && (changes.privacy ?? current.privacy) === 'public') {
    changes.allowComments = commentsPrivacy === 'public';
  }
  
  if (hasTagInput) {
    changes.tags = buildJournalTags(details.tags, userId, current.tags);
  }

  if (changes.title !== undefined) {
    if (changes.title === (current.title ?? current.name)) {
      delete changes.title;
    } else {
      changes.titleKey = await getAvailableTitleKey(
        journalCollection, activeJournalsOwnedBy(userId), changes.title, filter._id
      );
    }
  }

  if (Object.keys(changes).length === 0) return withStringIds(current);

  const versionFilter = current.editVersion === undefined ? {$exists: false} : editVersion;
  let journal;
  try {
    journal = await journalCollection.findOneAndUpdate(
      {...filter, editVersion: versionFilter},
      {$set: changes, $inc: {editVersion: 1}},
      {returnDocument: 'after'}
    );
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.titleKey === 1) throw duplicateTitle;
    throw error;
  }
  if (!journal) {
    const stillExists = await journalCollection.findOne(filter, {projection: {_id: 1}});
    if (stillExists) throw journalEditConflict;
    throw 'Journal not found';
  }

  return withStringIds(journal);
};

export const deleteJournal = async (userId, journalId) => {
  const filter = ownedJournalFilter(userId, journalId);
  const journalCollection = await journals();
  // Keep the parent record for pages and shares until their deletion rules are wired up.
  const result = await journalCollection.updateOne(filter, {$set: {deletedAt: new Date()}});
  if (!result.acknowledged) throw 'Could not delete journal';
  if (result.matchedCount === 0) throw 'Journal not found';

  return {deleted: true};
};

const journalDateFormat = new Intl.DateTimeFormat('en-US', {dateStyle: 'medium', timeZone: 'UTC'});

const normalizeTagName = (name) => name.trim().normalize('NFC').toLowerCase();

/*
input: tags to be created, separated by commas
userId: self-explanatory
existingTags: self-explanatory

return: tag object
*/
const buildJournalTags = (input, userId, existingTags = []) => {
  if (typeof input !== 'string') throw 'Tags must be comma-separated text';
  
  const oldTags = [].concat(existingTags ?? []);

  //normalized existing tags
  const existingNormalized = new Map(oldTags
      .filter((tag) => typeof tag.name === 'string')
      .map((tag) => [normalizeTagName(tag.name), tag])
  );

  //normalized input tags
  const names = input.split(',')
    .map(normalizeTagName)
    .filter(Boolean);

  if (names.length > 20) throw 'A journal can have at most 20 tags';

  const seen = new Set();

  return names.flatMap((name) => {
    if (name.length > 40) throw 'Tag names must be 40 characters or fewer';

    //add unique keys to seen
    if (seen.has(name)) return [];
    seen.add(name);

    // if the key is old, add it, otherwise make a new tag object
    const existing = existingNormalized.get(name);
    return [existing ? {...existing, name} : {
      _id: new ObjectId(),
      userId: new ObjectId(checkId(userId, 'user id')),
      name,
      color: null,
      createdAt: new Date()
    }];
  });
}
