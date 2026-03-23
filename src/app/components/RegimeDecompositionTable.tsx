import { Card, CardContent, CardHeader, CardTitle } from "@/app/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/app/components/ui/table";

type RegimeRow = {
  regime: string;
  periods: number;
  share: number;
  CAGR: number;
  Sharpe: number;
  "Max Drawdown": number;
  "Hit Rate": number;
};

type RegimeDecomposition = {
  regimes: string[];
  rows: RegimeRow[];
};

interface RegimeDecompositionTableProps {
  aware?: RegimeDecomposition | null;
  naive?: RegimeDecomposition | null;
}

function pct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function num(value: number) {
  return value.toFixed(2);
}

function labelize(value: string) {
  return value.replace(/_/g, " ");
}

export function RegimeDecompositionTable({ aware, naive }: RegimeDecompositionTableProps) {
  const awareRows = aware?.rows ?? [];
  const naiveMap = new Map((naive?.rows ?? []).map((row) => [row.regime, row]));

  if (awareRows.length === 0) {
    return (
      <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
        <CardContent className="py-6 text-sm text-slate-400">No regime decomposition available.</CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Regime Performance Decomposition</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-lg border border-slate-800/50">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-800/50 bg-slate-950/50">
                <TableHead className="text-slate-300">Regime</TableHead>
                <TableHead className="text-right text-slate-300">Share</TableHead>
                <TableHead className="text-right text-slate-300">Aware Sharpe</TableHead>
                <TableHead className="text-right text-slate-300">Naive Sharpe</TableHead>
                <TableHead className="text-right text-slate-300">Delta Sharpe</TableHead>
                <TableHead className="text-right text-slate-300">Aware MDD</TableHead>
                <TableHead className="text-right text-slate-300">Naive MDD</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {awareRows.map((row) => {
                const naiveRow = naiveMap.get(row.regime);
                const awareSharpe = row.Sharpe ?? 0;
                const naiveSharpe = naiveRow?.Sharpe ?? 0;
                const delta = awareSharpe - naiveSharpe;
                return (
                  <TableRow key={row.regime} className="border-slate-800/50 hover:bg-slate-800/30">
                    <TableCell className="text-slate-200">{labelize(row.regime)}</TableCell>
                    <TableCell className="text-right font-mono text-slate-300">{pct(row.share ?? 0)}</TableCell>
                    <TableCell className="text-right font-mono text-cyan-300">{num(awareSharpe)}</TableCell>
                    <TableCell className="text-right font-mono text-slate-300">{num(naiveSharpe)}</TableCell>
                    <TableCell className={`text-right font-mono ${delta >= 0 ? "text-green-400" : "text-red-400"}`}>
                      {num(delta)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-cyan-300">{pct(row["Max Drawdown"] ?? 0)}</TableCell>
                    <TableCell className="text-right font-mono text-slate-300">{pct(naiveRow?.["Max Drawdown"] ?? 0)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
