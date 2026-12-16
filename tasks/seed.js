import {dbConnection, closeConnection} from '../config/mongoConnection.js';
import * as users from '../data/users.js';
import * as journals from '../data/journals.js';
import * as pages from '../data/pages.js';
import * as shareLinks from '../data/shareLink.js';
import * as journalVersions from '../data/journalVersions.js';

const seed = async () => {
  const db = await dbConnection();
  await db.dropDatabase();

  const password = 'Password1!';
  const createTestUser = async (username) => {
    await users.createUser(username, password);
    return users.signInUser(username, password);
  };

  const owner = await createTestUser('demoOwner');
  const editor = await createTestUser('demoEditor');
  const viewer = await createTestUser('demoViewer');
  const viewer2 = await createTestUser('demoViewer2');

  const privateJournal = await journals.createJournal(
    owner._id,
    'Diary',
    'A private journal shared with view-only test accounts.',
    'private',
    'reflection, writing',
    new Date('2025-12-01T08:00:00.000Z')
  );

  const publicJournal = await journals.createJournal(
    owner._id,
    'School Notes',
    'A public journal with sample comments and version history.',
    'public',
    'school, notes',
    new Date('2026-01-15T08:00:00.000Z')
  );

  const emptyJournal = await journals.createJournal(
    owner._id,
    'Empty Draft Journal',
    'An empty journal for testing a journal with no pages or versions.',
    'private',
    'draft',
    new Date('2026-02-20T08:00:00.000Z')
  );

  const editorJournal = await journals.createJournal(
    editor._id,
    'Editor Test Journal',
    'A separate journal owned by the editor account.',
    'private',
    'personal',
    new Date('2026-04-10T08:00:00.000Z')
  );

  const filterJournal = await journals.createJournal(
    owner._id,
    'School Journal',
    'A separate journal for testing filtering by tags.',
    'private',
    'filter, draft',
    new Date('2025-04-10T08:00:00.000Z')
  );

  const travelNotes = await journals.createJournal(
    owner._id,
    'Travel Notes',
    'A journal for traveling.',
    'private',
    'travel',
    new Date('2023-02-10T08:00:00.000Z')
  );

  const weekendPlans = await journals.createJournal(
    owner._id,
    'Weekend Plans',
    'A journal for weekend plans.',
    'private',
    'plans',
    new Date('2023-02-10T08:00:00.000Z')
  );

  await shareLinks.addUserPermission(privateJournal._id, editor.username, 'edit');
  await shareLinks.addUserPermission(privateJournal._id, viewer.username, 'view');
  await shareLinks.addUserPermission(publicJournal._id, editor.username, 'edit');

  const createPage = (journal, title, text) => pages.createJournalPage(journal._id, {
    title,
    text,
    fontFamily: 'Georgia',
    fontSize: 18,
    color: '#1f2937',
    imagePosition: 'below',
    imageAlt: ''
  });

  const firstPrivatePage = await createPage(
    privateJournal,
    'December 1st',
    'The first journal entry.'
  );
  await createPage(
    privateJournal,
    'December 2nd',
    'The second diary entry.'
  );
  await journalVersions.addJournalVersion(privateJournal._id);

  await pages.updateJournalPage(privateJournal._id, firstPrivatePage._id, {
    title: 'December 1st',
    text: 'The first journal entry.',
    editVersion: firstPrivatePage.editVersion,
    fontFamily: 'Georgia',
    fontSize: 18,
    color: '#1f2937',
    imagePosition: 'below',
    imageAlt: ''
  });
  await journals.updateJournal(owner._id, privateJournal._id, {
    description: 'My diary is shared with edit and view test accounts.',
    editVersion: privateJournal.editVersion
  });
  await journalVersions.addJournalVersion(privateJournal._id);

  await createPage(
    publicJournal,
    'CS Notes',
    'CS class notes.'
  );
  await createPage(
    publicJournal,
    'Cybersecurity Notes',
    'Cybersecurity class notes.'
  );
  await createPage(
    weekendPlans,
    'Saturday Plans',
    'Travel to the city!'
  );
  await pages.createJournalPage(editorJournal._id, {
    title: 'Editor-owned journal',
    text: 'The editor test account journal.',
    fontFamily: 'Arial',
    fontSize: 16,
    color: '#1f2937',
    imagePosition: 'below',
    imageAlt: ''
  });

  await journals.addComment(viewer2._id, publicJournal._id, 'These notes are helpful.');
  await journals.addComment(editor._id, publicJournal._id, 'Yay, thank you for sharing your notes!');
  await journalVersions.addJournalVersion(publicJournal._id);

  const deletedJournal = await journals.createJournal(
    owner._id,
    'Deleted Test Journal',
    'This journal is deleted to test the deleted journal functionality.',
    'private',
    'archived',
    new Date('2026-05-05T08:00:00.000Z')
  );
  await journals.deleteJournal(owner._id, deletedJournal._id);

  console.log('Done seeding database');
};

await seed();
await closeConnection();
