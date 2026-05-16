"use client";

import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import { normalizeWeights } from "@/lib/scoring";
import { loadWeights, resetWeights, saveWeights } from "@/lib/settings";
import { DEFAULT_WEIGHTS, type ScoreWeights } from "@/types";

interface FieldDef {
  key: keyof ScoreWeights;
  label: string;
  description: string;
}

const FIELDS: FieldDef[] = [
  {
    key: "positionScore",
    label: "Position Score",
    description: "How likely each digit is to appear at its specific slot.",
  },
  {
    key: "chainScore",
    label: "Chain Score",
    description: "Adjacency / transition probability between digits in a draw.",
  },
  {
    key: "recencyScore",
    label: "Recency Score",
    description: "How recently each per-position digit has appeared.",
  },
  {
    key: "gapScore",
    label: "Gap Score",
    description: "Draws since this exact 4-digit number was last seen.",
  },
  {
    key: "sumScore",
    label: "Sum Score",
    description: "How typical the digit-sum is in the historical distribution.",
  },
  {
    key: "patternScore",
    label: "Pattern Score",
    description: "Odd/even, big/small and repeat-shape blend.",
  },
];

export default function SettingsPage() {
  const [weights, setWeights] = useState<ScoreWeights>(DEFAULT_WEIGHTS);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    setWeights(loadWeights());
  }, []);

  const total = useMemo(
    () =>
      weights.positionScore +
      weights.chainScore +
      weights.recencyScore +
      weights.gapScore +
      weights.sumScore +
      weights.patternScore,
    [weights]
  );

  const totalPct = total * 100;
  const totalTone = Math.abs(total - 1) < 0.001 ? "good" : Math.abs(total - 1) < 0.05 ? "warn" : "bad";

  const update = (key: keyof ScoreWeights, value: number) => {
    setWeights((w) => ({ ...w, [key]: Math.max(0, value) }));
    setSavedAt(null);
  };

  const onSave = () => {
    saveWeights(weights);
    setSavedAt(new Date().toLocaleTimeString());
  };

  const onNormalize = () => {
    setWeights((w) => normalizeWeights(w));
    setSavedAt(null);
  };

  const onReset = () => {
    setWeights(resetWeights());
    setSavedAt(new Date().toLocaleTimeString());
  };

  return (
    <>
      <PageHeader
        title="Settings"
        description="Tune the scoring formula. Weights are stored in your browser only."
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Total weight"
          value={`${totalPct.toFixed(0)}%`}
          hint="Should sum to 100%"
          tone={totalTone}
        />
        <StatCard
          label="Position weight"
          value={`${(weights.positionScore * 100).toFixed(0)}%`}
        />
        <StatCard label="Chain weight" value={`${(weights.chainScore * 100).toFixed(0)}%`} />
        <StatCard
          label="Saved"
          value={savedAt ? "Yes" : "Unsaved"}
          hint={savedAt ?? "Click Save to persist"}
          tone={savedAt ? "good" : "warn"}
        />
      </div>

      <div className="card space-y-4">
        {FIELDS.map((f) => {
          const v = weights[f.key];
          const pct = v * 100;
          return (
            <div key={f.key} className="space-y-1">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-gray-100">{f.label}</div>
                  <div className="text-xs text-gray-400">{f.description}</div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step={1}
                    min={0}
                    max={100}
                    value={Number(pct.toFixed(1))}
                    onChange={(e) => update(f.key, Number(e.target.value) / 100)}
                    className="input mono w-20 py-1 text-right text-xs"
                  />
                  <span className="text-xs text-gray-400">%</span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={pct}
                onChange={(e) => update(f.key, Number(e.target.value) / 100)}
                className="w-full accent-indigo-500"
              />
            </div>
          );
        })}

        <div className="flex flex-wrap gap-2 pt-2">
          <button onClick={onSave} className="btn-primary">
            Save weights
          </button>
          <button onClick={onNormalize} className="btn">
            Normalize to 100%
          </button>
          <button onClick={onReset} className="btn">
            Reset to defaults
          </button>
        </div>

        {Math.abs(total - 1) > 0.001 ? (
          <p className="text-xs text-amber-300">
            Total currently sums to {totalPct.toFixed(1)}%. Hit{" "}
            <span className="text-accent">Normalize</span> to scale all weights so they sum to
            100%.
          </p>
        ) : null}
      </div>
    </>
  );
}
