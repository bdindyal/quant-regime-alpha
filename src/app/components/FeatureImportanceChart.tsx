import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type FeatureImportance = {
  features: string[];
  values: number[];
};

interface FeatureImportanceChartProps {
  aware?: FeatureImportance | null;
  naive?: FeatureImportance | null;
  title?: string;
}

const FEATURE_DISPLAY_NAMES: Record<string, string> = {
  momentum_60_5: "12M-1W Momentum (60d->5d)",
  reversal_5d: "5D Reversal",
  vol_20d: "20D Realized Vol",
  ret_z_20d: "Return Z-Score (20D)",
  vol_z_20d: "Volume Z-Score (20D)",
};

function formatLabel(label: string) {
  if (FEATURE_DISPLAY_NAMES[label]) {
    return FEATURE_DISPLAY_NAMES[label];
  }
  return label
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function FeatureImportanceChart({
  aware,
  naive,
  title = "Feature Importance",
}: FeatureImportanceChartProps) {
  const awareMap = new Map((aware?.features ?? []).map((feature, idx) => [feature, aware?.values[idx] ?? 0]));
  const naiveMap = new Map((naive?.features ?? []).map((feature, idx) => [feature, naive?.values[idx] ?? 0]));

  const rankedFeatures = Array.from(new Set([...awareMap.keys(), ...naiveMap.keys()]))
    .map((feature) => ({
      feature,
      score: Math.max(awareMap.get(feature) ?? 0, naiveMap.get(feature) ?? 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10)
    .map((entry) => entry.feature);

  const data = rankedFeatures.map((feature) => ({
    feature: formatLabel(feature),
    regimeAware: Number((awareMap.get(feature) ?? 0).toFixed(4)),
    naive: Number((naiveMap.get(feature) ?? 0).toFixed(4)),
  }));

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800/50 bg-slate-900/50 p-4 text-sm text-slate-400">
        Feature importance is not available for this run.
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-800/50 bg-slate-900/50 p-4">
      <div className="mb-3 text-sm text-slate-200">{title}</div>
      <div className="h-[360px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 8, right: 30, left: 30, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis type="number" stroke="#64748b" style={{ fontSize: "12px" }} />
            <YAxis dataKey="feature" type="category" width={130} stroke="#64748b" style={{ fontSize: "12px" }} />
            <Tooltip
              contentStyle={{
                backgroundColor: "#0f172a",
                border: "1px solid #334155",
                borderRadius: "8px",
                color: "#fff",
              }}
            />
            <Legend wrapperStyle={{ color: "#94a3b8" }} />
            <Bar dataKey="naive" fill="#64748b" name="Naive" radius={[0, 4, 4, 0]} />
            <Bar dataKey="regimeAware" fill="#06b6d4" name="Regime-Aware" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
