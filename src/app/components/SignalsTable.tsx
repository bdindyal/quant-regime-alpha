import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/app/components/ui/table';
import { Badge } from '@/app/components/ui/badge';
import { TrendingUp, TrendingDown } from 'lucide-react';

type Signal = {
  ticker: string;
  weight: number;
};

interface SignalsTableProps {
  signals: Signal[];
  date?: string | null;
  regime?: string | null;
  costBps?: number;
}

export function SignalsTable({ signals, date, regime, costBps = 10 }: SignalsTableProps) {
  const sorted = [...signals].sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

  const totalLong = sorted.filter((s) => s.weight > 0).reduce((acc, s) => acc + s.weight, 0);
  const totalShort = sorted.filter((s) => s.weight < 0).reduce((acc, s) => acc + Math.abs(s.weight), 0);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-slate-800/50">
        <Table>
          <TableHeader>
            <TableRow className="border-slate-800/50 bg-slate-950/50">
              <TableHead className="w-16 text-slate-300">Rank</TableHead>
              <TableHead className="text-slate-300">Ticker</TableHead>
              <TableHead className="text-right text-slate-300">Weight</TableHead>
              <TableHead className="text-right text-slate-300">Side</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((signal, index) => (
              <TableRow key={`${signal.ticker}-${index}`} className="border-slate-800/50 hover:bg-slate-800/30">
                <TableCell className="text-slate-400">
                  <Badge variant="outline" className="border-slate-700 text-slate-400">
                    #{index + 1}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="font-mono text-cyan-400">{signal.ticker}</div>
                </TableCell>
                <TableCell className="text-right">
                  <span className="font-mono text-sm text-slate-300">
                    {(signal.weight * 100).toFixed(2)}%
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {signal.weight >= 0 ? (
                      <>
                        <TrendingUp className="size-3 text-green-400" />
                        <span className="font-mono text-sm text-green-400">Long</span>
                      </>
                    ) : (
                      <>
                        <TrendingDown className="size-3 text-red-400" />
                        <span className="font-mono text-sm text-red-400">Short</span>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-800/50 bg-slate-900/30 p-4">
          <div className="mb-1 text-xs text-slate-500">Current Regime</div>
          <div className="font-mono text-xl text-cyan-400">{regime ?? '—'}</div>
          <div className="text-xs text-slate-500">{date ? `As of ${date}` : 'Latest rebalance'}</div>
        </div>
        <div className="rounded-lg border border-slate-800/50 bg-slate-900/30 p-4">
          <div className="mb-1 text-xs text-slate-500">Gross Exposure</div>
          <div className="font-mono text-xl text-slate-300">
            {((totalLong + totalShort) * 100).toFixed(0)}%
          </div>
          <div className="text-xs text-slate-500">
            Long {Math.round(totalLong * 100)}% / Short {Math.round(totalShort * 100)}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-800/50 bg-slate-900/30 p-4">
          <div className="mb-1 text-xs text-slate-500">Transaction Costs</div>
          <div className="font-mono text-xl text-orange-400">{costBps.toFixed(0)} bps</div>
          <div className="text-xs text-slate-500">Applied per rebalance</div>
        </div>
      </div>
    </div>
  );
}
