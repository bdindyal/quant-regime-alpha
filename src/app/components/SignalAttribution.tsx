import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/app/components/ui/table';
import { Badge } from '@/app/components/ui/badge';

interface SignalAttributionProps {
  features: string[];
  overall: number[];
  regimes: Record<string, number[]>;
  regimeOrder: string[];
  counts?: Record<string, number>;
}

function formatCorr(value: number) {
  if (!Number.isFinite(value)) return '0.00';
  return value.toFixed(2);
}

function colorClass(value: number) {
  if (value >= 0.05) return 'text-green-400';
  if (value <= -0.05) return 'text-red-400';
  return 'text-slate-300';
}

const FEATURE_DISPLAY_NAMES: Record<string, string> = {
  momentum_60_5: '12M-1W Momentum (60d->5d)',
  reversal_5d: '5D Reversal',
  vol_20d: '20D Realized Vol',
  ret_z_20d: 'Return Z-Score (20D)',
  vol_z_20d: 'Volume Z-Score (20D)',
};

function formatLabel(value: string) {
  if (FEATURE_DISPLAY_NAMES[value]) {
    return FEATURE_DISPLAY_NAMES[value];
  }
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function SignalAttribution({ features, overall, regimes, regimeOrder, counts }: SignalAttributionProps) {
  const regimeKeys = regimeOrder.length > 0 ? regimeOrder : Object.keys(regimes);
  const rows = features.map((feature, idx) => ({
    feature,
    overall: overall[idx] ?? 0,
    byRegime: regimeKeys.reduce<Record<string, number>>((acc, key) => {
      acc[key] = regimes[key]?.[idx] ?? 0;
      return acc;
    }, {}),
  }));

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Signal Attribution By Regime</CardTitle>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <Badge variant="outline" className="border-slate-700 text-slate-300">
            Overall samples: {counts?.overall ?? 0}
          </Badge>
          {regimeKeys.map((key) => (
            <Badge key={key} variant="outline" className="border-slate-700 text-slate-300">
              {formatLabel(key)}: {counts?.[key] ?? 0}
            </Badge>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-lg border border-slate-800/50">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-800/50 bg-slate-950/50">
                <TableHead className="text-slate-300">Feature</TableHead>
                <TableHead className="text-right text-slate-300">Overall IC</TableHead>
                {regimeKeys.map((key) => (
                  <TableHead key={key} className="text-right text-slate-300">
                    {formatLabel(key)} IC
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.feature} className="border-slate-800/50 hover:bg-slate-800/30">
                  <TableCell className="text-slate-200">{formatLabel(row.feature)}</TableCell>
                  <TableCell className={`text-right font-mono ${colorClass(row.overall)}`}>
                    {formatCorr(row.overall)}
                  </TableCell>
                  {regimeKeys.map((key) => (
                    <TableCell key={`${row.feature}-${key}`} className={`text-right font-mono ${colorClass(row.byRegime[key])}`}>
                      {formatCorr(row.byRegime[key])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="mt-4 text-sm text-slate-400">
          IC = correlation between each feature and next-week returns. Higher magnitude means stronger signal.
        </p>
      </CardContent>
    </Card>
  );
}
