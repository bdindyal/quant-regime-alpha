import { useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

type PerformancePoint = {
  date: string;
  naive?: number;
  regimeAware?: number;
  regimeAwareLower?: number;
  regimeAwareUpper?: number;
};

interface PerformanceChartProps {
  data: PerformancePoint[];
}

export function PerformanceChart({ data }: PerformanceChartProps) {
  const xTicks = useMemo(() => {
    if (data.length <= 1) return data.map((d) => d.date);
    const targetTickCount = Math.min(8, data.length);
    const last = data.length - 1;
    const ticks: string[] = [];
    for (let i = 0; i < targetTickCount; i += 1) {
      const idx = Math.round((i * last) / (targetTickCount - 1));
      const date = data[idx]?.date;
      if (date && (ticks.length === 0 || ticks[ticks.length - 1] !== date)) {
        ticks.push(date);
      }
    }
    return ticks;
  }, [data]);

  return (
    <div className="h-[400px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 30, left: 28, bottom: 14 }}>
          <defs>
            <linearGradient id="colorNaive" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#64748b" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#64748b" stopOpacity={0}/>
            </linearGradient>
            <linearGradient id="colorRegime" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis 
            dataKey="date" 
            stroke="#64748b"
            style={{ fontSize: '12px' }}
            ticks={xTicks}
            interval={0}
            minTickGap={24}
            tickMargin={10}
            padding={{ left: 16, right: 8 }}
          />
          <YAxis 
            stroke="#64748b"
            style={{ fontSize: '12px' }}
            tickMargin={8}
            width={44}
            domain={[0, 'auto']}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
              color: '#fff',
            }}
          />
          <Legend 
            wrapperStyle={{ 
              paddingTop: '20px',
              color: '#94a3b8' 
            }}
          />
          <Line
            type="monotone"
            dataKey="naive"
            stroke="#64748b"
            strokeWidth={2}
            dot={false}
            name="Naive Single Model"
            fill="url(#colorNaive)"
          />
          <Line
            type="monotone"
            dataKey="regimeAwareUpper"
            stroke="#22d3ee"
            strokeWidth={1}
            dot={false}
            strokeOpacity={0.35}
            name="Regime-Aware 90% CI"
            legendType="none"
          />
          <Line
            type="monotone"
            dataKey="regimeAwareLower"
            stroke="#22d3ee"
            strokeWidth={1}
            dot={false}
            strokeOpacity={0.35}
            name="Regime-Aware 90% CI"
            legendType="none"
          />
          <Line
            type="monotone"
            dataKey="regimeAware"
            stroke="#06b6d4"
            strokeWidth={3}
            dot={false}
            name="Regime-Aware Strategy"
            fill="url(#colorRegime)"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
