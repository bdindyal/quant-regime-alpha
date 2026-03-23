import { Card, CardContent } from '@/app/components/ui/card';
import { TrendingUp, TrendingDown } from 'lucide-react';

interface MetricCardProps {
  title: string;
  value: string;
  change?: string;
  trend?: 'up' | 'down';
  description?: string;
}

export function MetricCard({ title, value, change, trend, description }: MetricCardProps) {
  return (
    <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
      <CardContent className="p-6">
        <div className="mb-2 text-xs text-slate-500">{title}</div>
        <div className="mb-2 text-2xl text-white">{value}</div>
        {change && (
          <div className="mb-1 flex items-center gap-1.5">
            {trend === 'up' ? (
              <TrendingUp className="size-4 text-green-400" />
            ) : (
              <TrendingDown className="size-4 text-red-400" />
            )}
            <span className={`text-sm ${trend === 'up' ? 'text-green-400' : 'text-red-400'}`}>
              {change}
            </span>
          </div>
        )}
        {description && <div className="text-xs text-slate-500">{description}</div>}
      </CardContent>
    </Card>
  );
}
