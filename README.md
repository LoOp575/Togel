# 4D Probability Engine

A statistical probability ranking engine for 4-digit (0000–9999) draw data, built with **Next.js 14**, **TypeScript**, and **Tailwind CSS**.

> Statistical ranking only, not guaranteed prediction. Past frequency does not guarantee future results.

## Features

- **Dashboard** — high-level stats: hot/cold digits, recent draws, top adjacent pair, last result.
- **History** — searchable table of bundled draws, with derived sum / odd-even / big-small.
- **Analyzer** — digit frequency, per-position frequency, transition pairs, sum distribution, repeat shapes, odd/even and big/small patterns.
- **Prediction** — ranks all 10,000 candidates by a weighted score and lets you inspect any number's sub-score breakdown.
- **Backtest** — rolling backtest. Trains on past draws, evaluates the actual next draw against the ranking, and reports top-10 / top-50 / top-100 / top-500 hit rates plus average / median / best / worst rank.
- **Settings** — manual sliders for the six scoring weights, persisted to `localStorage`.

## Scoring formula

```
finalScore = 0.35 * positionScore
           + 0.25 * chainScore
           + 0.15 * recencyScore
           + 0.10 * gapScore
           + 0.10 * sumScore
           + 0.05 * patternScore
```

Each sub-score is normalized to 0–100 across all candidates before being weighted.

## Project structure

```
app/                Next.js App Router pages
  page.tsx            Dashboard
  history/            History page
  analyzer/           Analyzer page
  prediction/         Prediction page
  backtest/           Backtest page
  settings/           Settings page
components/         Reusable UI (Sidebar, CandidateTable, ScoreBreakdown, ...)
lib/                Pure logic (parser, analyzer, scoring, backtest, settings)
data/history.json   Sample historical draws (zero-padded, parsed to "0000".."9999")
types/index.ts      Shared TypeScript types
```

## Data format

`data/history.json` holds an array of:

```json
{ "date": "YYYY-MM-DD", "market": "HK", "result": "4729" }
```

Results that lose their leading zero (e.g. `123` or numeric values) are zero-padded to 4 digits by the parser.

## Run

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```
