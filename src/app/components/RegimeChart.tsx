import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';

type RegimePoint = {
  date: string;
  spy: number;
  vol: number;
  regime: string;
  bgHigh: number | null;
};

interface RegimeChartProps {
  data: RegimePoint[];
  volThreshold?: number;
}

export function RegimeChart({ data, volThreshold = 20 }: RegimeChartProps) {
  return (
    <div className="w-full">
      <div className="h-[390px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: 72, left: 20, bottom: 5 }}>
          <defs>
            <linearGradient id="colorHighVol" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#f97316" stopOpacity={0.15}/>
              <stop offset="95%" stopColor="#f97316" stopOpacity={0.05}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis 
            dataKey="date" 
            stroke="#64748b"
            style={{ fontSize: '12px' }}
          />
          <YAxis 
            yAxisId="left"
            stroke="#64748b"
            style={{ fontSize: '12px' }}
            label={{ value: 'SPY Price', angle: -90, position: 'insideLeft', style: { fill: '#64748b' } }}
          />
          <YAxis 
            yAxisId="right"
            orientation="right"
            stroke="#64748b"
            style={{ fontSize: '12px' }}
            label={{ value: '30d Volatility (%)', angle: 90, position: 'insideRight', style: { fill: '#64748b' } }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#0f172a',
              border: '1px solid #334155',
              borderRadius: '8px',
              color: '#fff',
            }}
            formatter={(value: any, name: string) => {
              if (name === 'SPY Price') return [`$${value}`, name];
              if (name === 'Volatility') return [`${value}%`, name];
              return [value, name];
            }}
          />
          
          {/* High volatility regime shading */}
          <Area
            yAxisId="left"
            type="monotone"
            dataKey="bgHigh"
            fill="url(#colorHighVol)"
            stroke="none"
            name="High Vol Regime"
            fillOpacity={1}
          />
          
          {/* Volatility threshold reference line */}
          <ReferenceLine 
            yAxisId="right" 
            y={volThreshold} 
            stroke="#f97316" 
            strokeDasharray="3 3" 
          />
          
          {/* SPY price line */}
          <Line
            yAxisId="left"
            type="monotone"
            dataKey="spy"
            stroke="#06b6d4"
            strokeWidth={2.5}
            dot={false}
            name="SPY Price"
          />
          
          {/* Volatility line */}
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="vol"
            stroke="#a855f7"
            strokeWidth={2}
            dot={false}
            name="Volatility"
            strokeDasharray="5 5"
          />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pb-1 text-xs">
        <div className="flex items-center gap-2">
          <div className="size-3 rounded-sm bg-cyan-500" />
          <span className="text-slate-400">SPY Price</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="size-3 rounded-sm border-2 border-dashed border-purple-500" />
          <span className="text-slate-400">30d Volatility</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="size-3 rounded-sm bg-orange-500/20" />
          <span className="text-slate-400">High Volatility Regime</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-0 w-5 border-t-2 border-dashed border-orange-400" />
          <span className="text-slate-400">High Vol Threshold ({volThreshold.toFixed(1)}%)</span>
        </div>
      </div>
    </div>
  );
}
