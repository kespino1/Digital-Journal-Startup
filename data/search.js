import {ObjectId} from 'mongodb'
import {journals, journalPages} from '../config/mongoCollections.js'
import {checkId} from '../helpers.js'
import {withStringIds} from './journals.js'

const queryString = (value, label) => {
    if (value === undefined) return ''
    if (typeof value !== 'string') throw `${label} must be text`
    return value.trim()
}

const parseDate = (value, label) => {
    if (!value) return null
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw `${label} must be a valid date`

    const date = new Date(`${value}T00:00:00.000Z`)
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw `${label} must be a valid date`

    return date
}

const tagKey = (name) => name.trim().normalize('NFC').toLowerCase()

export const searchOwnedJournals = async (userId, input = {}) => {
    const keyword = queryString(input.keyword, 'Keyword');
    const from = queryString(input.from, 'Start date');
    const to = queryString(input.to, 'End date');
    const tag = queryString(input.tag, 'Tag');

    const fromDate = parseDate(from, "fromDate")
    const toDate = parseDate(to, "toDate")

    if (fromDate && toDate && fromDate > toDate) throw "Start date must be on or before end date."

    const ownerFilter = {
        userId: new ObjectId(checkId(userId, 'UserID')),
        deletedAt: null
    }
    
    const filter = {...ownerFilter}

    if (fromDate || toDate) {
        filter.createdAt = {}
        if (fromDate) filter.createdAt.$gte = fromDate
        if (toDate) filter.createdAt.$lt = new Date(toDate.getTime() + 86400000)    
    }

    if (tag) {
        filter['tags.name'] = {
          $regex: `^${RegExp.escape(tag)}$`,
          $options: 'i'
        }
    }

    const journalCollection = await journals()
    
    const [availableTagNames, journalDocs] = await Promise.all([
        journalCollection.distinct('tags.name', ownerFilter),
        journalCollection.find(filter).sort({createdAt: -1, _id: -1}).toArray()
    ]);

    let matchingDocs = journalDocs

    if (keyword){
        const keywordRegex = new RegExp(RegExp.escape(keyword), 'i');

        const titleMatches = journalDocs.filter((journal) =>
            keywordRegex.test(journal.title ?? '') || keywordRegex.test(journal.description ?? '')
        )

        const pages = await journalPages()
        const pageMatches = journalDocs.length
        ? await pages.find(
          {
            journalId: {$in: journalDocs.map((journal) => journal._id)},
            pageElements: {
              $elemMatch: {
                type: 'text',
                content: {$regex: escapedKeyword, $options: 'i'}
              }
            }
          },
          {projection: {journalId: 1}}
        ).toArray()
      : [];
    }

    const matchedIds = new Set([
        ...titleMatches.map((journal) => journal._id.toString()),
        ...pageMatches.map((page) => page.journalId.toString())
    ]);
    
    matchingDocs = journalDocs.filter((journal) => matchedIds.has(journal._id.toString()));
  
    const normalizedTag = tagKey(tag);
    
    return {
      journals: matchingDocs.map(withStringIds),
      filters: {keyword, from, to, tag},
      tagOptions: [...new Set(
        availableTagNames
          .filter((name) => typeof name === 'string' && name.trim())
          .map((name) => name.trim())
      )].sort((a, b) => a.localeCompare(b))
        .map((name) => ({name, selected: tagKey(name) === normalizedTag}))
    }
}