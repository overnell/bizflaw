import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractPrimaryBuyerRole,
  formatSentenceCaseWithAcronyms,
  getBudgetLabel,
  getSourceLabel,
  normalizeAndDedupeItems,
  computePainHistogram,
  buildBriefClipboardText,
} from './normalize';
import type { OpportunityItem } from '../types/opportunity';

test('formatSentenceCaseWithAcronyms preserves tech acronyms correctly', () => {
  assert.equal(formatSentenceCaseWithAcronyms('cto'), 'CTO');
  assert.equal(formatSentenceCaseWithAcronyms('ciso / vp of engineering'), 'CISO / VP of Engineering');
  assert.equal(formatSentenceCaseWithAcronyms('kev compliance'), 'KEV compliance');
  assert.equal(formatSentenceCaseWithAcronyms('soc 2 audit'), 'SOC 2 audit');
  assert.equal(formatSentenceCaseWithAcronyms('cloud finops & billing'), 'Cloud FinOps & Billing');
});

test('extractPrimaryBuyerRole extracts the first role before slash or compound delimiter', () => {
  assert.equal(extractPrimaryBuyerRole('CISO / VP of Engineering'), 'CISO');
  assert.equal(extractPrimaryBuyerRole('Chief Information Officer / Provost'), 'Chief Information Officer');
  assert.equal(extractPrimaryBuyerRole('Platform Engineering Lead & FP&A Analyst'), 'Platform Engineering Lead');
  assert.equal(extractPrimaryBuyerRole('VP of Finance / CFO'), 'VP of Finance');
  assert.equal(extractPrimaryBuyerRole(''), 'Unknown');
});

test('getBudgetLabel enforces targetPrice or stated/implied/no budget signal', () => {
  assert.equal(getBudgetLabel('explicit', '$99-$499/mo'), '$99-$499/mo');
  assert.equal(getBudgetLabel('explicit', null), 'Budget stated');
  assert.equal(getBudgetLabel('implied', undefined), 'Budget implied');
  assert.equal(getBudgetLabel('none', null), 'No budget signal');
  assert.notEqual(getBudgetLabel('none', null), 'None budget');
});

test('getSourceLabel maps canonical source names cleanly', () => {
  assert.equal(getSourceLabel('github'), 'GitHub issues');
  assert.equal(getSourceLabel('hackernews'), 'Hacker News');
  assert.equal(getSourceLabel('stackexchange'), 'Stack Exchange');
  assert.equal(getSourceLabel('regulatory'), 'Compliance mandates');
  assert.equal(getSourceLabel('ecosystems'), 'Paid ecosystems');
  assert.equal(getSourceLabel('procurement'), 'RFPs and procurement');
});

test('normalizeAndDedupeItems dedupes identical problem summaries and tracks duplicate count', () => {
  const mockItems: OpportunityItem[] = [
    {
      id: 'item-1',
      source: 'hackernews',
      sourceDetail: 'HN',
      url: 'https://news.ycombinator.com/1',
      title: 'Problem A Lower Score',
      excerpt: '...',
      postedAt: '2026-12-05T10:00:00Z',
      collectedAt: '2026-12-08T00:00:00Z',
      status: 'scored',
      score: 80,
      analysis: {
        problemSummary: 'Same exact problem summary about AWS billing.',
        affectedRole: 'Engineer',
        buyerRole: 'CTO',
        orgSizeSignal: 'enterprise',
        painSeverity: 4,
        budgetSignal: 'explicit',
        existingWorkaround: 'none',
        topic: 'cloud billing',
        consultingAngle: '',
        confidence: 0.9,
      },
    },
    {
      id: 'item-2',
      source: 'github',
      sourceDetail: 'GH',
      url: 'https://github.com/2',
      title: 'Problem A Higher Score',
      excerpt: '...',
      postedAt: '2026-12-06T10:00:00Z',
      collectedAt: '2026-12-08T00:00:00Z',
      status: 'scored',
      score: 95,
      analysis: {
        problemSummary: 'Same exact problem summary about AWS billing.',
        affectedRole: 'Engineer',
        buyerRole: 'CFO / VP of Finance',
        orgSizeSignal: 'enterprise',
        painSeverity: 5,
        budgetSignal: 'explicit',
        existingWorkaround: 'none',
        topic: 'cloud billing',
        consultingAngle: '',
        confidence: 0.95,
      },
    },
    {
      id: 'item-3',
      source: 'regulatory',
      sourceDetail: 'CISA',
      url: 'https://cisa.gov/3',
      title: 'Distinct Problem',
      excerpt: '...',
      postedAt: '2026-12-07T10:00:00Z',
      collectedAt: '2026-12-08T00:00:00Z',
      status: 'scored',
      score: 85,
      analysis: {
        problemSummary: 'Distinct regulatory security flaw.',
        affectedRole: 'Admin',
        buyerRole: 'CISO',
        orgSizeSignal: 'enterprise',
        painSeverity: 4,
        budgetSignal: 'implied',
        existingWorkaround: 'none',
        topic: 'security',
        consultingAngle: '',
        confidence: 0.85,
      },
    },
  ];

  const normalized = normalizeAndDedupeItems(mockItems);
  assert.equal(normalized.length, 2);
  const dedupedItem = normalized.find((i) => i.score === 95);
  assert.ok(dedupedItem);
  assert.equal(dedupedItem.duplicateCount, 2);
  assert.equal(dedupedItem.primaryBuyerRole, 'CFO');

  const text = buildBriefClipboardText(dedupedItem);
  assert.ok(text.includes('Seen 2 times'));

  const histogram = computePainHistogram(normalized);
  assert.equal(histogram.length, 5);
  const p5 = histogram.find((h) => h.level === 5);
  assert.equal(p5?.count, 1);
});
