import type { OpportunityItem } from '../types/opportunity';

export interface OdometerOffsets {
  hundreds: number | null;
  tens: number;
  ones: number;
}

export interface StoryScrollState {
  normalizedProgress: number;
  activeIndex: number;
  displayScore: number;
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function getTopStoryProblems(
  items: OpportunityItem[],
  count = 6,
): OpportunityItem[] {
  const scored = items.filter((item) => item.status === 'scored');
  const pool = scored.length > 0 ? scored : items;
  return [...pool]
    .sort((a, b) => b.score - a.score || Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .slice(0, Math.max(0, count));
}

/**
 * Computes continuous vertical digit strip offsets (0..10 inclusive where index 10 wraps to '0').
 * Enables smooth reversible odometer rolling across integer and decade boundaries.
 */
export function computeOdometerOffsets(value: number): OdometerOffsets {
  const clamped = clamp(value, 0, 100);
  const hundreds = clamped >= 99.001 ? clamp(clamped - 99, 0, 1) : null;

  const mod100 = clamped >= 100 ? 0 : clamped;
  const tensBase = Math.floor(mod100 / 10);
  const rem = mod100 - tensBase * 10;
  const tensCarry = rem > 9 ? rem - 9 : 0;

  return {
    hundreds,
    tens: clamped >= 100 ? 10 : tensBase + tensCarry,
    ones: clamped >= 100 ? 0 : rem,
  };
}

/**
 * Maps normalized scroll progress [0..1] across N story items.
 * Each item occupies 1/N of the pinned scroll distance:
 * - first 50% of the step dwells on item i cleanly
 * - remaining 50% smoothly interpolates score toward item i+1
 */
export function computeStoryScrollState(
  rawProgress: number,
  scores: number[],
): StoryScrollState {
  const n = scores.length;
  if (n === 0) {
    return { normalizedProgress: 0, activeIndex: 0, displayScore: 0 };
  }
  if (n === 1) {
    return { normalizedProgress: 0, activeIndex: 0, displayScore: scores[0] };
  }

  const p = clamp(rawProgress, 0, 1);
  const scaled = p * (n - 1);
  const idx = Math.min(n - 2, Math.floor(scaled));
  const frac = scaled - idx;

  // Dwell on the score briefly at each tick, then glide between steps
  const dwell = 0.25;
  let glide = 0;
  if (frac > dwell) {
    const t = clamp((frac - dwell) / (1 - dwell), 0, 1);
    glide = t * t * (3 - 2 * t);
  }

  const displayScore = scores[idx] + (scores[idx + 1] - scores[idx]) * glide;
  const activeIndex = Math.min(n - 1, Math.round(scaled));

  return {
    normalizedProgress: p,
    activeIndex,
    displayScore,
  };
}

/**
 * Computes subtle vertical parallax offset for the jagged white panel rising over the blue story.
 * Strictly capped under 60px ([-48px, 0px]).
 */
export function computeJaggedParallaxOffset(
  storyBottomPx: number,
  viewportHeightPx: number,
  maxOffsetPx = 48,
): number {
  if (viewportHeightPx <= 0) return 0;
  const clampedMax = clamp(maxOffsetPx, 0, 56);
  const progress = clamp(1 - storyBottomPx / viewportHeightPx, 0, 1);
  const shift = -Math.round(progress * clampedMax * 10) / 10;
  return shift === 0 ? 0 : shift;
}

/**
 * Computes variable font weight (400..900, resting at 800) by pointer distance within 240px.
 */
export function computeHeadlineCharWeight(
  distancePx: number,
  radiusPx = 240,
): number {
  if (!Number.isFinite(distancePx) || distancePx >= radiusPx) return 800;
  const t = clamp(distancePx / radiusPx, 0, 1);
  return Math.round(400 + 500 * Math.sin(t * Math.PI * 0.7048));
}
