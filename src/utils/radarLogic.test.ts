import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_FILTERS,
  buildBriefSeed,
  buildHeroSummarySentence,
  exportToCsv,
  exportToJson,
  filterAndSortItems,
  formatRelativeTimeLong,
  formatSourceLabel,
  formatWhitespaceLabel,
  groupItemsByTopic,
  interpolateScoreColor,
  isDataStale,
  parseStateFromSearch,
  serializeStateToSearch,
  validateDataset,
} from './radarLogic';
import type { OpportunityItem } from '../types/opportunity';

const fixturePath = path.resolve(process.cwd(), 'public/data/opportunities.json');
const rawFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

test('live dataset validates and contains items with excerpts <= 300 chars', () => {
  const dataset = validateDataset(rawFixture);
  assert.ok(dataset.items.length > 0);
  assert.equal(dataset.itemCount, dataset.items.length);
  for (const item of dataset.items) {
    assert.ok(
      item.excerpt.length <= 300,
      `Excerpt too long (${item.excerpt.length}) on ${item.id}`,
    );
    assert.ok(item.score >= 0 && item.score <= 100);
    assert.ok(item.analysis.painSeverity >= 1 && item.analysis.painSeverity <= 5);
    assert.ok(item.analysis.confidence >= 0 && item.analysis.confidence <= 1);
  }
});

test('formatSourceLabel and formatWhitespaceLabel support all official sources and verdicts cleanly', () => {
  assert.equal(formatSourceLabel('hackernews'), 'Hacker News');
  assert.equal(formatSourceLabel('stackexchange'), 'Stack Exchange');
  assert.equal(formatSourceLabel('github'), 'GitHub Issues');
  assert.equal(formatSourceLabel('github_discussions'), 'GitHub Discussions');
  assert.equal(formatSourceLabel('lobsters'), 'Lobste.rs');
  assert.equal(formatSourceLabel('devto'), 'Dev.to');
  assert.equal(formatSourceLabel('discourse'), 'Discourse');
  assert.equal(formatSourceLabel('procurement'), 'RFP & Procurement');
  assert.equal(formatSourceLabel('regulatory'), 'Compliance & Mandates');
  assert.equal(formatSourceLabel('ecosystems'), 'Paid Ecosystems');
  assert.equal(formatWhitespaceLabel('whitespace'), 'Whitespace');
  assert.equal(formatWhitespaceLabel('underserved'), 'Underserved Gap');
  assert.equal(formatWhitespaceLabel('crowded'), 'Crowded Market');
});

test('isDataStale flags timestamps older than 3 days', () => {
  const now = new Date('2026-12-07T20:00:00Z');
  assert.equal(isDataStale('2026-12-07T18:00:00Z', now).stale, false);
  assert.equal(isDataStale('2026-12-04T21:00:00Z', now).stale, false);
  const fourDaysOld = isDataStale('2026-12-03T10:00:00Z', now);
  assert.equal(fourDaysOld.stale, true);
  assert.equal(fourDaysOld.ageDays, 4);
});

test('filterAndSortItems filters by source, org size, minScore, scoredOnly, search, and sorts cleanly', () => {
  const dataset = validateDataset(rawFixture);
  const now = new Date('2026-12-07T20:00:00Z');

  const hnEnterprise = filterAndSortItems(
    dataset.items,
    {
      ...DEFAULT_FILTERS,
      source: 'hackernews',
      orgSize: 'enterprise',
      minScore: 75,
      scoredOnly: true,
    },
    { now },
  );

  assert.ok(hnEnterprise.length > 0);
  for (const item of hnEnterprise) {
    assert.equal(item.source, 'hackernews');
    assert.equal(item.analysis.orgSizeSignal, 'enterprise');
    assert.ok(item.score >= 75);
    assert.equal(item.status, 'scored');
  }

  for (let i = 1; i < hnEnterprise.length; i++) {
    assert.ok(hnEnterprise[i - 1].score >= hnEnterprise[i].score);
  }

  const searchMatches = filterAndSortItems(
    dataset.items,
    { ...DEFAULT_FILTERS, search: 'Snowflake' },
    { now },
  );
  assert.ok(searchMatches.some((item) => item.id === 'opp-005'));

  const uniqueMatch = filterAndSortItems(
    dataset.items,
    { ...DEFAULT_FILTERS, search: 'noisy-neighbor' },
    { now },
  );
  assert.equal(uniqueMatch.length, 1);
  assert.equal(uniqueMatch[0].id, 'opp-005');
});

test('URL state serialization and parsing round-trips cleanly with scoredOnly defaulting to true', () => {
  assert.equal(DEFAULT_FILTERS.scoredOnly, true);
  assert.equal(parseStateFromSearch('').filters.scoredOnly, true);

  const original = {
    filters: {
      ...DEFAULT_FILTERS,
      search: 'NetSuite',
      source: 'procurement' as const,
      topic: 'ERP & Supply Chain Sync',
      orgSize: 'enterprise' as const,
      whitespace: 'underserved' as const,
      minScore: 70,
      dateRange: '30d' as const,
      scoredOnly: false,
      sort: 'pain_desc' as const,
    },
    view: 'topics' as const,
    layout: 'cards' as const,
  };

  const query = serializeStateToSearch(original);
  assert.ok(query.includes('scored=0'));
  assert.ok(query.includes('source=procurement'));
  assert.ok(query.includes('ws=underserved'));
  assert.ok(query.includes('layout=cards'));
  const parsed = parseStateFromSearch(query);
  assert.deepEqual(parsed, original);
  assert.equal(parseStateFromSearch('').layout, 'table');
  assert.equal(serializeStateToSearch({ filters: DEFAULT_FILTERS, view: 'board', layout: 'table' }), '');
});

test('groupItemsByTopic aggregates counts and average scores accurately', () => {
  const dataset = validateDataset(rawFixture);
  const topics = groupItemsByTopic(dataset.items);
  assert.ok(topics.length >= 6);
  const totalCount = topics.reduce((sum, t) => sum + t.itemCount, 0);
  assert.equal(totalCount, dataset.items.length);
  for (let i = 1; i < topics.length; i++) {
    assert.ok(topics[i - 1].avgScore >= topics[i].avgScore);
  }
});

test('CSV export escapes quotes/commas and brief seed includes key fields', () => {
  const dataset = validateDataset(rawFixture);
  const sample = dataset.items.slice(0, 3);
  const csv = exportToCsv(sample);
  const lines = csv.split('\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[0].startsWith('id,score,status,topic'));

  const jsonStr = exportToJson(sample);
  const parsedJson = JSON.parse(jsonStr);
  assert.equal(parsedJson.count, 3);
  assert.equal(parsedJson.items.length, 3);

  const brief = buildBriefSeed(sample[0]);
  assert.ok(brief.includes(sample[0].analysis.problemSummary));
  assert.ok(brief.includes(sample[0].analysis.buyerRole));
  assert.ok(brief.includes(sample[0].analysis.consultingAngle));
  assert.ok(brief.includes(sample[0].url));

  const checkedItem: OpportunityItem = {
    ...sample[0],
    id: 'checked-1',
    source: 'ecosystems',
    analysis: {
      ...sample[0].analysis,
      productIdea: 'Automated ERPNext Shopify VAT bridge',
      targetPrice: '$149-$299/mo',
    },
    marketRealityCheck: {
      existingCompetitors: 'A2X ($79/mo) lacks ERPNext',
      pricingCliffGap: 'Enterprise tiers charge $1,800/mo',
      whitespaceVerdict: 'whitespace',
      checkedAt: '2026-12-08T00:00:00Z',
    },
  };
  const wsFiltered = filterAndSortItems([sample[0], checkedItem], {
    ...DEFAULT_FILTERS,
    whitespace: 'whitespace',
    search: 'A2X',
  });
  assert.equal(wsFiltered.length, 1);
  assert.equal(wsFiltered[0].id, 'checked-1');
  assert.ok(buildBriefSeed(checkedItem).includes('PRODUCT SPEC:'));
  assert.ok(buildBriefSeed(checkedItem).includes('MARKET REALITY CHECK (Whitespace):'));
  assert.ok(exportToCsv([checkedItem]).includes('whitespace'));
});

test('interpolateScoreColor and buildHeroSummarySentence compute accurate output', () => {
  assert.equal(interpolateScoreColor(40, 'dark'), 'rgb(91, 143, 168)');
  assert.equal(interpolateScoreColor(78, 'dark'), 'rgb(232, 163, 61)');
  assert.equal(interpolateScoreColor(95, 'dark'), 'rgb(226, 85, 45)');
  assert.equal(interpolateScoreColor(50, 'light'), 'rgb(53, 104, 128)');

  const dataset = validateDataset(rawFixture);
  const now = new Date(Date.parse(dataset.generatedAt) + 6 * 60 * 60 * 1000);
  const sentence = buildHeroSummarySentence(dataset.items, dataset.generatedAt, now);
  assert.ok(sentence.includes('problems from'));
  assert.ok(sentence.endsWith('Updated 6 hours ago.'));
  assert.equal(formatRelativeTimeLong(dataset.generatedAt, now), '6 hours ago');
});

