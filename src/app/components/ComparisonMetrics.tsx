import { Card, CardContent, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/app/components/ui/table';
import { Badge } from '@/app/components/ui/badge';
import { TrendingUp, TrendingDown } from 'lucide-react';

type Metrics = Record<string, number>;

interface ComparisonMetricsProps {
  awareMetrics: Metrics;
  naiveMetrics: Metrics;
  awareOosMetrics?: Metrics | null;
  naiveOosMetrics?: Metrics | null;
  oosLabel?: string;
  awareBeta?: number;
  naiveBeta?: number;
  awareNeutralMetrics?: Metrics | null;
  naiveNeutralMetrics?: Metrics | null;
  awareSharpeCI?: [number, number] | null;
}

function formatPct(value: number) {
  return `${(value * 100).toFixed(1)}%`;
}

function formatNumber(value: number) {
  return value.toFixed(2);
}

export function ComparisonMetrics({
  awareMetrics,
  naiveMetrics,
  awareOosMetrics,
  naiveOosMetrics,
  oosLabel = 'Out-of-sample (last 52 rebalances)',
  awareBeta = 0,
  naiveBeta = 0,
  awareNeutralMetrics,
  naiveNeutralMetrics,
  awareSharpeCI,
}: ComparisonMetricsProps) {
  const rows = [
    {
      metric: 'CAGR',
      naive: formatPct(naiveMetrics.CAGR ?? 0),
      regimeAware: formatPct(awareMetrics.CAGR ?? 0),
      improvement: formatPct((awareMetrics.CAGR ?? 0) - (naiveMetrics.CAGR ?? 0)),
      better: (awareMetrics.CAGR ?? 0) >= (naiveMetrics.CAGR ?? 0),
    },
    {
      metric: 'Sharpe Ratio',
      naive: formatNumber(naiveMetrics.Sharpe ?? 0),
      regimeAware: formatNumber(awareMetrics.Sharpe ?? 0),
      improvement: formatNumber((awareMetrics.Sharpe ?? 0) - (naiveMetrics.Sharpe ?? 0)),
      better: (awareMetrics.Sharpe ?? 0) >= (naiveMetrics.Sharpe ?? 0),
    },
    {
      metric: 'Max Drawdown',
      naive: formatPct(naiveMetrics["Max Drawdown"] ?? 0),
      regimeAware: formatPct(awareMetrics["Max Drawdown"] ?? 0),
      improvement: formatPct((awareMetrics["Max Drawdown"] ?? 0) - (naiveMetrics["Max Drawdown"] ?? 0)),
      better: (awareMetrics["Max Drawdown"] ?? 0) >= (naiveMetrics["Max Drawdown"] ?? 0),
    },
    {
      metric: 'Hit Rate',
      naive: formatPct(naiveMetrics["Hit Rate"] ?? 0),
      regimeAware: formatPct(awareMetrics["Hit Rate"] ?? 0),
      improvement: formatPct((awareMetrics["Hit Rate"] ?? 0) - (naiveMetrics["Hit Rate"] ?? 0)),
      better: (awareMetrics["Hit Rate"] ?? 0) >= (naiveMetrics["Hit Rate"] ?? 0),
    },
    {
      metric: 'Turnover',
      naive: formatPct(naiveMetrics.Turnover ?? 0),
      regimeAware: formatPct(awareMetrics.Turnover ?? 0),
      improvement: formatPct((awareMetrics.Turnover ?? 0) - (naiveMetrics.Turnover ?? 0)),
      better: (awareMetrics.Turnover ?? 0) <= (naiveMetrics.Turnover ?? 0),
    },
    {
      metric: 'Beta to SPY',
      naive: formatNumber(naiveBeta),
      regimeAware: formatNumber(awareBeta),
      improvement: formatNumber(awareBeta - naiveBeta),
      better: Math.abs(awareBeta) <= Math.abs(naiveBeta),
    },
    {
      metric: 'Sharpe (Beta-Adj)',
      naive: formatNumber(naiveNeutralMetrics?.Sharpe ?? 0),
      regimeAware: formatNumber(awareNeutralMetrics?.Sharpe ?? 0),
      improvement: formatNumber((awareNeutralMetrics?.Sharpe ?? 0) - (naiveNeutralMetrics?.Sharpe ?? 0)),
      better: (awareNeutralMetrics?.Sharpe ?? 0) >= (naiveNeutralMetrics?.Sharpe ?? 0),
    },
  ];

  const oosRows =
    awareOosMetrics && naiveOosMetrics
      ? [
          {
            metric: 'CAGR',
            naive: formatPct(naiveOosMetrics.CAGR ?? 0),
            regimeAware: formatPct(awareOosMetrics.CAGR ?? 0),
            improvement: formatPct((awareOosMetrics.CAGR ?? 0) - (naiveOosMetrics.CAGR ?? 0)),
            better: (awareOosMetrics.CAGR ?? 0) >= (naiveOosMetrics.CAGR ?? 0),
          },
          {
            metric: 'Sharpe Ratio',
            naive: formatNumber(naiveOosMetrics.Sharpe ?? 0),
            regimeAware: formatNumber(awareOosMetrics.Sharpe ?? 0),
            improvement: formatNumber((awareOosMetrics.Sharpe ?? 0) - (naiveOosMetrics.Sharpe ?? 0)),
            better: (awareOosMetrics.Sharpe ?? 0) >= (naiveOosMetrics.Sharpe ?? 0),
          },
          {
            metric: 'Max Drawdown',
            naive: formatPct(naiveOosMetrics['Max Drawdown'] ?? 0),
            regimeAware: formatPct(awareOosMetrics['Max Drawdown'] ?? 0),
            improvement: formatPct((awareOosMetrics['Max Drawdown'] ?? 0) - (naiveOosMetrics['Max Drawdown'] ?? 0)),
            better: (awareOosMetrics['Max Drawdown'] ?? 0) >= (naiveOosMetrics['Max Drawdown'] ?? 0),
          },
          {
            metric: 'Hit Rate',
            naive: formatPct(naiveOosMetrics['Hit Rate'] ?? 0),
            regimeAware: formatPct(awareOosMetrics['Hit Rate'] ?? 0),
            improvement: formatPct((awareOosMetrics['Hit Rate'] ?? 0) - (naiveOosMetrics['Hit Rate'] ?? 0)),
            better: (awareOosMetrics['Hit Rate'] ?? 0) >= (naiveOosMetrics['Hit Rate'] ?? 0),
          },
          {
            metric: 'Turnover',
            naive: formatPct(naiveOosMetrics.Turnover ?? 0),
            regimeAware: formatPct(awareOosMetrics.Turnover ?? 0),
            improvement: formatPct((awareOosMetrics.Turnover ?? 0) - (naiveOosMetrics.Turnover ?? 0)),
            better: (awareOosMetrics.Turnover ?? 0) <= (naiveOosMetrics.Turnover ?? 0),
          },
        ]
      : [];

  const sharpeChange = (awareMetrics.Sharpe ?? 0) - (naiveMetrics.Sharpe ?? 0);
  const drawdownChange =
    (awareMetrics['Max Drawdown'] ?? 0) - (naiveMetrics['Max Drawdown'] ?? 0);

  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardHeader>
        <CardTitle className="text-white">Performance Metrics Comparison</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-lg border border-slate-800/50">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-800/50 bg-slate-950/50">
                <TableHead className="text-slate-300">Metric</TableHead>
                <TableHead className="text-slate-300">Naive Strategy</TableHead>
                <TableHead className="text-slate-300">Regime-Aware</TableHead>
                <TableHead className="text-right text-slate-300">Improvement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={index} className="border-slate-800/50 hover:bg-slate-800/30">
                  <TableCell className="text-slate-200">{row.metric}</TableCell>
                  <TableCell className="font-mono text-slate-400">{row.naive}</TableCell>
                  <TableCell className="font-mono text-cyan-400">{row.regimeAware}</TableCell>
                  <TableCell className="text-right">
                    <Badge 
                      className={`gap-1 ${
                        row.better 
                          ? 'bg-green-500/20 text-green-400 border-green-500/30' 
                          : 'bg-red-500/20 text-red-400 border-red-500/30'
                      }`}
                    >
                      {row.better ? (
                        <TrendingUp className="size-3" />
                      ) : (
                        <TrendingDown className="size-3" />
                      )}
                      {row.improvement}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {oosRows.length > 0 && (
          <div className="mt-6 overflow-hidden rounded-lg border border-slate-800/50">
            <Table>
              <TableHeader>
                <TableRow className="border-slate-800/50 bg-slate-950/50">
                  <TableHead className="text-slate-300">{oosLabel}</TableHead>
                  <TableHead className="text-slate-300">Naive Strategy</TableHead>
                  <TableHead className="text-slate-300">Regime-Aware</TableHead>
                  <TableHead className="text-right text-slate-300">Improvement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {oosRows.map((row, index) => (
                  <TableRow key={`oos-${index}`} className="border-slate-800/50 hover:bg-slate-800/30">
                    <TableCell className="text-slate-200">{row.metric}</TableCell>
                    <TableCell className="font-mono text-slate-400">{row.naive}</TableCell>
                    <TableCell className="font-mono text-cyan-400">{row.regimeAware}</TableCell>
                    <TableCell className="text-right">
                      <Badge
                        className={`gap-1 ${
                          row.better
                            ? 'bg-green-500/20 text-green-400 border-green-500/30'
                            : 'bg-red-500/20 text-red-400 border-red-500/30'
                        }`}
                      >
                        {row.better ? (
                          <TrendingUp className="size-3" />
                        ) : (
                          <TrendingDown className="size-3" />
                        )}
                        {row.improvement}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        
        <div className="mt-6 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-4">
          <div className="mb-2 text-sm text-cyan-400">Key Takeaway</div>
          <p className="text-sm leading-relaxed text-slate-300">
            The regime-aware strategy shifts risk-adjusted performance by {formatNumber(sharpeChange)}{' '}
            Sharpe and changes max drawdown by {formatPct(drawdownChange)} versus the naive baseline.{' '}
            Use this to validate whether regime conditioning adds value beyond a single-model approach.
          </p>
          {awareSharpeCI && (
            <p className="mt-3 text-xs text-slate-400">
              Regime-aware Sharpe 90% CI: {formatNumber(awareSharpeCI[0])} to {formatNumber(awareSharpeCI[1])}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
