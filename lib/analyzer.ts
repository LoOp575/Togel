import type { AnalyzerStats, HistoryEntry } from "@/types";

/**
 * Build all analyzer statistics from a chronological list of history entries.
 * The list is expected to be sorted ascending by date.
 */
export function analyze(history: HistoryEntry[]): AnalyzerStats {
  const totalDraws = history.length;

  const digitFrequency = Array.from({ length: 10 }, () => 0);
  const positionFrequency: number[][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 10 }, () => 0)
  );
  const pairFrequency: Record<string, number> = {};
  const transitionFrequency: number[][] = Array.from({ length: 10 }, () =>
    Array.from({ length: 10 }, () => 0)
  );
  const sumDistribution: Record<number, number> = {};
  const oddEvenPattern: Record<string, number> = {};
  const bigSmallPattern: Record<string, number> = {};
  const repeatPattern = { allSame: 0, threeSame: 0, pair: 0, allUnique: 0 };

  for (const entry of history) {
    const [a, b, c, d] = entry.digits;

    // overall digit freq
    digitFrequency[a]++;
    digitFrequency[b]++;
    digitFrequency[c]++;
    digitFrequency[d]++;

    // position freq
    positionFrequency[0][a]++;
    positionFrequency[1][b]++;
    positionFrequency[2][c]++;
    positionFrequency[3][d]++;

    // adjacent pair / transitions (within draw)
    const adjacents: Array<[number, number]> = [
      [a, b],
      [b, c],
      [c, d],
    ];
    for (const [from, to] of adjacents) {
      const key = `${from}${to}`;
      pairFrequency[key] = (pairFrequency[key] ?? 0) + 1;
      transitionFrequency[from][to]++;
    }

    // sum distribution
    const sum = a + b + c + d;
    sumDistribution[sum] = (sumDistribution[sum] ?? 0) + 1;

    // odd/even pattern (O/E per position)
    const oe = entry.digits.map((x) => (x % 2 === 0 ? "E" : "O")).join("");
    oddEvenPattern[oe] = (oddEvenPattern[oe] ?? 0) + 1;

    // big/small pattern (B if >=5, S otherwise)
    const bs = entry.digits.map((x) => (x >= 5 ? "B" : "S")).join("");
    bigSmallPattern[bs] = (bigSmallPattern[bs] ?? 0) + 1;

    // repeat pattern
    const counts = new Map<number, number>();
    for (const x of entry.digits) counts.set(x, (counts.get(x) ?? 0) + 1);
    const distinct = counts.size;
    if (distinct === 1) repeatPattern.allSame++;
    else if (Array.from(counts.values()).some((v) => v === 3)) repeatPattern.threeSame++;
    else if (distinct === 4) repeatPattern.allUnique++;
    else repeatPattern.pair++;
  }

  // hot / cold digits
  const ranked = digitFrequency
    .map((freq, digit) => ({ digit, freq }))
    .sort((x, y) => y.freq - x.freq);
  const hotDigits = ranked.slice(0, 3).map((r) => r.digit);
  const coldDigits = ranked.slice(-3).map((r) => r.digit);

  // last seen for each 4-digit number
  const lastSeen: Record<string, number> = {};
  for (let i = history.length - 1; i >= 0; i--) {
    const num = history[i].result;
    if (!(num in lastSeen)) {
      lastSeen[num] = history.length - 1 - i;
    }
  }

  // last seen per (position, digit)
  const lastDigitSeenAtPosition: number[][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 10 }, () => Infinity)
  );
  for (let pos = 0; pos < 4; pos++) {
    for (let d = 0; d < 10; d++) {
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].digits[pos] === d) {
          lastDigitSeenAtPosition[pos][d] = history.length - 1 - i;
          break;
        }
      }
    }
  }

  return {
    totalDraws,
    digitFrequency,
    positionFrequency,
    pairFrequency,
    transitionFrequency,
    hotDigits,
    coldDigits,
    sumDistribution,
    oddEvenPattern,
    bigSmallPattern,
    repeatPattern,
    lastSeen,
    lastDigitSeenAtPosition,
  };
}

/**
 * Convert a 4-digit number to its [d0,d1,d2,d3] form.
 */
export function digitsOf(num: string): [number, number, number, number] {
  return [Number(num[0]), Number(num[1]), Number(num[2]), Number(num[3])];
}

/** Format a candidate as a 4-digit zero-padded string. */
export function formatCandidate(n: number): string {
  return n.toString().padStart(4, "0");
}
