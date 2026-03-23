import { useMemo, useRef, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/app/components/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/app/components/ui/card';
import { Badge } from '@/app/components/ui/badge';
import { Button } from '@/app/components/ui/button';
import { Activity, TrendingUp, BarChart3, Target, BookOpen, Play, Settings2, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { ConfigPanel, BacktestConfigValues } from '@/app/components/ConfigPanel';
import { RegimeBadge } from '@/app/components/RegimeBadge';
import { MetricCard } from '@/app/components/MetricCard';
import { PerformanceChart } from '@/app/components/PerformanceChart';
import { RegimeChart } from '@/app/components/RegimeChart';
import { ComparisonMetrics } from '@/app/components/ComparisonMetrics';
import { SignalsTable } from '@/app/components/SignalsTable';
import { SignalAttribution } from '@/app/components/SignalAttribution';
import { FeatureImportanceChart } from '@/app/components/FeatureImportanceChart';
import { RegimeTransitionMatrix } from '@/app/components/RegimeTransitionMatrix';
import { AlphaDecayChart } from '@/app/components/AlphaDecayChart';
import { SensitivityHeatmaps } from '@/app/components/SensitivityHeatmaps';
import { RegimeDecompositionTable } from '@/app/components/RegimeDecompositionTable';

type Series = { index: string[]; values: number[] };

type RegimeSeries = { index: string[]; values: string[] };

type RegimeResponse = {
  spy: Series;
  regime: RegimeSeries;
};

type BacktestResponse = {
  metrics: Record<string, number>;
  oos_metrics?: Record<string, number> | null;
  splits?: {
    train_start?: string;
    train_end?: string;
    test_start?: string;
    test_end?: string;
  } | null;
  beta?: number;
  neutral_metrics?: Record<string, number>;
  equity: Series;
  returns: Series;
  turnover: Series;
  neutral_equity?: Series;
  neutral_returns?: Series;
  ci?: {
    equity_lower: number[];
    equity_upper: number[];
    sharpe_ci: [number, number];
  } | null;
  feature_importance?: {
    features: string[];
    values: number[];
  } | null;
  regime_decomposition?: {
    regimes: string[];
    rows: Array<{
      regime: string;
      periods: number;
      share: number;
      CAGR: number;
      Sharpe: number;
      "Max Drawdown": number;
      "Hit Rate": number;
    }>;
  } | null;
  regime_transition?: {
    regimes: string[];
    transition_probs: number[][];
    transition_counts: number[][];
    stay_probability: Record<string, number>;
    expected_duration: Record<string, number>;
    overall_expected_duration: number;
  } | null;
  alpha_decay?: {
    horizons_days: number[];
    horizons_weeks: number[];
    aggregate_ic: number[];
    aggregate_abs_ic: number[];
    per_feature: Record<string, number[]>;
  } | null;
  capacity_estimate?: {
    estimated_capacity_usd: number;
    weight_limited_capacity_usd: number;
    turnover_limited_capacity_usd: number;
    assumptions: {
      participation_rate: number;
      horizon_days: number;
      avg_turnover: number;
      latest_rebalance: string;
    };
    top_capacity_constraints: Array<{ ticker: string; capacity_usd: number }>;
  } | null;
  sensitivity?: {
    top_pct_values: number[];
    cost_bps_values: number[];
    turnover_values: number[];
    top_vs_cost_sharpe: number[][];
    top_vs_turnover_sharpe: number[][];
    cost_sweep: Array<{ cost_bps: number; sharpe: number }>;
  } | null;
};

type SignalsResponse = {
  date: string | null;
  regime?: string;
  signals: { ticker: string; weight: number }[];
};

type ResultsBundle = {
  regime: RegimeResponse;
  aware: BacktestResponse;
  naive: BacktestResponse;
  signals: SignalsResponse;
  attribution: SignalAttributionResponse;
};

type SignalAttributionResponse = {
  features: string[];
  overall: number[];
  regime_order: string[];
  regimes: Record<string, number[]>;
  counts: Record<string, number>;
};

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000';
const OOS_PERIODS = 52;
const DEFAULT_UNIVERSE_SIZE = 100;

function formatPct(value: number, digits = 1) {
  return `${(value * 100).toFixed(digits)}%`;
}

function formatSigned(value: number, digits = 2) {
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}`;
}

function formatUsd(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "$0";
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

const FEATURE_LABELS: Record<string, string> = {
  momentum_60_5: '12M-1W Momentum (60d->5d)',
  reversal_5d: '5D Reversal',
  vol_20d: '20D Realized Vol',
  ret_z_20d: 'Return Z-Score (20D)',
  vol_z_20d: 'Volume Z-Score (20D)',
};

function displayFeatureName(name: string) {
  return FEATURE_LABELS[name] ?? name;
}

function rollingStd(values: number[], window: number) {
  const out: Array<number | null> = new Array(values.length).fill(null);
  for (let i = window; i < values.length; i += 1) {
    const slice = values.slice(i - window, i);
    const mean = slice.reduce((acc, v) => acc + v, 0) / slice.length;
    const variance = slice.reduce((acc, v) => acc + (v - mean) ** 2, 0) / slice.length;
    out[i] = Math.sqrt(variance);
  }
  return out;
}

function computeExpectedDurationFromSeries(regimeValues: string[]): Record<string, number> {
  if (regimeValues.length === 0) return {};
  const runLengths = new Map<string, number[]>();

  let current = regimeValues[0];
  let length = 1;
  for (let i = 1; i < regimeValues.length; i += 1) {
    const value = regimeValues[i];
    if (value === current) {
      length += 1;
      continue;
    }
    const runs = runLengths.get(current) ?? [];
    runs.push(length);
    runLengths.set(current, runs);
    current = value;
    length = 1;
  }
  const tailRuns = runLengths.get(current) ?? [];
  tailRuns.push(length);
  runLengths.set(current, tailRuns);

  const expected: Record<string, number> = {};
  runLengths.forEach((runs, label) => {
    if (runs.length === 0) return;
    const sum = runs.reduce((acc, n) => acc + n, 0);
    expected[label] = sum / runs.length;
  });
  return expected;
}

async function fetchJson(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal });
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    if (payload && typeof payload === 'object' && 'detail' in payload && typeof payload.detail === 'string') {
      throw new Error(payload.detail);
    }
    throw new Error(`Request failed: ${res.status}`);
  }
  return payload;
}

function downloadWorkbook(filename: string, sheets: Array<{ name: string; rows: Array<Array<string | number>> }>) {
  const workbook = XLSX.utils.book_new();
  sheets.forEach((sheet) => {
    const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name);
  });
  XLSX.writeFile(workbook, filename);
}

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const escapeCell = (value: string | number) => {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = rows.map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [showConfig, setShowConfig] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ResultsBundle | null>(null);
  const [configSnapshot, setConfigSnapshot] = useState<BacktestConfigValues | null>(null);
  const runAbortRef = useRef<AbortController | null>(null);

  const handleCancelBacktest = () => {
    if (runAbortRef.current) {
      runAbortRef.current.abort();
      runAbortRef.current = null;
    }
    setLoading(false);
    setError('Backtest cancelled.');
  };

  const handleRunBacktest = async (config: BacktestConfigValues) => {
    if (runAbortRef.current) {
      runAbortRef.current.abort();
    }
    const controller = new AbortController();
    runAbortRef.current = controller;

    const startMs = Date.parse(`${config.startDate}T00:00:00Z`);
    const endMs = Date.parse(`${config.endDate}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      setError('Please enter valid start and end dates.');
      setResults(null);
      return;
    }
    if (startMs > endMs) {
      setError(`Invalid date range: start (${config.startDate}) must be on or before end (${config.endDate}).`);
      setResults(null);
      return;
    }

    setLoading(true);
    setError(null);
    setConfigSnapshot(config);

    const tickers = config.tickers
      .split(',')
      .map((ticker) => ticker.trim().toUpperCase().replace('.', '-'))
      .filter(Boolean);
    const universeSize = tickers.length || DEFAULT_UNIVERSE_SIZE;
    const tickerCsv = tickers.join(',');

    const cacheBust = config.forceRefresh ? String(Date.now()) : null;
    const baseRegimeParams = new URLSearchParams({
      start: config.startDate,
      end: config.endDate,
      source: config.dataSource,
      method: config.regimeMethod,
    });
    const baseBacktestParams = new URLSearchParams({
      start: config.startDate,
      end: config.endDate,
      source: config.dataSource,
      method: config.regimeMethod,
      universe_size: String(universeSize),
      long_short: String(config.longShort),
      top_pct: String(config.topQuantile / 100),
      cost_bps: String(config.transactionCost),
      slippage_bps: String(config.slippageBps),
      borrow_bps: String(config.borrowBps),
      min_adv: String(config.minAdv),
      model: config.modelType,
      beta_neutral: String(config.betaNeutral),
      max_weight: String(config.maxWeight),
      max_turnover: String(config.maxTurnover),
      oos_periods: String(OOS_PERIODS),
    });
    const baseSignalsParams = new URLSearchParams({
      start: config.startDate,
      end: config.endDate,
      source: config.dataSource,
      method: config.regimeMethod,
      universe_size: String(universeSize),
      long_short: String(config.longShort),
      top_pct: String(config.topQuantile / 100),
      cost_bps: String(config.transactionCost),
      slippage_bps: String(config.slippageBps),
      borrow_bps: String(config.borrowBps),
      min_adv: String(config.minAdv),
      model: config.modelType,
      beta_neutral: String(config.betaNeutral),
      max_weight: String(config.maxWeight),
      max_turnover: String(config.maxTurnover),
    });
    if (tickerCsv) {
      baseBacktestParams.set('tickers', tickerCsv);
      baseSignalsParams.set('tickers', tickerCsv);
    }

    if (cacheBust) {
      baseRegimeParams.set('cache_bust', cacheBust);
      baseBacktestParams.set('cache_bust', cacheBust);
      baseSignalsParams.set('cache_bust', cacheBust);
    }

    try {
      const includeResearch = activeTab === 'research';
      const [regime, aware, naive, signals, attribution] = await Promise.all([
        fetchJson(`${API_BASE}/regime?${baseRegimeParams.toString()}`, controller.signal),
        fetchJson(
          `${API_BASE}/backtest?${baseBacktestParams.toString()}&regime_aware=true&include_research=${includeResearch}`,
          controller.signal
        ),
        fetchJson(`${API_BASE}/backtest?${baseBacktestParams.toString()}&regime_aware=false`, controller.signal),
        fetchJson(`${API_BASE}/signals?${baseSignalsParams.toString()}`, controller.signal),
        fetchJson(`${API_BASE}/signal_attribution?${baseBacktestParams.toString()}`, controller.signal),
      ]);

      if (regime?.detail || aware?.detail || naive?.detail || signals?.detail || attribution?.detail) {
        throw new Error('API returned an error. Check if the backend is running.');
      }

      setResults({ regime, aware, naive, signals, attribution });
    } catch (err) {
      if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
        setError('Backtest cancelled.');
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to run backtest');
      setResults(null);
    } finally {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleExportReport = () => {
    if (!results) return;
    const aware = results.aware.metrics ?? {};
    const naive = results.naive.metrics ?? {};
    const awareOos = results.aware.oos_metrics ?? {};
    const naiveOos = results.naive.oos_metrics ?? {};

    const rankedSignals = [...(results.signals.signals ?? [])]
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
      .map((signal, idx) => ({
        rank: idx + 1,
        ticker: signal.ticker,
        side: signal.weight >= 0 ? 'long' : 'short',
        weight: signal.weight,
      }));

    const summaryRows: Array<Array<string | number>> = [
      ['field', 'value'],
      ['run_timestamp_utc', new Date().toISOString()],
      ['start_date', configSnapshot?.startDate ?? ''],
      ['end_date', configSnapshot?.endDate ?? ''],
      ['data_source', configSnapshot?.dataSource ?? ''],
      ['regime_method', configSnapshot?.regimeMethod ?? ''],
      ['model', configSnapshot?.modelType ?? ''],
      ['long_short', String(configSnapshot?.longShort ?? true)],
      ['beta_neutral', String(configSnapshot?.betaNeutral ?? false)],
      ['top_quantile_pct', Number(configSnapshot?.topQuantile ?? 0)],
      ['transaction_cost_bps', Number(configSnapshot?.transactionCost ?? 10)],
      ['slippage_bps', Number(configSnapshot?.slippageBps ?? 0)],
      ['borrow_bps', Number(configSnapshot?.borrowBps ?? 0)],
      ['max_weight', Number(configSnapshot?.maxWeight ?? 0)],
      ['max_turnover', Number(configSnapshot?.maxTurnover ?? 0)],
      ['min_adv_usd', Number(configSnapshot?.minAdv ?? 0)],
      ['latest_signal_date', results.signals.date ?? ''],
      ['latest_signal_regime', results.signals.regime ?? ''],
      ['signal_count', rankedSignals.length],
      ['aware_sharpe', Number(aware.Sharpe ?? 0)],
      ['naive_sharpe', Number(naive.Sharpe ?? 0)],
      ['sharpe_spread_aware_minus_naive', Number((aware.Sharpe ?? 0) - (naive.Sharpe ?? 0))],
      ['aware_cagr', Number(aware.CAGR ?? 0)],
      ['naive_cagr', Number(naive.CAGR ?? 0)],
      ['aware_max_drawdown', Number(aware['Max Drawdown'] ?? 0)],
      ['naive_max_drawdown', Number(naive['Max Drawdown'] ?? 0)],
      ['aware_beta', Number(results.aware.beta ?? 0)],
      ['naive_beta', Number(results.naive.beta ?? 0)],
      ['aware_sharpe_beta_adj', Number(results.aware.neutral_metrics?.Sharpe ?? 0)],
      ['naive_sharpe_beta_adj', Number(results.naive.neutral_metrics?.Sharpe ?? 0)],
      ['sharpe_ci_90_low', Number(results.aware.ci?.sharpe_ci?.[0] ?? 0)],
      ['sharpe_ci_90_high', Number(results.aware.ci?.sharpe_ci?.[1] ?? 0)],
    ];

    const metricRows: Array<Array<string | number>> = [
      ['metric', 'naive_in_sample', 'aware_in_sample', 'diff_aware_minus_naive', 'naive_oos', 'aware_oos', 'diff_oos'],
    ];
    const metricDefs: Array<{
      label: string;
      naive: number;
      aware: number;
      naiveOosVal?: number;
      awareOosVal?: number;
    }> = [
      { label: 'CAGR', naive: Number(naive.CAGR ?? 0), aware: Number(aware.CAGR ?? 0), naiveOosVal: Number(naiveOos.CAGR ?? 0), awareOosVal: Number(awareOos.CAGR ?? 0) },
      { label: 'Sharpe', naive: Number(naive.Sharpe ?? 0), aware: Number(aware.Sharpe ?? 0), naiveOosVal: Number(naiveOos.Sharpe ?? 0), awareOosVal: Number(awareOos.Sharpe ?? 0) },
      {
        label: 'Max Drawdown',
        naive: Number(naive['Max Drawdown'] ?? 0),
        aware: Number(aware['Max Drawdown'] ?? 0),
        naiveOosVal: Number(naiveOos['Max Drawdown'] ?? 0),
        awareOosVal: Number(awareOos['Max Drawdown'] ?? 0),
      },
      { label: 'Hit Rate', naive: Number(naive['Hit Rate'] ?? 0), aware: Number(aware['Hit Rate'] ?? 0), naiveOosVal: Number(naiveOos['Hit Rate'] ?? 0), awareOosVal: Number(awareOos['Hit Rate'] ?? 0) },
      { label: 'Turnover', naive: Number(naive.Turnover ?? 0), aware: Number(aware.Turnover ?? 0), naiveOosVal: Number(naiveOos.Turnover ?? 0), awareOosVal: Number(awareOos.Turnover ?? 0) },
      { label: 'Beta', naive: Number(results.naive.beta ?? 0), aware: Number(results.aware.beta ?? 0) },
      {
        label: 'Sharpe (Beta-Adj)',
        naive: Number(results.naive.neutral_metrics?.Sharpe ?? 0),
        aware: Number(results.aware.neutral_metrics?.Sharpe ?? 0),
      },
    ];
    metricDefs.forEach((m) => {
      metricRows.push([
        m.label,
        m.naive,
        m.aware,
        Number(m.aware - m.naive),
        Number(m.naiveOosVal ?? 0),
        Number(m.awareOosVal ?? 0),
        Number((m.awareOosVal ?? 0) - (m.naiveOosVal ?? 0)),
      ]);
    });

    const signalsRows: Array<Array<string | number>> = [
      ['rank', 'date', 'regime', 'ticker', 'side', 'weight', 'abs_weight', 'cost_bps_assumed'],
      ...rankedSignals.map((signal) => [
        signal.rank,
        results.signals.date ?? '',
        results.signals.regime ?? '',
        signal.ticker,
        signal.side,
        Number(signal.weight.toFixed(8)),
        Number(Math.abs(signal.weight).toFixed(8)),
        Number(configSnapshot?.transactionCost ?? 10),
      ]),
    ];

    const awareEquity = new Map(results.aware.equity.index.map((date, idx) => [date, results.aware.equity.values[idx]]));
    const naiveEquity = new Map(results.naive.equity.index.map((date, idx) => [date, results.naive.equity.values[idx]]));
    const awareReturns = new Map(results.aware.returns.index.map((date, idx) => [date, results.aware.returns.values[idx]]));
    const naiveReturns = new Map(results.naive.returns.index.map((date, idx) => [date, results.naive.returns.values[idx]]));
    const regimeMap = new Map(results.regime.regime.index.map((date, idx) => [date, results.regime.regime.values[idx]]));
    const spyMap = new Map(results.regime.spy.index.map((date, idx) => [date, results.regime.spy.values[idx]]));
    const dates = Array.from(
      new Set([...awareEquity.keys(), ...naiveEquity.keys(), ...awareReturns.keys(), ...naiveReturns.keys()])
    ).sort();

    let awarePeak = Number.NEGATIVE_INFINITY;
    let naivePeak = Number.NEGATIVE_INFINITY;
    let activeEquity = 1;
    const equityRows: Array<Array<string | number>> = [['date', 'regime', 'spy_close', 'aware_equity', 'naive_equity', 'aware_return', 'naive_return', 'active_return_aware_minus_naive', 'active_equity', 'aware_drawdown', 'naive_drawdown']];
    dates.forEach((date) => {
      const awareEq = Number(awareEquity.get(date) ?? 0);
      const naiveEq = Number(naiveEquity.get(date) ?? 0);
      const awareRet = Number(awareReturns.get(date) ?? 0);
      const naiveRet = Number(naiveReturns.get(date) ?? 0);
      const activeRet = awareRet - naiveRet;
      activeEquity *= 1 + activeRet;

      awarePeak = Math.max(awarePeak, awareEq);
      naivePeak = Math.max(naivePeak, naiveEq);
      const awareDd = awarePeak > 0 ? awareEq / awarePeak - 1 : 0;
      const naiveDd = naivePeak > 0 ? naiveEq / naivePeak - 1 : 0;

      equityRows.push([
        date.slice(0, 10),
        regimeMap.get(date) ?? '',
        Number((spyMap.get(date) ?? 0).toFixed(4)),
        Number(awareEq.toFixed(6)),
        Number(naiveEq.toFixed(6)),
        Number(awareRet.toFixed(8)),
        Number(naiveRet.toFixed(8)),
        Number(activeRet.toFixed(8)),
        Number(activeEquity.toFixed(6)),
        Number(awareDd.toFixed(6)),
        Number(naiveDd.toFixed(6)),
      ]);
    });

    const featureRows: Array<Array<string | number>> = [
      ['feature_key', 'feature_name', 'naive_importance', 'aware_importance', 'aware_minus_naive'],
    ];
    const awareFeatureMap = new Map((results.aware.feature_importance?.features ?? []).map((f, i) => [f, Number(results.aware.feature_importance?.values?.[i] ?? 0)]));
    const naiveFeatureMap = new Map((results.naive.feature_importance?.features ?? []).map((f, i) => [f, Number(results.naive.feature_importance?.values?.[i] ?? 0)]));
    Array.from(new Set([...awareFeatureMap.keys(), ...naiveFeatureMap.keys()]))
      .sort()
      .forEach((feature) => {
        const awareVal = awareFeatureMap.get(feature) ?? 0;
        const naiveVal = naiveFeatureMap.get(feature) ?? 0;
        featureRows.push([
          feature,
          displayFeatureName(feature),
          Number(naiveVal.toFixed(6)),
          Number(awareVal.toFixed(6)),
          Number((awareVal - naiveVal).toFixed(6)),
        ]);
      });

    const attributionRows: Array<Array<string | number>> = [
      ['feature_key', 'feature_name', 'overall_ic', ...results.attribution.regime_order.map((r) => `${r}_ic`)],
    ];
    (results.attribution.features ?? []).forEach((feature, idx) => {
      attributionRows.push([
        feature,
        displayFeatureName(feature),
        Number((results.attribution.overall?.[idx] ?? 0).toFixed(6)),
        ...results.attribution.regime_order.map((regimeKey) =>
          Number((results.attribution.regimes?.[regimeKey]?.[idx] ?? 0).toFixed(6))
        ),
      ]);
    });

    const transitionRows: Array<Array<string | number>> = [['from_regime', 'to_regime', 'transition_count', 'transition_prob']];
    const transition = results.aware.regime_transition;
    if (transition) {
      transition.regimes.forEach((fromRegime, i) => {
        transition.regimes.forEach((toRegime, j) => {
          transitionRows.push([
            fromRegime,
            toRegime,
            Number((transition.transition_counts?.[i]?.[j] ?? 0).toFixed(4)),
            Number((transition.transition_probs?.[i]?.[j] ?? 0).toFixed(6)),
          ]);
        });
      });
      transitionRows.push([]);
      transitionRows.push(['regime', 'expected_duration_days', 'stay_probability']);
      transition.regimes.forEach((regimeKey) => {
        transitionRows.push([
          regimeKey,
          Number((transition.expected_duration?.[regimeKey] ?? 0).toFixed(4)),
          Number((transition.stay_probability?.[regimeKey] ?? 0).toFixed(6)),
        ]);
      });
      transitionRows.push(['overall_expected_duration_days', Number((transition.overall_expected_duration ?? 0).toFixed(4))]);
    }

    const decompositionRows: Array<Array<string | number>> = [
      ['model', 'regime', 'periods', 'share', 'cagr', 'sharpe', 'max_drawdown', 'hit_rate'],
    ];
    (results.aware.regime_decomposition?.rows ?? []).forEach((row) => {
      decompositionRows.push([
        'regime_aware',
        row.regime,
        row.periods,
        Number(row.share.toFixed(6)),
        Number(row.CAGR.toFixed(6)),
        Number(row.Sharpe.toFixed(6)),
        Number(row['Max Drawdown'].toFixed(6)),
        Number(row['Hit Rate'].toFixed(6)),
      ]);
    });
    (results.naive.regime_decomposition?.rows ?? []).forEach((row) => {
      decompositionRows.push([
        'naive',
        row.regime,
        row.periods,
        Number(row.share.toFixed(6)),
        Number(row.CAGR.toFixed(6)),
        Number(row.Sharpe.toFixed(6)),
        Number(row['Max Drawdown'].toFixed(6)),
        Number(row['Hit Rate'].toFixed(6)),
      ]);
    });

    const researchRows: Array<Array<string | number>> = [['field', 'value']];
    const capacity = results.aware.capacity_estimate;
    if (capacity) {
      researchRows.push(['estimated_capacity_usd', Number(capacity.estimated_capacity_usd.toFixed(2))]);
      researchRows.push(['weight_limited_capacity_usd', Number(capacity.weight_limited_capacity_usd.toFixed(2))]);
      researchRows.push(['turnover_limited_capacity_usd', Number(capacity.turnover_limited_capacity_usd.toFixed(2))]);
      researchRows.push(['capacity_participation_rate', Number(capacity.assumptions?.participation_rate ?? 0)]);
      researchRows.push(['capacity_horizon_days', Number(capacity.assumptions?.horizon_days ?? 0)]);
      researchRows.push(['capacity_avg_turnover', Number((capacity.assumptions?.avg_turnover ?? 0).toFixed(6))]);
      (capacity.top_capacity_constraints ?? []).forEach((item, idx) => {
        researchRows.push([`capacity_constraint_${idx + 1}_${item.ticker}`, Number(item.capacity_usd.toFixed(2))]);
      });
    }
    const sensitivity = results.aware.sensitivity;
    if (sensitivity) {
      researchRows.push([]);
      researchRows.push(['cost_bps', 'sensitivity_sharpe']);
      sensitivity.cost_sweep.forEach((row) => {
        researchRows.push([Number(row.cost_bps), Number(row.sharpe.toFixed(6))]);
      });
    }

    downloadWorkbook('regime-aware-report.xlsx', [
      { name: 'Summary', rows: summaryRows },
      { name: 'Metrics', rows: metricRows },
      { name: 'Signals_Latest', rows: signalsRows },
      { name: 'Equity_Diagnostics', rows: equityRows },
      { name: 'Feature_Importance', rows: featureRows },
      { name: 'Signal_Attribution', rows: attributionRows },
      { name: 'Regime_Transitions', rows: transitionRows },
      { name: 'Regime_Decomp', rows: decompositionRows },
      { name: 'Research_Lab', rows: researchRows },
    ]);
  };

  const handleExportEquityWorkbook = () => {
    if (!results) return;

    const awareEquity = new Map(results.aware.equity.index.map((date, idx) => [date, results.aware.equity.values[idx]]));
    const naiveEquity = new Map(results.naive.equity.index.map((date, idx) => [date, results.naive.equity.values[idx]]));
    const awareReturns = new Map(results.aware.returns.index.map((date, idx) => [date, results.aware.returns.values[idx]]));
    const naiveReturns = new Map(results.naive.returns.index.map((date, idx) => [date, results.naive.returns.values[idx]]));
    const regimeMap = new Map(results.regime.regime.index.map((date, idx) => [date, results.regime.regime.values[idx]]));
    const spyMap = new Map(results.regime.spy.index.map((date, idx) => [date, results.regime.spy.values[idx]]));
    const dates = Array.from(
      new Set([...awareEquity.keys(), ...naiveEquity.keys(), ...awareReturns.keys(), ...naiveReturns.keys()])
    ).sort();

    const awareReturnSeries = dates.map((date) => Number(awareReturns.get(date) ?? 0));
    const naiveReturnSeries = dates.map((date) => Number(naiveReturns.get(date) ?? 0));
    const activeReturnSeries = awareReturnSeries.map((value, idx) => value - naiveReturnSeries[idx]);
    const awareVol20 = rollingStd(awareReturnSeries, 20).map((v) => (v === null ? null : v * Math.sqrt(52)));
    const naiveVol20 = rollingStd(naiveReturnSeries, 20).map((v) => (v === null ? null : v * Math.sqrt(52)));
    const activeVol20 = rollingStd(activeReturnSeries, 20).map((v) => (v === null ? null : v * Math.sqrt(52)));

    let awarePeak = Number.NEGATIVE_INFINITY;
    let naivePeak = Number.NEGATIVE_INFINITY;
    let activeEquity = 1;
    const summaryRows: Array<Array<string | number>> = [
      ['section', 'value'],
      ['generated_utc', new Date().toISOString()],
      ['start_date', configSnapshot?.startDate ?? ''],
      ['end_date', configSnapshot?.endDate ?? ''],
      ['data_source', configSnapshot?.dataSource ?? ''],
      ['regime_method', configSnapshot?.regimeMethod ?? ''],
      ['model', configSnapshot?.modelType ?? ''],
      ['aware_total_return_pct', Number((((results.aware.equity.values.at(-1) ?? 1) - 1) * 100).toFixed(2))],
      ['naive_total_return_pct', Number((((results.naive.equity.values.at(-1) ?? 1) - 1) * 100).toFixed(2))],
      ['aware_sharpe', Number((results.aware.metrics?.Sharpe ?? 0).toFixed(3))],
      ['naive_sharpe', Number((results.naive.metrics?.Sharpe ?? 0).toFixed(3))],
      ['aware_max_drawdown_pct', Number(((results.aware.metrics?.['Max Drawdown'] ?? 0) * 100).toFixed(2))],
      ['naive_max_drawdown_pct', Number(((results.naive.metrics?.['Max Drawdown'] ?? 0) * 100).toFixed(2))],
    ];

    const dataRows: Array<Array<string | number>> = [
      [
        'date',
        'regime',
        'spy_close',
        'aware_equity',
        'naive_equity',
        'aware_return_pct',
        'naive_return_pct',
        'active_return_bps',
        'active_equity',
        'aware_drawdown_pct',
        'naive_drawdown_pct',
        'aware_roll_vol_20w_pct',
        'naive_roll_vol_20w_pct',
        'active_roll_vol_20w_pct',
      ],
    ];
    dates.forEach((date, idx) => {
      const awareEq = Number(awareEquity.get(date) ?? 0);
      const naiveEq = Number(naiveEquity.get(date) ?? 0);
      const awareRet = awareReturnSeries[idx];
      const naiveRet = naiveReturnSeries[idx];
      const activeRet = activeReturnSeries[idx];
      activeEquity *= 1 + activeRet;

      awarePeak = Math.max(awarePeak, awareEq);
      naivePeak = Math.max(naivePeak, naiveEq);
      const awareDd = awarePeak > 0 ? awareEq / awarePeak - 1 : 0;
      const naiveDd = naivePeak > 0 ? naiveEq / naivePeak - 1 : 0;

      dataRows.push([
        date.slice(0, 10),
        regimeMap.get(date) ?? '',
        Number((spyMap.get(date) ?? 0).toFixed(4)),
        Number(awareEq.toFixed(6)),
        Number(naiveEq.toFixed(6)),
        Number((awareRet * 100).toFixed(4)),
        Number((naiveRet * 100).toFixed(4)),
        Number((activeRet * 10000).toFixed(2)),
        Number(activeEquity.toFixed(6)),
        Number((awareDd * 100).toFixed(2)),
        Number((naiveDd * 100).toFixed(2)),
        awareVol20[idx] === null ? '' : Number(((awareVol20[idx] as number) * 100).toFixed(2)),
        naiveVol20[idx] === null ? '' : Number(((naiveVol20[idx] as number) * 100).toFixed(2)),
        activeVol20[idx] === null ? '' : Number(((activeVol20[idx] as number) * 100).toFixed(2)),
      ]);
    });

    downloadWorkbook('equity-curves.xlsx', [
      { name: 'Summary', rows: summaryRows },
      { name: 'Equity_TimeSeries', rows: dataRows },
    ]);
  };

  const regimeChart = useMemo(() => {
    if (!results) {
      return { data: [], threshold: 20, latestRegime: '—', latestVol: null };
    }

    const spy = results.regime.spy;
    const regime = results.regime.regime;
    const priceMap = new Map(spy.index.map((date, idx) => [date, spy.values[idx]]));
    const regimeMap = new Map(regime.index.map((date, idx) => [date, regime.values[idx]]));

    const dates = spy.index.slice();
    const prices = spy.values.slice();
    const returns: number[] = [0];
    for (let i = 1; i < prices.length; i += 1) {
      returns.push(prices[i - 1] === 0 ? 0 : prices[i] / prices[i - 1] - 1);
    }

    const volSeries = rollingStd(returns, 30).map((value) =>
      value === null ? null : value * Math.sqrt(252) * 100
    );
    const filteredVols = volSeries.filter((v): v is number => v !== null);
    const threshold = filteredVols.length
      ? filteredVols.sort((a, b) => a - b)[Math.floor(filteredVols.length * 0.7)]
      : 20;
    const maxSpy = Math.max(...prices);

    const data = dates.map((date, idx) => {
      const vol = volSeries[idx] ?? 0;
      const regimeLabel = regimeMap.get(date) ?? 'low_vol';
      return {
        date: date.slice(0, 10),
        spy: priceMap.get(date) ?? 0,
        vol,
        regime: regimeLabel,
        bgHigh: regimeLabel.includes('high') ? maxSpy * 1.05 : null,
      };
    });

    const latestRegime = regime.values[regime.values.length - 1] ?? '—';
    const latestVol = filteredVols.length ? filteredVols[filteredVols.length - 1] : null;

    return { data, threshold, latestRegime, latestVol };
  }, [results]);

  const performanceData = useMemo(() => {
    if (!results) return [];
    const awareMap = new Map(results.aware.equity.index.map((d, i) => [d, results.aware.equity.values[i]]));
    const naiveMap = new Map(results.naive.equity.index.map((d, i) => [d, results.naive.equity.values[i]]));
    const awareLower = results.aware.ci?.equity_lower ?? [];
    const awareUpper = results.aware.ci?.equity_upper ?? [];
    const dates = Array.from(new Set([...awareMap.keys(), ...naiveMap.keys()])).sort();

    return dates.map((date) => {
      const idx = results.aware.equity.index.indexOf(date);
      return {
        date: date.slice(0, 10),
        naive: naiveMap.get(date),
        regimeAware: awareMap.get(date),
        regimeAwareLower: idx >= 0 ? awareLower[idx] : undefined,
        regimeAwareUpper: idx >= 0 ? awareUpper[idx] : undefined,
      };
    });
  }, [results]);

  const metricsAware = results?.aware.metrics ?? {};
  const metricsNaive = results?.naive.metrics ?? {};
  const splits = results?.aware.splits ?? results?.naive.splits ?? null;
  const awareSharpeCI = results?.aware.ci?.sharpe_ci ?? null;
  const lastRebalance = results?.aware.returns.index.slice(-1)[0] ?? '—';
  const equitySeries = results?.aware.equity.values ?? [];
  const totalReturn =
    equitySeries.length > 1 ? equitySeries[equitySeries.length - 1] / equitySeries[0] - 1 : 0;
  const returnsSeries = results?.aware.returns.values ?? [];
  const returnsMean =
    returnsSeries.length > 0
      ? returnsSeries.reduce((acc, val) => acc + val, 0) / returnsSeries.length
      : 0;
  const returnsStd =
    returnsSeries.length > 1
      ? Math.sqrt(
          returnsSeries.reduce((acc, val) => acc + (val - returnsMean) ** 2, 0) /
            returnsSeries.length
        )
      : 0;
  const strategyVol = returnsStd * Math.sqrt(52);

  const sharpeValue = metricsAware.Sharpe ?? 0;
  const sharpeChange = (metricsAware.Sharpe ?? 0) - (metricsNaive.Sharpe ?? 0);
  const cagrValue = metricsAware.CAGR ?? 0;
  const cagrChange = (metricsAware.CAGR ?? 0) - (metricsNaive.CAGR ?? 0);
  const drawdownValue = metricsAware['Max Drawdown'] ?? 0;
  const drawdownChange = (metricsNaive['Max Drawdown'] ?? 0) - (metricsAware['Max Drawdown'] ?? 0);
  const hitRateValue = metricsAware['Hit Rate'] ?? 0;
  const hitRateChange = (metricsAware['Hit Rate'] ?? 0) - (metricsNaive['Hit Rate'] ?? 0);
  const regimeMethod = configSnapshot?.regimeMethod ?? 'vol';
  const regimeLabel =
    regimeMethod === 'trend' ? 'Trend' : regimeMethod === 'vol_trend' ? 'Vol + Trend' : 'Volatility';
  const modelLabel = configSnapshot?.modelType === 'gbrt' ? 'Gradient Boosting' : 'Ridge';
  const activeModelLabel = `${regimeLabel} ${modelLabel}${configSnapshot?.longShort ? ' Long/Short' : ' Long-Only'}${
    configSnapshot?.betaNeutral ? ' (Beta Neutral)' : ''
  }`;
  const regimeDescription =
    regimeMethod === 'trend'
      ? 'Regimes are defined by SPY above or below the 200DMA.'
      : regimeMethod === 'vol_trend'
        ? 'Regimes combine 30d volatility (high/low) with 200DMA trend.'
        : 'Regimes are defined by rolling 30-day SPY volatility. High-vol = top 30% observations.';
  const hasResearchDiagnostics = Boolean(
    results?.aware.regime_transition ||
      results?.aware.alpha_decay ||
      results?.aware.regime_decomposition ||
      results?.aware.capacity_estimate ||
      results?.aware.sensitivity
  );
  const expectedDurationFromResearch = results?.aware.regime_transition?.expected_duration ?? {};
  const expectedDurationFallback = computeExpectedDurationFromSeries(results?.regime?.regime?.values ?? []);
  const expectedDuration =
    Object.keys(expectedDurationFromResearch).length > 0 ? expectedDurationFromResearch : expectedDurationFallback;
  const durationEntries = Object.entries(expectedDuration);
  const pickDuration = (preferredTokens: string[], fallbackIndex: number): number | null => {
    const direct = durationEntries.find(([label]) =>
      preferredTokens.some((token) => label.toLowerCase().includes(token))
    );
    if (direct) return direct[1];
    return durationEntries[fallbackIndex]?.[1] ?? null;
  };
  const lowRegimeDuration = pickDuration(['low', 'risk_on'], 0);
  const highRegimeDuration = pickDuration(['high', 'risk_off'], 1);
  const fmtDuration = (value: number | null) =>
    value !== null && Number.isFinite(value) ? `${Math.round(value)} days` : '—';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950">
      {/* Header */}
      <header className="border-b border-slate-800/50 bg-slate-900/50 backdrop-blur-xl">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600">
                <Activity className="size-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl tracking-tight text-white">
                  Regime-Aware Equity Alpha Platform
                </h1>
                <p className="text-xs text-slate-400">
                  Cross-sectional equity signal evaluation with regime conditioning
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowConfig(!showConfig)}
              className="border-slate-700 bg-slate-800/50 text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <Settings2 className="mr-2 size-4" />
              {showConfig ? 'Hide' : 'Show'} Config
            </Button>
          </div>
        </div>
      </header>

      {/* Status Bar */}
      <div className="border-b border-slate-800/50 bg-slate-900/30">
        <div className="container mx-auto px-6 py-3">
          <div className="flex items-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Current Regime:</span>
              <RegimeBadge regime={regimeChart.latestRegime} />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">30d SPY Vol:</span>
              <span className="font-mono text-cyan-400">
                {regimeChart.latestVol !== null ? `${regimeChart.latestVol.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Last Rebalance:</span>
              <span className="font-mono text-slate-300">{lastRebalance}</span>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <div className="size-2 animate-pulse rounded-full bg-green-500" />
              <span className="text-slate-400">Live Data</span>
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto px-6 py-6">
        <div className="flex gap-6">
          {/* Sidebar Config Panel */}
          {showConfig && (
            <div className="w-80 shrink-0">
              <ConfigPanel
                onRunBacktest={handleRunBacktest}
                isRunning={loading}
                onCancelBacktest={handleCancelBacktest}
              />
            </div>
          )}

          {/* Main Content */}
          <div className="flex-1 overflow-hidden">
            {error && (
              <Card className="mb-6 border-red-500/40 bg-red-500/10">
                <CardContent className="py-3 text-sm text-red-300">{error}</CardContent>
              </Card>
            )}

            {loading && (
              <Card className="mb-6 border-cyan-500/40 bg-cyan-500/10">
                <CardContent className="py-3 text-sm text-cyan-200">Running backtest...</CardContent>
              </Card>
            )}

            {splits && (
              <Card className="mb-6 border-slate-800/50 bg-slate-900/50 backdrop-blur">
                <CardContent className="py-3 text-sm text-slate-300">
                  <span className="text-slate-500">Train:</span> {splits.train_start} to {splits.train_end}
                  <span className="mx-2 text-slate-600">|</span>
                  <span className="text-slate-500">Live-like evaluation:</span> {splits.test_start} to{' '}
                  {splits.test_end} (last {OOS_PERIODS} rebalances)
                </CardContent>
              </Card>
            )}

            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
              <TabsList className="w-full flex-wrap justify-start gap-2 rounded-xl border border-slate-800/50 bg-slate-900/50 p-1.5 backdrop-blur">
                <TabsTrigger
                  value="overview"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <Activity className="size-4" />
                  Overview
                </TabsTrigger>
                <TabsTrigger
                  value="regime"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <TrendingUp className="size-4" />
                  Regime Detection
                </TabsTrigger>
                <TabsTrigger
                  value="comparison"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <BarChart3 className="size-4" />
                  Strategy Comparison
                </TabsTrigger>
                <TabsTrigger
                  value="backtest"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <BarChart3 className="size-4" />
                  Backtest
                </TabsTrigger>
                <TabsTrigger
                  value="signals"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <Target className="size-4" />
                  Signals Today
                </TabsTrigger>
                <TabsTrigger
                  value="attribution"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <BarChart3 className="size-4" />
                  Signal Attribution
                </TabsTrigger>
                <TabsTrigger
                  value="research"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <BarChart3 className="size-4" />
                  Research Lab
                </TabsTrigger>
                <TabsTrigger
                  value="methodology"
                  className="gap-2 rounded-lg px-4 py-2.5 text-slate-400 data-[state=active]:bg-gradient-to-br data-[state=active]:from-cyan-500 data-[state=active]:to-blue-600 data-[state=active]:text-white data-[state=active]:shadow-lg"
                >
                  <BookOpen className="size-4" />
                  Methodology
                </TabsTrigger>
              </TabsList>

              {/* Overview Tab */}
              <TabsContent value="overview" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <CardTitle className="text-white">Project Overview</CardTitle>
                    <CardDescription className="text-slate-400">
                      This platform studies whether equity signals behave differently across market regimes
                      and evaluates whether conditioning models on regime improves performance under realistic transaction costs.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-4 md:grid-cols-3">
                      <div className="rounded-lg border border-slate-800/50 bg-gradient-to-br from-cyan-500/10 to-blue-600/10 p-4">
                        <div className="mb-2 flex items-center gap-2">
                          <Activity className="size-5 text-cyan-400" />
                          <span className="text-sm text-slate-400">Market State</span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-300">
                          Continuous monitoring of SPY volatility to classify market regimes
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800/50 bg-gradient-to-br from-purple-500/10 to-pink-600/10 p-4">
                        <div className="mb-2 flex items-center gap-2">
                          <Target className="size-5 text-purple-400" />
                          <span className="text-sm text-slate-400">Signal Analysis</span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-300">
                          Cross-sectional momentum, reversal, and volatility features
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-800/50 bg-gradient-to-br from-orange-500/10 to-red-600/10 p-4">
                        <div className="mb-2 flex items-center gap-2">
                          <TrendingUp className="size-5 text-orange-400" />
                          <span className="text-sm text-slate-400">Adaptive Strategy</span>
                        </div>
                        <p className="text-sm leading-relaxed text-slate-300">
                          Regime-conditioned model selection for improved risk-adjusted returns
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {!results ? (
                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                      <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500/20 to-blue-600/20">
                        <Play className="size-8 text-cyan-400" />
                      </div>
                      <h3 className="mb-2 text-lg text-white">Ready to Run Analysis</h3>
                      <p className="mb-6 text-center text-sm text-slate-400">
                        Configure parameters in the sidebar and click "Run Backtest" to populate charts and metrics
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-6 md:grid-cols-4">
                    <MetricCard
                      title="Sharpe Ratio"
                      value={sharpeValue.toFixed(2)}
                      change={formatSigned(sharpeChange, 2)}
                      trend={sharpeChange >= 0 ? 'up' : 'down'}
                      description="vs naive strategy"
                    />
                    <MetricCard
                      title="CAGR"
                      value={formatPct(cagrValue)}
                      change={formatSigned(cagrChange * 100, 1)}
                      trend={cagrChange >= 0 ? 'up' : 'down'}
                      description="annualized returns"
                    />
                    <MetricCard
                      title="Max Drawdown"
                      value={formatPct(drawdownValue)}
                      change={formatSigned(drawdownChange * 100, 1)}
                      trend={drawdownChange >= 0 ? 'up' : 'down'}
                      description="reduced volatility"
                    />
                    <MetricCard
                      title="Hit Rate"
                      value={formatPct(hitRateValue)}
                      change={formatSigned(hitRateChange * 100, 1)}
                      trend={hitRateChange >= 0 ? 'up' : 'down'}
                      description="weekly rebalance"
                    />
                  </div>
                )}

                {results && (
                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardHeader>
                      <CardTitle className="text-white">Regime Classification</CardTitle>
                      <CardDescription className="text-slate-400">
                        SPY price with regime-based background shading
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <RegimeChart data={regimeChart.data} volThreshold={regimeChart.threshold} />
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* Regime Detection Tab */}
              <TabsContent value="regime" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <CardTitle className="text-white">Regime Detection Methodology</CardTitle>
                    <CardDescription className="text-slate-400">
                      {regimeDescription}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <RegimeChart data={regimeChart.data} volThreshold={regimeChart.threshold} />
                  </CardContent>
                </Card>

                <div className="grid gap-6 md:grid-cols-2">
                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardHeader>
                      <CardTitle className="text-white">Low Volatility Regime</CardTitle>
                      <CardDescription className="text-slate-400">
                        Characteristics and dominant strategies
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="rounded-lg border border-green-500/20 bg-green-500/10 p-3">
                        <div className="mb-1 flex items-center gap-2">
                          <Badge className="bg-green-500/20 text-green-400">Momentum</Badge>
                          <span className="text-xs text-slate-400">Primary Signal</span>
                        </div>
                        <p className="text-sm text-slate-300">
                          Trending behavior dominates; 12-1 month momentum shows strong persistence
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-3">
                        <div className="mb-1 text-xs text-slate-500">Avg Duration</div>
                        <div className="font-mono text-lg text-slate-200">{fmtDuration(lowRegimeDuration)}</div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardHeader>
                      <CardTitle className="text-white">High Volatility Regime</CardTitle>
                      <CardDescription className="text-slate-400">
                        Characteristics and dominant strategies
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="rounded-lg border border-orange-500/20 bg-orange-500/10 p-3">
                        <div className="mb-1 flex items-center gap-2">
                          <Badge className="bg-orange-500/20 text-orange-400">Mean Reversion</Badge>
                          <span className="text-xs text-slate-400">Primary Signal</span>
                        </div>
                        <p className="text-sm text-slate-300">
                          Choppy markets favor short-term reversal; recent losers tend to bounce
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-700/50 bg-slate-800/30 p-3">
                        <div className="mb-1 text-xs text-slate-500">Avg Duration</div>
                        <div className="font-mono text-lg text-slate-200">{fmtDuration(highRegimeDuration)}</div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* Strategy Comparison Tab */}
              <TabsContent value="comparison" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <CardTitle className="text-white">Performance Comparison</CardTitle>
                    <CardDescription className="text-slate-400">
                      Regime-aware strategy vs single-model baseline after transaction costs
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <PerformanceChart data={performanceData} />
                    <div className="mt-4 text-xs text-slate-400">
                      Confidence bands show a 90% bootstrap interval for the regime-aware equity curve.
                    </div>
                  </CardContent>
                </Card>

                {results && (
                  <>
                    <ComparisonMetrics
                      awareMetrics={metricsAware}
                      naiveMetrics={metricsNaive}
                      awareOosMetrics={results.aware.oos_metrics ?? null}
                      naiveOosMetrics={results.naive.oos_metrics ?? null}
                      oosLabel={`Out-of-sample (last ${OOS_PERIODS} rebalances)`}
                      awareBeta={results.aware.beta ?? 0}
                      naiveBeta={results.naive.beta ?? 0}
                      awareNeutralMetrics={results.aware.neutral_metrics ?? null}
                      naiveNeutralMetrics={results.naive.neutral_metrics ?? null}
                      awareSharpeCI={awareSharpeCI}
                    />
                    <FeatureImportanceChart
                      aware={results.aware.feature_importance ?? null}
                      naive={results.naive.feature_importance ?? null}
                      title="Feature Importance (Model Coefficients / Permutation Importance)"
                    />
                  </>
                )}
              </TabsContent>

              {/* Backtest Tab */}
              <TabsContent value="backtest" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <CardTitle className="text-white">Backtest Results</CardTitle>
                    <CardDescription className="text-slate-400">
                      Walk-forward validation with weekly rebalancing and realistic transaction costs
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <PerformanceChart data={performanceData} />
                  </CardContent>
                </Card>

                {results && (
                  <div className="grid gap-6 md:grid-cols-4">
                    <MetricCard
                      title="Total Return"
                      value={formatPct(totalReturn)}
                      change={formatSigned(((metricsAware.CAGR ?? 0) - (metricsNaive.CAGR ?? 0)) * 100, 1)}
                      trend={cagrChange >= 0 ? 'up' : 'down'}
                      description="vs benchmark"
                    />
                    <MetricCard
                      title="Volatility"
                      value={formatPct(strategyVol)}
                      change="—"
                      trend="up"
                      description="annualized"
                    />
                    <MetricCard
                      title="Turnover"
                      value={formatPct(metricsAware.Turnover ?? 0)}
                      change={formatSigned(((metricsAware.Turnover ?? 0) - (metricsNaive.Turnover ?? 0)) * 100, 1)}
                      trend={metricsAware.Turnover <= (metricsNaive.Turnover ?? 0) ? 'up' : 'down'}
                      description="weekly avg"
                    />
                    <MetricCard
                      title="Hit Rate"
                      value={formatPct(hitRateValue)}
                      change={formatSigned(hitRateChange * 100, 1)}
                      trend={hitRateChange >= 0 ? 'up' : 'down'}
                      description="winning weeks"
                    />
                  </div>
                )}
              </TabsContent>

              {/* Signals Today Tab */}
              <TabsContent value="signals" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <CardTitle className="text-white">Current Signals</CardTitle>
                        <CardDescription className="text-slate-400">
                          Top ranked stocks for next rebalance period
                        </CardDescription>
                      </div>
                      <div className="ml-auto flex w-full flex-col items-end gap-3 text-right md:w-auto">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleExportReport}
                            className="border-slate-700 bg-slate-800/50 text-slate-200 hover:bg-slate-800 hover:text-white"
                          >
                            <Download className="mr-2 size-4" />
                            Export Report
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleExportEquityWorkbook}
                            className="border-slate-700 bg-slate-800/50 text-slate-200 hover:bg-slate-800 hover:text-white"
                          >
                            <Download className="mr-2 size-4" />
                            Export Equity Workbook
                          </Button>
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-slate-500">Active Model</div>
                          <Badge className="mt-1 bg-green-500/20 text-green-400">
                            {activeModelLabel}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <SignalsTable
                      signals={results?.signals.signals ?? []}
                      date={results?.signals.date}
                      regime={results?.signals.regime ?? null}
                      costBps={configSnapshot?.transactionCost ?? 10}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Signal Attribution Tab */}
              <TabsContent value="attribution" className="space-y-6">
                {results ? (
                  <SignalAttribution
                    features={results.attribution.features}
                    overall={results.attribution.overall}
                    regimes={results.attribution.regimes}
                    regimeOrder={results.attribution.regime_order}
                    counts={results.attribution.counts}
                  />
                ) : (
                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardContent className="py-6 text-sm text-slate-400">
                      Run a backtest to see regime-based signal attribution.
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* Research Lab Tab */}
              <TabsContent value="research" className="space-y-6">
                {results ? (
                  <>
                    {results.aware.regime_transition && (
                      <RegimeTransitionMatrix analysis={results.aware.regime_transition} />
                    )}

                    {results.aware.alpha_decay && (
                      <AlphaDecayChart analysis={results.aware.alpha_decay} />
                    )}

                    {results.aware.regime_decomposition && (
                      <RegimeDecompositionTable
                        aware={results.aware.regime_decomposition}
                        naive={results.naive.regime_decomposition ?? null}
                      />
                    )}

                    {results.aware.capacity_estimate && (
                      <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                        <CardHeader>
                          <CardTitle className="text-white">Capacity Estimate</CardTitle>
                          <CardDescription className="text-slate-400">
                            Rough deployable capital based on ADV participation, position sizing, and turnover.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="grid gap-4 md:grid-cols-3">
                            <div className="rounded-lg border border-slate-800/50 bg-slate-800/30 p-3">
                              <div className="text-xs text-slate-500">Estimated Capacity</div>
                              <div className="font-mono text-lg text-cyan-300">
                                {formatUsd(results.aware.capacity_estimate.estimated_capacity_usd)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-slate-800/50 bg-slate-800/30 p-3">
                              <div className="text-xs text-slate-500">Weight-Limited</div>
                              <div className="font-mono text-lg text-slate-300">
                                {formatUsd(results.aware.capacity_estimate.weight_limited_capacity_usd)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-slate-800/50 bg-slate-800/30 p-3">
                              <div className="text-xs text-slate-500">Turnover-Limited</div>
                              <div className="font-mono text-lg text-slate-300">
                                {formatUsd(results.aware.capacity_estimate.turnover_limited_capacity_usd)}
                              </div>
                            </div>
                          </div>

                          <div className="rounded-lg border border-slate-800/50 bg-slate-800/20 p-3 text-xs text-slate-400">
                            Assumptions: participation {(
                              (results.aware.capacity_estimate.assumptions?.participation_rate ?? 0) * 100
                            ).toFixed(1)}
                            %, horizon {results.aware.capacity_estimate.assumptions?.horizon_days ?? 0} days, avg
                            turnover {(results.aware.capacity_estimate.assumptions?.avg_turnover ?? 0).toFixed(2)}.
                          </div>

                          {(results.aware.capacity_estimate.top_capacity_constraints ?? []).length > 0 && (
                            <div className="overflow-hidden rounded-lg border border-slate-800/50">
                              <table className="w-full text-sm">
                                <thead className="bg-slate-950/50 text-slate-400">
                                  <tr>
                                    <th className="px-3 py-2 text-left">Limiting Ticker</th>
                                    <th className="px-3 py-2 text-right">Implied Capacity</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(results.aware.capacity_estimate.top_capacity_constraints ?? []).map((row) => (
                                    <tr key={row.ticker} className="border-t border-slate-800/50 text-slate-300">
                                      <td className="px-3 py-2 font-mono">{row.ticker}</td>
                                      <td className="px-3 py-2 text-right font-mono">{formatUsd(row.capacity_usd)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    )}

                    {results.aware.sensitivity && <SensitivityHeatmaps analysis={results.aware.sensitivity} />}
                  </>
                ) : (
                  <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                    <CardContent className="py-6 text-sm text-slate-400">
                      Run a backtest to generate research diagnostics.
                    </CardContent>
                  </Card>
                )}
              </TabsContent>

              {/* Methodology Tab */}
              <TabsContent value="methodology" className="space-y-6">
                <Card className="border-slate-800/50 bg-slate-900/50 backdrop-blur">
                  <CardHeader>
                    <CardTitle className="text-white">Methodology</CardTitle>
                    <CardDescription className="text-slate-400">
                      Research approach, assumptions, and validation framework
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div>
                      <h3 className="mb-3 text-sm text-white">Data & Universe</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Daily OHLCV data from Stooq or Yahoo Finance (user-defined range)</p>
                        <p>• Universe: 100+ liquid US equities</p>
                        <p>• SPY used for regime classification</p>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-3 text-sm text-white">Feature Engineering</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Momentum: 12-1 month return (60d excluding last 5d)</p>
                        <p>• Short-term Reversal: Last 5-day return</p>
                        <p>• Volatility: 20-day realized volatility</p>
                        <p>• Volume Z-score: Normalized 20-day volume</p>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-3 text-sm text-white">Regime Definition</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Volatility: rolling 30-day SPY volatility (high-vol = top 30%)</p>
                        <p>• Trend: SPY above/below 200DMA (risk-on/off)</p>
                        <p>• Combined: volatility + trend for 4-regime classification</p>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-3 text-sm text-white">Model Training</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Ridge or Gradient Boosting for next-week return prediction</p>
                        <p>• Separate models trained for each regime (regime-aware mode)</p>
                        <p>• Walk-forward validation with a rolling lookback window</p>
                        <p>• Weekly rebalancing</p>
                      </div>
                    </div>
                    
                    <div>
                      <h3 className="mb-3 text-sm text-white">Risk Attribution</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• CAPM beta to SPY computed on rebalance returns</p>
                        <p>• Market-neutral returns = strategy returns minus beta * SPY</p>
                        <p>• 90% bootstrap confidence intervals for Sharpe and equity</p>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-3 text-sm text-white">Transaction Costs</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Base bps per trade applied to turnover</p>
                        <p>• Optional slippage penalty by liquidity and borrow costs on shorts</p>
                        <p>• Liquidity filter via minimum 20d ADV</p>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-3 text-sm text-white">Portfolio Construction</h3>
                      <div className="space-y-2 rounded-lg border border-slate-800/50 bg-slate-800/30 p-4 text-sm text-slate-300">
                        <p>• Long/short top/bottom decile or long-only top decile</p>
                        <p>• Equal-weighted positions with optional max weight constraints</p>
                        <p>• Optional beta neutrality and turnover caps</p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
