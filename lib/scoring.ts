import type {
  AnalyzerStats,
  CandidateScore,
  RankedCandidate,
  ScoreWeights,
} from "@/types";
import { DEFAULT_WEIGHTS } from "@/types";
import { digitsOf, formatCandidate } from "./analyzer";

/**
 * Score every candidate from "0000" to "9999" and return them ranked.
 *
 * Each sub-score is normalized to a 0..100 scale, then combined linearly with
 * the configured weights. The result is the user-facing finalScore (0..100).
 *
 * Sub-scores:
 *   positionScore - probability of each digit appearing at its specific slot
 *   chainScore    - likelihood of the adjacent transitions (d0->d1, d1->d2, d2->d3)
 *   recencyScore  - recent activity of each digit at its position (decay)
 *   gapScore      - draws since this exact candidate last appeared (the bigger the
 *                   gap relative to its expected return time, the higher the score,
 *                   capped to avoid runaway numbers for never-seen candidates)
 *   sumScore      - how typical the digit-sum is in history
 *   patternScore  - blend of odd/even, big/small, and repeat-shape frequencies
 */
export function scoreAllCandidates(
  stats: AnalyzerStats,
  weights: ScoreWeights = DEFAULT_WEIGHTS
): RankedCandidate[] {
  if (stats.totalDraws === 0) {
    // Without history every candidate is equal; produce a deterministic ranking.
    const flat: RankedCandidate[] = [];
    for (let n = 0; n < 10000; n++) {
      flat.push({
        rank: n + 1,
        number: formatCandidate(n),
        finalScore: 0,
        positionScore: 0,
        chainScore: 0,
        recencyScore: 0,
        gapScore: 0,
        sumScore: 0,
        patternScore: 0,
        confidence: "Low",
      });
    }
    return flat;
  }

  const totalDraws = stats.totalDraws;

  // -- Pre-compute helper distributions ----------------------------------------------------
  // Position score component: digit probability at each slot, scaled by best slot probability.
  const positionProb: number[][] = stats.positionFrequency.map((row) =>
    row.map((c) => c / totalDraws)
  );

  // Chain score component: P(to | from) using transition counts.
  const transitionRowSums = stats.transitionFrequency.map((row) =>
    row.reduce((s, v) => s + v, 0)
  );
  const transitionProb: number[][] = stats.transitionFrequency.map((row, from) => {
    const sum = transitionRowSums[from];
    if (sum === 0) return row.map(() => 0.1); // uninformative prior
    return row.map((v) => v / sum);
  });

  // Recency score component: position-aware "freshness" of a digit.
  // We translate "draws since last seen at position" into a 0..1 score where
  // both very recent (1-2 draws ago) and very long-gone digits get a small bump,
  // because both situations are statistically interesting.
  const recencyAtPos: number[][] = stats.lastDigitSeenAtPosition.map((row) =>
    row.map((gap) => {
      if (!Number.isFinite(gap)) return 0.5; // never seen at this slot - neutral
      // expected return ~ 10 draws (uniform model). Score peaks near expected return.
      const expected = 10;
      const ratio = gap / expected;
      // Triangular-ish curve: 1 at ratio=1, fading toward 0 at 0 or 4+.
      const v = Math.max(0, 1 - Math.abs(ratio - 1) / 1.5);
      return v;
    })
  );

  // Sum score: histogram over 0..36, smoothed
  const sumScoreLookup: number[] = [];
  let maxSumCount = 0;
  for (let s = 0; s <= 36; s++) {
    const c = stats.sumDistribution[s] ?? 0;
    if (c > maxSumCount) maxSumCount = c;
    sumScoreLookup[s] = c;
  }
  const sumNormalized: number[] = sumScoreLookup.map((c) =>
    maxSumCount === 0 ? 0 : c / maxSumCount
  );

  // Pattern lookups
  const totalOE = Object.values(stats.oddEvenPattern).reduce((s, v) => s + v, 0) || 1;
  const totalBS = Object.values(stats.bigSmallPattern).reduce((s, v) => s + v, 0) || 1;
  const totalRepeat =
    stats.repeatPattern.allSame +
      stats.repeatPattern.threeSame +
      stats.repeatPattern.pair +
      stats.repeatPattern.allUnique || 1;

  const repeatProb = (kind: "allSame" | "threeSame" | "pair" | "allUnique") =>
    stats.repeatPattern[kind] / totalRepeat;

  const classifyRepeat = (
    digits: [number, number, number, number]
  ): "allSame" | "threeSame" | "pair" | "allUnique" => {
    const counts = new Map<number, number>();
    for (const x of digits) counts.set(x, (counts.get(x) ?? 0) + 1);
    if (counts.size === 1) return "allSame";
    const values = Array.from(counts.values());
    if (values.some((v) => v === 3)) return "threeSame";
    if (counts.size === 4) return "allUnique";
    return "pair";
  };

  // Best/worst raw values to normalize sub-scores into 0..100.
  // For each candidate we compute raw values first, then normalize at the end.
  const raw: Array<{
    number: string;
    pos: number;
    chain: number;
    recency: number;
    gap: number;
    sum: number;
    pattern: number;
  }> = new Array(10000);

  let bestPos = 0,
    bestChain = 0,
    bestRecency = 0,
    bestGap = 0,
    bestSum = 0,
    bestPattern = 0;

  for (let n = 0; n < 10000; n++) {
    const number = formatCandidate(n);
    const [d0, d1, d2, d3] = digitsOf(number);

    // positionScore: average of P(digit at pos) across 4 slots
    const pos =
      (positionProb[0][d0] + positionProb[1][d1] + positionProb[2][d2] + positionProb[3][d3]) / 4;

    // chainScore: geometric-mean-like of adjacent transition probabilities
    const t1 = transitionProb[d0][d1];
    const t2 = transitionProb[d1][d2];
    const t3 = transitionProb[d2][d3];
    // Add tiny epsilon to avoid zeroing out everything
    const chain = Math.cbrt((t1 + 1e-6) * (t2 + 1e-6) * (t3 + 1e-6));

    // recencyScore: average of recency-at-position for each digit slot
    const recency =
      (recencyAtPos[0][d0] + recencyAtPos[1][d1] + recencyAtPos[2][d2] + recencyAtPos[3][d3]) /
      4;

    // gapScore: how long since this exact number last appeared, capped.
    const gapDraws = number in stats.lastSeen ? stats.lastSeen[number] : totalDraws;
    // Expected return time for any specific 4-digit number is huge (~10000 draws),
    // so we can simply normalize by totalDraws.
    const gap = Math.min(1, gapDraws / Math.max(1, totalDraws));

    // sumScore: normalized count of this exact sum in history
    const sum = sumNormalized[d0 + d1 + d2 + d3];

    // patternScore: combine odd/even, big/small, repeat-shape historical frequencies
    const oeKey = [d0, d1, d2, d3].map((x) => (x % 2 === 0 ? "E" : "O")).join("");
    const bsKey = [d0, d1, d2, d3].map((x) => (x >= 5 ? "B" : "S")).join("");
    const oeProb = (stats.oddEvenPattern[oeKey] ?? 0) / totalOE;
    const bsProb = (stats.bigSmallPattern[bsKey] ?? 0) / totalBS;
    const rpProb = repeatProb(classifyRepeat([d0, d1, d2, d3]));
    const pattern = (oeProb + bsProb + rpProb) / 3;

    if (pos > bestPos) bestPos = pos;
    if (chain > bestChain) bestChain = chain;
    if (recency > bestRecency) bestRecency = recency;
    if (gap > bestGap) bestGap = gap;
    if (sum > bestSum) bestSum = sum;
    if (pattern > bestPattern) bestPattern = pattern;

    raw[n] = { number, pos, chain, recency, gap, sum, pattern };
  }

  const safe = (x: number) => (x === 0 ? 1 : x);

  const candidates: CandidateScore[] = raw.map((r) => {
    const positionScore = (r.pos / safe(bestPos)) * 100;
    const chainScore = (r.chain / safe(bestChain)) * 100;
    const recencyScore = (r.recency / safe(bestRecency)) * 100;
    const gapScore = (r.gap / safe(bestGap)) * 100;
    const sumScore = (r.sum / safe(bestSum)) * 100;
    const patternScore = (r.pattern / safe(bestPattern)) * 100;

    const finalScore =
      positionScore * weights.positionScore +
      chainScore * weights.chainScore +
      recencyScore * weights.recencyScore +
      gapScore * weights.gapScore +
      sumScore * weights.sumScore +
      patternScore * weights.patternScore;

    return {
      number: r.number,
      finalScore,
      positionScore,
      chainScore,
      recencyScore,
      gapScore,
      sumScore,
      patternScore,
      confidence: confidenceLabel(finalScore),
    };
  });

  // Sort by finalScore descending, attach rank
  candidates.sort((a, b) => b.finalScore - a.finalScore);
  const ranked: RankedCandidate[] = candidates.map((c, i) => ({ ...c, rank: i + 1 }));
  return ranked;
}

function confidenceLabel(finalScore: number): "Low" | "Medium" | "High" {
  if (finalScore >= 75) return "High";
  if (finalScore >= 50) return "Medium";
  return "Low";
}

/**
 * Find the rank (1-based) of a single number in the candidate list.
 * Returns 0 when not found (should not happen in practice).
 */
export function findRank(ranked: RankedCandidate[], number: string): number {
  for (const r of ranked) if (r.number === number) return r.rank;
  return 0;
}

/**
 * Validate that the supplied weights sum to (approximately) 1. The UI will
 * usually normalize before this is called, but this helps catch bad input.
 */
export function weightsAreValid(weights: ScoreWeights): boolean {
  const total =
    weights.positionScore +
    weights.chainScore +
    weights.recencyScore +
    weights.gapScore +
    weights.sumScore +
    weights.patternScore;
  return total > 0.99 && total < 1.01;
}

/** Return weights normalized so they sum to 1.0. */
export function normalizeWeights(weights: ScoreWeights): ScoreWeights {
  const total =
    weights.positionScore +
    weights.chainScore +
    weights.recencyScore +
    weights.gapScore +
    weights.sumScore +
    weights.patternScore;
  if (total === 0) return DEFAULT_WEIGHTS;
  return {
    positionScore: weights.positionScore / total,
    chainScore: weights.chainScore / total,
    recencyScore: weights.recencyScore / total,
    gapScore: weights.gapScore / total,
    sumScore: weights.sumScore / total,
    patternScore: weights.patternScore / total,
  };
}
