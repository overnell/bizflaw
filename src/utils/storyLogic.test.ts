import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeHeadlineCharWeight,
  computeJaggedParallaxOffset,
  computeOdometerOffsets,
  computeStoryScrollState,
  getTopStoryProblems,
} from './storyLogic';
import { validateDataset } from './radarLogic';

const fixturePath = path.resolve(process.cwd(), 'public/data/opportunities.json');
const rawFixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));

test('getTopStoryProblems returns top 6 scored items ordered descending', () => {
  const dataset = validateDataset(rawFixture);
  const top6 = getTopStoryProblems(dataset.items, 6);
  assert.equal(top6.length, 6);
  for (let i = 0; i < top6.length; i++) {
    assert.equal(top6[i].status, 'scored');
    if (i > 0) {
      assert.ok(top6[i - 1].score >= top6[i].score);
    }
  }
});

test('computeOdometerOffsets interpolates integers and decade transitions reversibly', () => {
  assert.deepEqual(computeOdometerOffsets(94), {
    hundreds: null,
    tens: 9,
    ones: 4,
  });
  assert.deepEqual(computeOdometerOffsets(90), {
    hundreds: null,
    tens: 9,
    ones: 0,
  });
  assert.deepEqual(computeOdometerOffsets(89.5), {
    hundreds: null,
    tens: 8.5,
    ones: 9.5,
  });
  assert.deepEqual(computeOdometerOffsets(89), {
    hundreds: null,
    tens: 8,
    ones: 9,
  });
  const at100 = computeOdometerOffsets(100);
  assert.equal(at100.hundreds, 1);
  assert.equal(at100.ones, 0);
});

test('computeStoryScrollState tracks active index and interpolated score across scroll', () => {
  const scores = [94, 92, 91, 91, 91, 90];
  const start = computeStoryScrollState(0, scores);
  assert.equal(start.activeIndex, 0);
  assert.equal(start.displayScore, 94);

  const mid = computeStoryScrollState(0.5, scores);
  assert.ok(mid.activeIndex === 2 || mid.activeIndex === 3);
  assert.ok(mid.displayScore <= 94 && mid.displayScore >= 90);

  const end = computeStoryScrollState(1, scores);
  assert.equal(end.activeIndex, 5);
  assert.equal(end.displayScore, 90);
});

test('computeJaggedParallaxOffset caps shift strictly under 60px', () => {
  assert.equal(computeJaggedParallaxOffset(900, 900, 48), 0);
  assert.equal(computeJaggedParallaxOffset(450, 900, 48), -24);
  assert.equal(computeJaggedParallaxOffset(0, 900, 48), -48);
  assert.ok(Math.abs(computeJaggedParallaxOffset(-200, 900, 48)) < 60);
});

test('computeHeadlineCharWeight varies smoothly within 240px radius and rests at 800', () => {
  assert.equal(computeHeadlineCharWeight(0, 240), 400);
  assert.ok(computeHeadlineCharWeight(170, 240) >= 890);
  assert.equal(computeHeadlineCharWeight(240, 240), 800);
  assert.equal(computeHeadlineCharWeight(350, 240), 800);
});
