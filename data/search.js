import {ObjectId} from 'mongodb';
import {pages} from '../config/mongoCollections.js';
import {listOwnedJournals} from './journals.js';

const queryString = (value, label) => {
  if (value === undefined) return '';
  if (typeof value !== 'string') throw `${label} must be text`;
  return value.trim();
};

const parseDate = (value, label) => {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw `${label} must be a valid date`;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw `${label} must be a valid date`;
  }

  return date;
};

const normalizeTagName = (name) => name.trim().normalize('NFC').toLowerCase();

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const searchOwnedJournals = async (userId, input = {}) => {
  const keyword = queryString(input.keyword, 'Keyword');
  const from = queryString(input.from, 'Start date');
  const to = queryString(input.to, 'End date');
  const tag = queryString(input.tag, 'Tag');

  const fromDate = parseDate(from, 'Start date');
  const toDate = parseDate(to, 'End date');

  if (fromDate && toDate && fromDate > toDate) {
    throw 'Start date must be on or before end date';
  }

  // This returns only the signed-in user's active journals.
  const allJournals = await listOwnedJournals(userId);
  const normalizedTag = normalizeTagName(tag);
  const endExclusive = toDate
    ? new Date(toDate.getTime() + 86400000)
    : null;

  // Apply date and tag filters before looking through page text.
  const candidates = allJournals.filter((journal) => {
    const matchesFrom = !fromDate || journal.createdAt >= fromDate;
    const matchesTo = !endExclusive || journal.createdAt < endExclusive;
    const matchesTag = !tag || (journal.tags ?? []).some(
      (journalTag) =>
        typeof journalTag.name === 'string' &&
        normalizeTagName(journalTag.name) === normalizedTag
    );

    return matchesFrom && matchesTo && matchesTag;
  });

  let matchingJournals = candidates;

  if (keyword) {
    const escapedKeyword = escapeRegex(keyword);
    const keywordRegex = new RegExp(escapedKeyword, 'i');

    const titleAndDescriptionMatches = candidates.filter((journal) => {
      const searchableText = `${journal.title} ${journal.description ?? ''}`;
      return keywordRegex.test(searchableText);
    });

    const pageCollection = await pages();
    const pageMatches = candidates.length
      ? await pageCollection.find(
          {
            journalId: {
              $in: candidates.map((journal) => new ObjectId(journal._id))
            },
            $or: [
              {title: {$regex: escapedKeyword, $options: 'i'}},
              {
                elements: {
                  $elemMatch: {
                    type: 'text',
                    content: {$regex: escapedKeyword, $options: 'i'}
                  }
                }
              }
            ]
          },
          {projection: {journalId: 1}}
        ).toArray()
      : [];

    const matchingIds = new Set([
      ...titleAndDescriptionMatches.map((journal) => journal._id),
      ...pageMatches.map((page) => page.journalId.toString())
    ]);

    matchingJournals = candidates.filter((journal) =>
      matchingIds.has(journal._id)
    );
  }

  // Offer tags from all the user's journals, even when other filters are active.
  const tagNamesByKey = new Map();

  for (const journal of allJournals) {
    for (const journalTag of journal.tags ?? []) {
      if (typeof journalTag.name !== 'string' || !journalTag.name.trim()) continue;

      const name = journalTag.name.trim();
      tagNamesByKey.set(normalizeTagName(name), name);
    }
  }

  const tagOptions = [...tagNamesByKey.entries()]
    .sort(([, nameA], [, nameB]) => nameA.localeCompare(nameB))
    .map(([key, name]) => ({
      name,
      selected: key === normalizedTag
    }));

  return {
    journals: matchingJournals,
    filters: {keyword, from, to, tag},
    tagOptions
  };
};