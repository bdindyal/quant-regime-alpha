import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Line, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";

type AlphaDecay = {
  horizons_days: number[];
  horizons_weeks: number[];
  aggregate_ic: number[];
  aggregate_abs_ic: number[];
  per_feature: Record<string, number[]>;
};

interface AlphaDecayChartProps {
  analysis: AlphaDecay;
}

function featureLabel(name: string) {
  return name.replace(/_/g, " ");
}

export function AlphaDecayChart({ analysis }: AlphaDecayChartProps) {
  const horizons = analysis.horizons_days ?? [];
  if (horizons.length === 0) {
    return (
      <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
        <CardContent className="py-6 text-sm text-slate-400">No alpha-decay data available.</CardContent>
      </Card>
    );
  }

  const topFeatures = Object.entries(analysis.per_feature ?? {})
    .map(([feature, values]) => ({
      feature,
      score: values.reduce((acc, value) => acc + Math.abs(value), 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.feature);

  const data = horizons.map((horizon, idx) => {
    const row: Record<string, string | number> = {
      horizon: `${horizon}d`,
      aggregateAbsIC: analysis.aggregate_abs_ic?.[idx] ?? 0,
      aggregateIC: analysis.aggregate_ic?.[idx] ?? 0,
    };
    for (const feature of topFeatures) {
      row[feature] = analysis.per_feature?.[feature]?.[idx] ?? 0;
    }
    return row;
  });

  const colors = ["#22d3ee", "#a78bfa", "#f59e0b"];

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Alpha Decay (IC by Horizon)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="h-[360px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 24, left: 12, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="horizon" stroke="#64748b" />
              <YAxis stroke="#64748b" />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  border: "1px solid #334155",
                  borderRadius: "8px",
                  color: "#fff",
                }}
              />
              <Legend />
              <Line type="monotone" dataKey="aggregateAbsIC" stroke="#06b6d4" strokeWidth={2.5} name="Aggregate |IC|" />
              <Line type="monotone" dataKey="aggregateIC" stroke="#94a3b8" strokeWidth={2} strokeDasharray="4 4" name="Aggregate IC" />
              {topFeatures.map((feature, idx) => (
                <Line
                  key={feature}
                  type="monotone"
                  dataKey={feature}
                  stroke={colors[idx % colors.length]}
                  strokeWidth={2}
                  dot={false}
                  name={featureLabel(feature)}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="text-xs text-slate-500">
          Higher absolute IC indicates stronger cross-sectional predictive power at that horizon.
        </div>
      </CardContent>
    </Card>
  );
}
