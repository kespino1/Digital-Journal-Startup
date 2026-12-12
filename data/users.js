import {users} from '../config/mongoCollections.js';
import {ObjectId} from 'mongodb';
import bcrypt from 'bcrypt';
import {checkId, checkUsername, checkPassword} from '../helpers.js';

const saltRounds = 12;

const caseInsensitive = {locale: 'en', strength: 2};

export const createUser = async (username, password) => {
  username = checkUsername(username);
  password = checkPassword(password);

  const userCollection = await users();
  await userCollection.createIndex(
    {username: 1},
    {unique: true, collation: caseInsensitive}
  );
  const existingUser = await userCollection.findOne(
    {username: username},
    {collation: caseInsensitive}
  );
  if (existingUser) throw 'There is already a user with that username';

  const hashedPassword = await bcrypt.hash(password, saltRounds);
  const newUser = {
    username: username,
    hashedPassword: hashedPassword,
    journalArray: []
  };

  let insertInfo;
  try {
    insertInfo = await userCollection.insertOne(newUser);
  } catch (e) {
    if (e.code === 11000) throw 'There is already a user with that username';
    throw e;
  }
  if (!insertInfo.acknowledged || !insertInfo.insertedId) throw 'Could not add user';

  return {registrationCompleted: true};
};

export const signInUser = async (username, password) => {
  username = checkUsername(username);
  password = checkPassword(password);

  const userCollection = await users();
  const user = await userCollection.findOne(
    {username: username},
    {collation: caseInsensitive}
  );
  if (!user) throw 'Either the username or password is invalid';

  const passwordMatches = await bcrypt.compare(password, user.hashedPassword);
  if (!passwordMatches) throw 'Either the username or password is invalid';

  return {_id: user._id.toString(), username: user.username};
};

export const getUserById = async (id) => {
  id = checkId(id, 'user id');

  const userCollection = await users();
  const user = await userCollection.findOne(
    {_id: new ObjectId(id)},
    {projection: {hashedPassword: 0}}
  );
  if (!user) throw 'No user with that id';

  user._id = user._id.toString();
  return user;
};

export const updatePassword = async (id, currentPassword, newPassword) => {
  id = checkId(id, 'user id');
  currentPassword = checkPassword(currentPassword, 'current password');
  newPassword = checkPassword(newPassword, 'new password');
  if (currentPassword === newPassword) throw 'New password must be different from the current password';

  const userCollection = await users();
  const user = await userCollection.findOne({_id: new ObjectId(id)});
  if (!user) throw 'No user with that id';

  const passwordMatches = await bcrypt.compare(currentPassword, user.hashedPassword);
  if (!passwordMatches) throw 'Current password is incorrect';

  const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
  const updateInfo = await userCollection.updateOne(
    {_id: new ObjectId(id), hashedPassword: user.hashedPassword},
    {$set: {hashedPassword: hashedPassword}}
  );
  if (!updateInfo.acknowledged) throw 'Could not update password';
  if (updateInfo.matchedCount === 0) throw 'Your password was just changed by another request. Please try again';

  return {passwordUpdated: true};
};
