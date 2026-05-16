import type { BacktestResult, HistoryEntry, ScoreWeights } from "@/types";
import { DEFAULT_WEIGHTS } from "@/types";
import { analyze } from "./analyzer";
import { findRank, scoreAllCandidates } from "./scoring";

export interface BacktestOptions {
  /** Minimum number of historical draws required before we start evaluating. */
  warmup?: number;
  /** Max draws to evaluate, starting from the most recent. Useful to keep UI fast. */
  maxEvaluations?: number;
}

/**
 * Rolling backtest: walk the history forward in time. For each draw at index i
 * (i >= warmup), train the model on history[0..i-1] and check where the actual
 * result at index i ranks among all 10000 candidates.
 *
 * Returns aggregated hit rates for top10 / top50 / top100 / top500 buckets and
 * average / median / best / worst rank, plus per-draw detail.
 */
export function runBacktest(
  history: HistoryEntry[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
  options: BacktestOptions = {}
): BacktestResult {
  const warmup = Math.max(5, options.warmup ?? 20);
  const totalDraws = history.length;

  const empty: BacktestResult = {
    totalDraws,
    evaluatedDraws: 0,
    averageRank: 0,
    medianRank: 0,
    bestRank: 0,
    worstRank: 0,
    buckets: {
      top10: { hits: 0, draws: 0, hitRate: 0 },
      top50: { hits: 0, draws: 0, hitRate: 0 },
      top100: { hits: 0, draws: 0, hitRate: 0 },
      top500: { hits: 0, draws: 0, hitRate: 0 },
    },
    perDraw: [],
  };

  if (totalDraws <= warmup) return empty;

  // Decide which indices to evaluate. By default evaluate every draw after warmup.
  let startIdx = warmup;
  if (options.maxEvaluations && totalDraws - warmup > options.maxEvaluations) {
    startIdx = totalDraws - options.maxEvaluations;
  }

  const ranks: number[] = [];
  const perDraw: BacktestResult["perDraw"] = [];

  for (let i = startIdx; i < totalDraws; i++) {
    const train = history.slice(0, i);
    const stats = analyze(train);
    const ranked = scoreAllCandidates(stats, weights);
    const actual = history[i];
    const rank = findRank(ranked, actual.result);
    ranks.push(rank);
    perDraw.push({
      date: actual.date,
      market: actual.market,
      actual: actual.result,
      rank,
    });
  }

  if (ranks.length === 0) return empty;

  const evaluatedDraws = ranks.length;
  const sum = ranks.reduce((s, v) => s + v, 0);
  const sorted = [...ranks].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];

  const top10Hits = ranks.filter((r) => r > 0 && r <= 10).length;
  const top50Hits = ranks.filter((r) => r > 0 && r <= 50).length;
  const top100Hits = ranks.filter((r) => r > 0 && r <= 100).length;
  const top500Hits = ranks.filter((r) => r > 0 && r <= 500).length;

  return {
    totalDraws,
    evaluatedDraws,
    averageRank: sum / evaluatedDraws,
    medianRank: median,
    bestRank: best,
    worstRank: worst,
    buckets: {
      top10: { hits: top10Hits, draws: evaluatedDraws, hitRate: top10Hits / evaluatedDraws },
      top50: { hits: top50Hits, draws: evaluatedDraws, hitRate: top50Hits / evaluatedDraws },
      top100: {
        hits: top100Hits,
        draws: evaluatedDraws,
        hitRate: top100Hits / evaluatedDraws,
      },
      top500: {
        hits: top500Hits,
        draws: evaluatedDraws,
        hitRate: top500Hits / evaluatedDraws,
      },
    },
    perDraw,
  };
}
