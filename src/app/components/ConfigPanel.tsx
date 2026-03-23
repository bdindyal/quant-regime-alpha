import { useState } from "react";
import { Card } from "@/app/components/ui/card";
import { Label } from "@/app/components/ui/label";
import { Input } from "@/app/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/app/components/ui/select";
import { Button } from "@/app/components/ui/button";
import { Switch } from "@/app/components/ui/switch";
import { Slider } from "@/app/components/ui/slider";
import { Separator } from "@/app/components/ui/separator";
import { Calendar, Database, Settings2, Play, SlidersHorizontal } from "lucide-react";

export type BacktestConfigValues = {
  startDate: string;
  endDate: string;
  dataSource: string;
  forceRefresh: boolean;
  longShort: boolean;
  tickers: string;
  topQuantile: number;
  transactionCost: number;
  regimeMethod: string;
  modelType: string;
  betaNeutral: boolean;
  maxWeight: number;
  maxTurnover: number;
  slippageBps: number;
  borrowBps: number;
  minAdv: number;
};

interface ConfigPanelProps {
  onRunBacktest: (config: BacktestConfigValues) => void;
  isRunning?: boolean;
  onCancelBacktest?: () => void;
}

export function ConfigPanel({ onRunBacktest, isRunning = false, onCancelBacktest }: ConfigPanelProps) {
  const currentYear = new Date().getFullYear();
  const defaultEndDate = `${currentYear}-01-01`;
  const defaultStartDate = `${currentYear - 5}-01-01`;

  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [dataSource, setDataSource] = useState("stooq");
  const [forceRefresh, setForceRefresh] = useState(false);
  const [longShort, setLongShort] = useState(true);
  const [tickers, setTickers] = useState("");
  const [topQuantile, setTopQuantile] = useState([20]);
  const [transactionCost, setTransactionCost] = useState([10]);
  const [regimeMethod, setRegimeMethod] = useState("vol");
  const [modelType, setModelType] = useState("ridge");
  const [betaNeutral, setBetaNeutral] = useState(false);
  const [maxWeight, setMaxWeight] = useState([0]);
  const [maxTurnover, setMaxTurnover] = useState([0]);
  const [slippageBps, setSlippageBps] = useState([0]);
  const [borrowBps, setBorrowBps] = useState([0]);
  const [minAdv, setMinAdv] = useState([0]);

  return (
    <Card className="bg-slate-900/50 border-slate-800 p-6">
      <div className="flex items-center gap-3 mb-6">
        <Settings2 className="size-5 text-blue-400" />
        <h2 className="text-lg font-semibold text-white">Backtest Configuration</h2>
      </div>

      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Calendar className="size-4" />
            <span className="font-medium">Date Range</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="start-date" className="text-xs text-slate-400">Start</Label>
              <Input
                id="start-date"
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-slate-950/50 border-slate-700 text-white"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="end-date" className="text-xs text-slate-400">End</Label>
              <Input
                id="end-date"
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-slate-950/50 border-slate-700 text-white"
              />
            </div>
          </div>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Database className="size-4" />
            <span className="font-medium">Data Source</span>
          </div>
          <Select value={dataSource} onValueChange={setDataSource}>
            <SelectTrigger className="bg-slate-950/50 border-slate-700 text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="stooq">Stooq (free)</SelectItem>
              <SelectItem value="yfinance">Yahoo Finance</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center justify-between">
            <Label htmlFor="force-refresh" className="text-xs text-slate-400">Force Refresh (ignore cache)</Label>
            <Switch
              id="force-refresh"
              checked={forceRefresh}
              onCheckedChange={setForceRefresh}
            />
          </div>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-3">
          <Label htmlFor="tickers" className="text-sm text-slate-300">Tickers (comma-separated, optional)</Label>
          <textarea
            id="tickers"
            value={tickers}
            onChange={(e) => setTickers(e.target.value)}
            rows={3}
            placeholder="Enter tickers (e.g., AAPL, MSFT, NVDA)"
            className="w-full bg-slate-950/50 border border-slate-700 rounded-md p-3 text-white text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-blue-500/50"
          />
          <p className="text-xs text-slate-500">
            Leave blank to use default 100+ liquid equity universe.
          </p>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <SlidersHorizontal className="size-4" />
            <span className="font-medium">Model & Regime</span>
          </div>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label className="text-xs text-slate-400">Regime Method</Label>
              <Select value={regimeMethod} onValueChange={setRegimeMethod}>
                <SelectTrigger className="bg-slate-950/50 border-slate-700 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vol">Volatility</SelectItem>
                  <SelectItem value="trend">Trend</SelectItem>
                  <SelectItem value="vol_trend">Vol + Trend</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-slate-400">Model</Label>
              <Select value={modelType} onValueChange={setModelType}>
                <SelectTrigger className="bg-slate-950/50 border-slate-700 text-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ridge">Ridge (linear)</SelectItem>
                  <SelectItem value="gbrt">Gradient Boosting</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="long-short" className="text-xs text-slate-400">Long / Short</Label>
              <Switch
                id="long-short"
                checked={longShort}
                onCheckedChange={setLongShort}
              />
            </div>

            <div className="flex items-center justify-between">
              <Label htmlFor="beta-neutral" className="text-xs text-slate-400">Beta Neutral</Label>
              <Switch
                id="beta-neutral"
                checked={betaNeutral}
                onCheckedChange={setBetaNeutral}
              />
            </div>
          </div>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Top Quantile</Label>
              <span className="text-sm text-blue-400 font-medium">{topQuantile[0]}%</span>
            </div>
            <Slider
              value={topQuantile}
              onValueChange={setTopQuantile}
              min={5}
              max={30}
              step={5}
              className="py-2"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Transaction Cost (bps)</Label>
              <span className="text-sm text-blue-400 font-medium">{transactionCost[0]}</span>
            </div>
            <Slider
              value={transactionCost}
              onValueChange={setTransactionCost}
              min={5}
              max={50}
              step={5}
              className="py-2"
            />
          </div>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <SlidersHorizontal className="size-4" />
            <span className="font-medium">Risk & Execution</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Max Weight per Name</Label>
              <span className="text-sm text-blue-400 font-medium">
                {maxWeight[0] === 0 ? "Off" : `${maxWeight[0]}%`}
              </span>
            </div>
            <Slider
              value={maxWeight}
              onValueChange={setMaxWeight}
              min={0}
              max={20}
              step={1}
              className="py-2"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Max Turnover</Label>
              <span className="text-sm text-blue-400 font-medium">
                {maxTurnover[0] === 0 ? "Off" : maxTurnover[0].toFixed(1)}
              </span>
            </div>
            <Slider
              value={maxTurnover}
              onValueChange={setMaxTurnover}
              min={0}
              max={2}
              step={0.1}
              className="py-2"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Slippage (bps)</Label>
              <span className="text-sm text-blue-400 font-medium">{slippageBps[0]}</span>
            </div>
            <Slider
              value={slippageBps}
              onValueChange={setSlippageBps}
              min={0}
              max={50}
              step={1}
              className="py-2"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Borrow (bps annualized)</Label>
              <span className="text-sm text-blue-400 font-medium">{borrowBps[0]}</span>
            </div>
            <Slider
              value={borrowBps}
              onValueChange={setBorrowBps}
              min={0}
              max={50}
              step={1}
              className="py-2"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm text-slate-300">Min 20d ADV</Label>
              <span className="text-sm text-blue-400 font-medium">
                {minAdv[0] === 0 ? "Off" : `$${minAdv[0]}MM`}
              </span>
            </div>
            <Slider
              value={minAdv}
              onValueChange={setMinAdv}
              min={0}
              max={200}
              step={5}
              className="py-2"
            />
          </div>
        </div>

        <Separator className="bg-slate-800" />

        <div className="space-y-2">
          <Button
            onClick={() =>
              onRunBacktest({
                startDate,
                endDate,
                dataSource,
                forceRefresh,
                longShort,
                tickers,
                topQuantile: topQuantile[0],
                transactionCost: transactionCost[0],
                regimeMethod,
                modelType,
                betaNeutral,
                maxWeight: maxWeight[0] / 100,
                maxTurnover: maxTurnover[0],
                slippageBps: slippageBps[0],
                borrowBps: borrowBps[0],
                minAdv: minAdv[0] * 1_000_000,
              })
            }
            disabled={isRunning}
            className="w-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white shadow-lg"
          >
            <Play className="mr-2 size-4" />
            {isRunning ? "Running..." : "Run Backtest"}
          </Button>
          {isRunning && onCancelBacktest && (
            <Button
              variant="outline"
              onClick={onCancelBacktest}
              className="w-full border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20 hover:text-red-200"
            >
              Stop Backtest
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
