import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Line, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

type Sensitivity = {
  top_pct_values: number[];
  cost_bps_values: number[];
  turnover_values: number[];
  top_vs_cost_sharpe: number[][];
  top_vs_turnover_sharpe: number[][];
  cost_sweep: { cost_bps: number; sharpe: number }[];
};

interface SensitivityHeatmapsProps {
  analysis: Sensitivity;
}

interface HeatmapProps {
  title: string;
  rows: number[];
  cols: number[];
  values: number[][];
  rowLabel: string;
  colLabel: string;
}

function fmtTopPct(value: number) {
  return `${(value * 100).toFixed(0)}%`;
}

function fmtNumber(value: number) {
  return Number.isFinite(value) ? value.toFixed(2) : "0.00";
}

function heatColor(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) return "rgba(51, 65, 85, 0.45)";
  if (max <= min) return "rgba(14, 116, 144, 0.35)";
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const hue = 10 + ratio * 130;
  return `hsl(${hue}, 70%, 28%)`;
}

function Heatmap({ title, rows, cols, values, rowLabel, colLabel }: HeatmapProps) {
  const flat = values.flat().filter((v) => Number.isFinite(v));
  const min = flat.length ? Math.min(...flat) : 0;
  const max = flat.length ? Math.max(...flat) : 1;

  return (
    <div className="rounded-lg border border-slate-800/50 bg-slate-900/40 p-4">
      <div className="mb-3 text-sm text-slate-200">{title}</div>
      <div className="mb-2 text-xs text-slate-500">
        {rowLabel} vs {colLabel}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="border border-slate-800/50 px-2 py-1 text-left text-slate-400">{rowLabel}</th>
              {cols.map((col) => (
                <th key={col} className="border border-slate-800/50 px-2 py-1 text-right text-slate-400">
                  {colLabel === "Top Quantile" ? fmtTopPct(col) : col.toFixed(2)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row}>
                <td className="border border-slate-800/50 px-2 py-1 text-slate-300">
                  {rowLabel === "Top Quantile" ? fmtTopPct(row) : row.toFixed(2)}
                </td>
                {cols.map((col, j) => (
                  <td
                    key={`${row}-${col}`}
                    className="border border-slate-800/50 px-2 py-1 text-right font-mono text-slate-100"
                    style={{ backgroundColor: heatColor(values?.[i]?.[j] ?? 0, min, max) }}
                  >
                    {fmtNumber(values?.[i]?.[j] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-[11px] text-slate-500">
        Color scale spans Sharpe from {fmtNumber(min)} to {fmtNumber(max)}.
      </div>
    </div>
  );
}

export function SensitivityHeatmaps({ analysis }: SensitivityHeatmapsProps) {
  const hasData = (analysis.top_pct_values?.length ?? 0) > 0;
  if (!hasData) {
    return (
      <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
        <CardContent className="py-6 text-sm text-slate-400">No sensitivity analysis available.</CardContent>
      </Card>
    );
  }

  const costSweep = (analysis.cost_sweep ?? []).map((row) => ({
    cost: row.cost_bps,
    sharpe: row.sharpe,
  }));

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Sensitivity / Robustness Study</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Heatmap
          title="Top Quantile vs Transaction Cost (Sharpe)"
          rows={analysis.top_pct_values ?? []}
          cols={analysis.cost_bps_values ?? []}
          values={analysis.top_vs_cost_sharpe ?? []}
          rowLabel="Top Quantile"
          colLabel="Cost (bps)"
        />
        <Heatmap
          title="Top Quantile vs Turnover Cap (Sharpe)"
          rows={analysis.top_pct_values ?? []}
          cols={analysis.turnover_values ?? []}
          values={analysis.top_vs_turnover_sharpe ?? []}
          rowLabel="Top Quantile"
          colLabel="Turnover Cap"
        />
        <div className="rounded-lg border border-slate-800/50 bg-slate-900/40 p-4">
          <div className="mb-3 text-sm text-slate-200">Cost Assumption Sweep</div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={costSweep} margin={{ top: 8, right: 24, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="cost" stroke="#64748b" />
                <YAxis stroke="#64748b" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: "8px",
                    color: "#fff",
                  }}
                />
                <Line type="monotone" dataKey="sharpe" stroke="#22d3ee" strokeWidth={2.5} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
