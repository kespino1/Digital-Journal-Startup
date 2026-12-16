import {ObjectId} from 'mongodb';
import {pages} from '../config/mongoCollections.js';
import {listOwnedJournals} from './journals.js';
import {activePagesFilter} from './pages.js';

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

  const candidates = allJournals.filter((journal) => !tag || (journal.tags ?? []).some(
    (journalTag) => typeof journalTag.name === 'string' && normalizeTagName(journalTag.name) === normalizedTag
  ));

  const hasDate = Boolean(fromDate || endExclusive);
  let matchingJournals = candidates;

  if (candidates.length && (keyword || hasDate)) {
    const pageFilters = [{$or: candidates.map(activePagesFilter)}];
    const matchingTitles = new Set();
    if (keyword) {
      const escaped = escapeRegex(keyword);
      const searchText = new RegExp(escaped, 'i');
      for (const journal of candidates) {
        if (searchText.test(`${journal.title} ${journal.description ?? ''}`)) matchingTitles.add(journal._id);
      }

      // The date and page text must match the same page.
      const keywordFilters = [
        {title: searchText},
        {elements: {$elemMatch: {type: 'text', content: searchText}}}
      ];
      if (hasDate && matchingTitles.size) {
        keywordFilters.push({journalId: {$in: [...matchingTitles].map((id) => new ObjectId(id))}});
      }
      pageFilters.push({$or: keywordFilters});
    }

    if (hasDate) {
      const pageDate = {$ifNull: ['$createdAt', {$toDate: {$ifNull: ['$pageId', '$_id']}}]};
      const dateTests = [];
      if (fromDate) dateTests.push({$gte: [pageDate, fromDate]});
      if (endExclusive) dateTests.push({$lt: [pageDate, endExclusive]});
      pageFilters.push({$expr: {$and: dateTests}});
    }

    const collection = await pages();
    const pageMatches = await collection.distinct('journalId', {$and: pageFilters});
    const matchingEntries = new Set(pageMatches.map((id) => id.toString()));
    matchingJournals = candidates.filter(({_id}) =>
      matchingEntries.has(_id) || (!hasDate && matchingTitles.has(_id))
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