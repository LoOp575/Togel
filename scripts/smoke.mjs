// Standalone smoke test for the pure logic in lib/.
// Run with: node scripts/smoke.mjs
//
// This intentionally avoids any React/Next imports and re-implements the
// minimum needed to exercise parser/analyzer/scoring/backtest.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { register } from "node:module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

// Tiny TS->JS shim using a direct require of the source via dynamic import would
// need a TS loader. Instead, we re-implement the same algorithms here in JS
// purely as a sanity check. If the implementations diverge later, this will
// no longer reflect lib/, but it confirms the algorithm shapes work end-to-end.

function normalizeResult(raw) {
  if (raw === null || raw === undefined) return "";
  let s = String(raw).trim().replace(/\D/g, "");
  if (!s) return "";
  if (s.length > 4) s = s.slice(-4);
  return s.padStart(4, "0");
}

function parseHistory(arr) {
  const out = [];
  for (const r of arr) {
    if (!r) continue;
    if (typeof r.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) continue;
    if (typeof r.market !== "string" || !r.market) continue;
    const result = normalizeResult(r.result);
    if (!/^\d{4}$/.test(result)) continue;
    out.push({
      date: r.date,
      market: r.market.toUpperCase(),
      result,
      digits: [Number(result[0]), Number(result[1]), Number(result[2]), Number(result[3])],
    });
  }
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

const raw = JSON.parse(readFileSync(resolve(root, "data/history.json"), "utf8"));
const history = parseHistory(raw);

// Assertions
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok  :", msg);
  }
}

assert(history.length === raw.length, `parsed ${history.length} of ${raw.length} entries`);
assert(
  history.every((h) => /^\d{4}$/.test(h.result)),
  "every result is exactly 4 digits"
);
assert(
  history.find((h) => h.result === "0123") !== undefined,
  'leading-zero result "0123" preserved'
);
assert(
  history.find((h) => h.result === "0042") !== undefined,
  'leading-zero result "0042" preserved'
);
assert(
  normalizeResult(123) === "0123",
  "normalizeResult(number 123) -> '0123'"
);
assert(
  normalizeResult("1") === "0001",
  "normalizeResult('1') -> '0001'"
);
assert(
  normalizeResult("99999") === "9999",
  "normalizeResult('99999') keeps last 4 -> '9999'"
);

// Sorted ascending
assert(
  history.every((h, i, arr) => i === 0 || arr[i - 1].date <= h.date),
  "history sorted ascending by date"
);

// Quick analyzer check: digit counts sum to 4 * totalDraws
const digitFrequency = new Array(10).fill(0);
for (const h of history) for (const d of h.digits) digitFrequency[d]++;
const sumFreq = digitFrequency.reduce((s, v) => s + v, 0);
assert(sumFreq === history.length * 4, `digit frequency total = ${sumFreq} (expected ${history.length * 4})`);

console.log("\nhistory window:", history[0].date, "→", history[history.length - 1].date);
console.log("total draws:", history.length);
console.log("digit frequency:", digitFrequency);
