import {ObjectId} from 'mongodb';
import {shareLinks, journals, users} from '../config/mongoCollections.js';
import {checkId, checkString, checkUsername} from '../helpers.js';

const usernameMatches = (username) => ({
  $expr: {$eq: [{$toLower: '$username'}, checkUsername(username).toLowerCase()]}
});

export const addUserPermission = async (journalId, username, perm) => {
  checkId(journalId);
  username = checkUsername(username, 'username');
  checkString(perm, 'perm');
  
  //check if username exists
  const usersCollection = await users();
  const user = await usersCollection.findOne(usernameMatches(username));
  if (!user) throw `Invalid username: ${username}`;

  //check if journal exists
  const journalsCollection = await journals();
  const journal = await journalsCollection.findOne({_id: new ObjectId(journalId)});
  if (!journal) throw `Journal with ID ${journalId} does not exist`;
  
  const shareLinkCollection = await shareLinks();
  const existingShareLink = await shareLinkCollection.findOne({
    journalId: new ObjectId(journalId),
    ...usernameMatches(user.username)
  });
  if (existingShareLink) throw `Permission already exists for user ${username} on journal ${journalId}`;

  const newShareLink = {
    journalId: new ObjectId(journalId),
    username: user.username,
    permission: perm
  };

  const insertInfo = await shareLinkCollection.insertOne(newShareLink);
  if (!insertInfo.acknowledged || !insertInfo.insertedId) throw 'Could not create share link';

  return await shareLinkCollection.findOne({_id: insertInfo.insertedId});
};

export const grantJournalEditing = async (journalId, username, ownerUsername) => {
  const journalObjectId = new ObjectId(checkId(journalId, 'journal id'));
  const requestedName = checkUsername(
    typeof username === 'string' ? username.trim().replace(/^@/, '') : username
  );
  if (requestedName.toLowerCase() === ownerUsername.toLowerCase()) {
    throw 'You already own this journal.';
  }

  const usersCollection = await users();
  const user = await usersCollection.findOne(usernameMatches(requestedName));
  if (!user) throw 'That username could not be found.';

  const collection = await shareLinks();
  const existing = await collection.updateMany(
    {journalId: journalObjectId, ...usernameMatches(user.username)},
    {$set: {permission: 'edit'}}
  );
  if (existing.matchedCount) return;

  // concurrent grants for this journal and account use the same record
  await collection.updateOne(
    {_id: `${journalObjectId}:${user._id}`},
    {$set: {journalId: journalObjectId, username: user.username, permission: 'edit'}},
    {upsert: true}
  );
};

export const getUserPermission = async (journalId, username) => {
  checkId(journalId);
  username = checkUsername(username, 'username');

  //check if username exists
  const usersCollection = await users();
  const user = await usersCollection.findOne(usernameMatches(username));
  if (!user) throw `User with username ${username} does not exist`;

  //check if journal exists
  const journalsCollection = await journals();
  const journal = await journalsCollection.findOne({_id: new ObjectId(journalId)});
  if (!journal) throw `Journal with ID ${journalId} does not exist`;

  const shareLinkCollection = await shareLinks();
  const shareLink = await shareLinkCollection.findOne({
    journalId: new ObjectId(journalId),
    ...usernameMatches(user.username)
  });

  if (!shareLink) throw `No permission found for user ${username} on journal ${journalId}`;
  return shareLink;
};

export const getAllJournalPermissions = async (journalId) => {
  checkId(journalId);

  const journalsCollection = await journals();
  const journal = await journalsCollection.findOne({_id: new ObjectId(journalId)});
  if (!journal) throw `Journal with ID ${journalId} does not exist`;

  const shareLinkCollection = await shareLinks();
  const shareLinksForJournal = await shareLinkCollection.find(
    {journalId: new ObjectId(journalId)},
    {projection: {_id: 0, username: 1, permission: 1}}
  ).toArray();
  return shareLinksForJournal;
};

export const updateUserPermission = async (journalId, username, perm) => {
    checkId(journalId);
    username = checkUsername(username, 'username');
    checkString(perm, 'permission');

    //check if username exists
    const usersCollection = await users();
    const user = await usersCollection.findOne(usernameMatches(username));
    if (!user) throw `User with username ${username} does not exist`;

    //check if journal exists
    const journalsCollection = await journals();
    const journal = await journalsCollection.findOne({_id: new ObjectId(journalId)});
    if (!journal) throw `Journal with ID ${journalId} does not exist`;

    const shareLinkCollection = await shareLinks();
    const updateInfo = await shareLinkCollection.updateMany(
      {
        journalId: new ObjectId(journalId),
        ...usernameMatches(user.username)
      },
      {$set: {permission: perm}}
    );

    if (updateInfo.matchedCount === 0) throw `No permission found for user ${username} on journal ${journalId}`;
};

export const removeUserPermission = async (journalId, username) => {
  checkId(journalId);
  username = checkUsername(username, 'username');

  //check if username exists
  const usersCollection = await users();
  const user = await usersCollection.findOne(usernameMatches(username));
  if (!user) throw `User with username ${username} does not exist`;

  //check if journal exists
  const journalsCollection = await journals();
  const journal = await journalsCollection.findOne({_id: new ObjectId(journalId)});
  if (!journal) throw `Journal with ID ${journalId} does not exist`;

  const shareLinkCollection = await shareLinks();
  const deletionInfo = await shareLinkCollection.deleteMany({
    journalId: new ObjectId(journalId),
    ...usernameMatches(user.username)
  });
  if (deletionInfo.deletedCount === 0) throw `Could not remove permission for user ${username} on journal ${journalId}`;
};

