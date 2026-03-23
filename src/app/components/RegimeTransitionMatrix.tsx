import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";

type TransitionAnalysis = {
  regimes: string[];
  transition_probs: number[][];
  stay_probability: Record<string, number>;
  expected_duration: Record<string, number>;
  overall_expected_duration: number;
};

interface RegimeTransitionMatrixProps {
  analysis: TransitionAnalysis;
}

function fmtPct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDays(value: number) {
  return `${value.toFixed(1)} bars`;
}

function labelize(value: string) {
  return value.replace(/_/g, " ");
}

export function RegimeTransitionMatrix({ analysis }: RegimeTransitionMatrixProps) {
  const regimes = analysis.regimes ?? [];

  if (regimes.length === 0) {
    return (
      <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
        <CardContent className="py-6 text-sm text-slate-400">No regime transition data available.</CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Regime Transition Matrix</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-hidden rounded-lg border border-slate-800/50">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-800/50 bg-slate-950/50">
                <TableHead className="text-slate-300">From \ To</TableHead>
                {regimes.map((regime) => (
                  <TableHead key={regime} className="text-right text-slate-300">
                    {labelize(regime)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {regimes.map((fromRegime, rowIdx) => (
                <TableRow key={fromRegime} className="border-slate-800/50 hover:bg-slate-800/30">
                  <TableCell className="text-slate-200">{labelize(fromRegime)}</TableCell>
                  {regimes.map((toRegime, colIdx) => (
                    <TableCell key={`${fromRegime}-${toRegime}`} className="text-right font-mono text-slate-300">
                      {fmtPct(analysis.transition_probs?.[rowIdx]?.[colIdx] ?? 0)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {regimes.map((regime) => (
            <div key={regime} className="rounded-lg border border-slate-800/50 bg-slate-800/30 p-3">
              <div className="text-xs text-slate-500">{labelize(regime)} stay probability</div>
              <div className="font-mono text-lg text-cyan-300">
                {fmtPct(analysis.stay_probability?.[regime] ?? 0)}
              </div>
              <div className="text-xs text-slate-500">
                Expected duration: {fmtDays(analysis.expected_duration?.[regime] ?? 0)}
              </div>
            </div>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          Overall expected regime duration: {fmtDays(analysis.overall_expected_duration ?? 0)}.
        </div>
      </CardContent>
    </Card>
  );
}
