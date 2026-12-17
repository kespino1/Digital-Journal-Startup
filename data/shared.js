import {ObjectId} from 'mongodb';
import {journals, shareLinks, users} from '../config/mongoCollections.js';
import {listOwnedJournals} from './journals.js';
import {getAllJournalPermissions} from './shareLink.js';

export const getSharedDashboard = async (user) => {
  const collection = await journals();
  const links = await shareLinks();
  const accounts = await users();
  const permissions = await links.find({
    $expr: {$eq: [{$toLower: '$username'}, user.username.toLowerCase()]},
    permission: {$in: ['view', 'edit']}
  }).toArray();
  const incoming = await collection.find({
    _id: {$in: permissions.map(link => link.journalId)},
    userId: {$ne: new ObjectId(user._id)}, deletedAt: null
  }).sort({_id: -1}).toArray();
  const sharedWithYou = await Promise.all(incoming.map(async journal => {
    const owner = await accounts.findOne({_id: journal.userId}, {projection: {username: 1}});
    return {
      _id: journal._id.toString(), title: journal.title ?? journal.name,
      description: journal.description, owner: owner?.username ?? 'Unknown user',
      canEdit: permissions.some(link => link.journalId.equals(journal._id) && link.permission === 'edit')
    };
  }));
  // reuse the existing ownership and sharing helpers
  const owned = await listOwnedJournals(user._id);
  const sharedByYou = await Promise.all(owned.map(async journal => ({
    ...journal,
    collaborators: (await getAllJournalPermissions(journal._id)).map(link => ({
      username: link.username, canEdit: link.permission === 'edit'
    }))
  })));
  return {sharedWithYou, sharedByYou: sharedByYou.filter(journal => journal.collaborators.length)};
};
