from __future__ import annotations

import hashlib
import json
from datetime import date
from typing import Any

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from backtest import BacktestConfig, run_backtest
from data import TICKER_UNIVERSE, load_prices, load_universe_prices
from features import make_features
from metrics import cagr, hit_rate, max_drawdown, sharpe
from regime import label_regime


app = FastAPI(title="Regime-Aware Equity Alpha Platform API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


_CACHE: dict[str, dict[str, Any]] = {}


def _cache_key(payload: dict[str, Any]) -> str:
    blob = json.dumps(payload, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(blob).hexdigest()


def _series_to_json(series: pd.Series) -> dict[str, Any]:
    series = series.dropna()
    return {"index": series.index.astype(str).tolist(), "values": series.values.tolist()}


def _frame_to_json(frame: pd.DataFrame) -> dict[str, Any]:
    frame = frame.dropna(how="all")
    return {
        "index": frame.index.astype(str).tolist(),
        "columns": frame.columns.tolist(),
        "values": frame.values.tolist(),
    }


def _metrics_from_returns(returns: pd.Series, periods_per_year: int) -> dict[str, float]:
    equity = (1 + returns).cumprod()
    return {
        "CAGR": cagr(returns, periods_per_year),
        "Sharpe": sharpe(returns, periods_per_year),
        "Max Drawdown": max_drawdown(equity),
        "Hit Rate": hit_rate(returns),
        "Turnover": 0.0,
    }


def _beta(returns: pd.Series, benchmark: pd.Series) -> float:
    aligned = pd.concat([returns, benchmark], axis=1).dropna()
    if aligned.empty:
        return 0.0
    r = aligned.iloc[:, 0].values
    b = aligned.iloc[:, 1].values
    var = np.var(b)
    if var == 0:
        return 0.0
    return float(np.cov(r, b)[0, 1] / var)


def _bootstrap_ci(
    returns: pd.Series,
    periods_per_year: int,
    samples: int = 200,
    alpha: float = 0.1,
) -> dict[str, Any] | None:
    returns = returns.dropna()
    if returns.shape[0] < 20:
        return None

    n = returns.shape[0]
    rng = np.random.default_rng(42)
    samples_idx = rng.integers(0, n, size=(samples, n))
    sample_returns = returns.values[samples_idx]

    equity_paths = (1 + sample_returns).cumprod(axis=1)
    lower = np.quantile(equity_paths, alpha / 2, axis=0)
    upper = np.quantile(equity_paths, 1 - alpha / 2, axis=0)

    sharpe_vals = []
    for i in range(samples):
        sr = sharpe(pd.Series(sample_returns[i]), periods_per_year)
        sharpe_vals.append(sr)
    sharpe_low = float(np.quantile(sharpe_vals, alpha / 2))
    sharpe_high = float(np.quantile(sharpe_vals, 1 - alpha / 2))

    return {
        "equity_lower": lower.tolist(),
        "equity_upper": upper.tolist(),
        "sharpe_ci": [sharpe_low, sharpe_high],
    }


def _regime_order(method: str) -> list[str]:
    if method == "trend":
        return ["risk_on", "risk_off"]
    if method == "vol_trend":
        return [
            "low_vol_risk_on",
            "low_vol_risk_off",
            "high_vol_risk_on",
            "high_vol_risk_off",
        ]
    return ["low_vol", "high_vol"]


def _validate_date_range(start: date, end: date) -> None:
    if start > end:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid date range: start ({start.isoformat()}) "
                f"must be on or before end ({end.isoformat()})."
            ),
        )


def _parse_tickers(tickers: str | None) -> list[str]:
    if not tickers:
        return []
    parsed: list[str] = []
    for raw in tickers.split(","):
        ticker = raw.strip().upper().replace(".", "-")
        if not ticker:
            continue
        if ticker not in parsed:
            parsed.append(ticker)
    return parsed


def _resolve_universe(tickers: str | None, universe_size: int) -> list[str]:
    custom = _parse_tickers(tickers)
    if custom:
        return custom[: max(1, universe_size)] if universe_size > 0 else custom
    return TICKER_UNIVERSE[: max(1, min(universe_size, len(TICKER_UNIVERSE)))]


def _ordered_labels(observed: list[str], preferred: list[str]) -> list[str]:
    labels = [label for label in preferred if label in observed]
    for label in observed:
        if label not in labels:
            labels.append(label)
    return labels


def _regime_transition_analysis(regime: pd.Series, preferred_order: list[str]) -> dict[str, Any]:
    series = regime.dropna().astype(str)
    if series.empty:
        return {
            "regimes": [],
            "transition_probs": [],
            "transition_counts": [],
            "stay_probability": {},
            "expected_duration": {},
            "overall_expected_duration": 0.0,
        }

    observed = list(series.drop_duplicates())
    labels = _ordered_labels(observed, preferred_order)
    counts = pd.DataFrame(0, index=labels, columns=labels, dtype=float)

    values = series.values.tolist()
    for current, nxt in zip(values[:-1], values[1:]):
        if current in counts.index and nxt in counts.columns:
            counts.loc[current, nxt] += 1.0

    row_totals = counts.sum(axis=1)
    probs = counts.div(row_totals.replace(0, np.nan), axis=0).fillna(0.0)

    run_lengths: dict[str, list[int]] = {label: [] for label in labels}
    current = values[0]
    length = 1
    for value in values[1:]:
        if value == current:
            length += 1
        else:
            if current in run_lengths:
                run_lengths[current].append(length)
            current = value
            length = 1
    if current in run_lengths:
        run_lengths[current].append(length)

    expected_duration = {
        label: float(np.mean(run_lengths[label])) if run_lengths[label] else 0.0
        for label in labels
    }
    all_runs = [run for runs in run_lengths.values() for run in runs]
    overall_expected_duration = float(np.mean(all_runs)) if all_runs else 0.0

    return {
        "regimes": labels,
        "transition_probs": probs.loc[labels, labels].values.tolist(),
        "transition_counts": counts.loc[labels, labels].values.tolist(),
        "stay_probability": {
            label: float(probs.loc[label, label]) if label in probs.index else 0.0
            for label in labels
        },
        "expected_duration": expected_duration,
        "overall_expected_duration": overall_expected_duration,
    }


def _regime_performance_decomposition(
    returns: pd.Series,
    regime: pd.Series,
    periods_per_year: int,
    preferred_order: list[str],
) -> dict[str, Any]:
    returns = returns.dropna()
    if returns.empty:
        return {"regimes": [], "rows": []}

    regime_on_returns = regime.reindex(returns.index, method="ffill").astype(str)
    observed = list(regime_on_returns.dropna().drop_duplicates())
    labels = _ordered_labels(observed, preferred_order)
    total = int(returns.shape[0])
    rows: list[dict[str, Any]] = []

    for label in labels:
        mask = regime_on_returns == label
        subset = returns[mask].dropna()
        if subset.empty:
            rows.append(
                {
                    "regime": label,
                    "periods": 0,
                    "share": 0.0,
                    "CAGR": 0.0,
                    "Sharpe": 0.0,
                    "Max Drawdown": 0.0,
                    "Hit Rate": 0.0,
                }
            )
            continue

        metrics = _metrics_from_returns(subset, periods_per_year)
        rows.append(
            {
                "regime": label,
                "periods": int(subset.shape[0]),
                "share": float(subset.shape[0] / total) if total > 0 else 0.0,
                "CAGR": float(metrics["CAGR"]),
                "Sharpe": float(metrics["Sharpe"]),
                "Max Drawdown": float(metrics["Max Drawdown"]),
                "Hit Rate": float(metrics["Hit Rate"]),
            }
        )

    return {"regimes": labels, "rows": rows}


def _cross_sectional_ic(feature: pd.Series, target: pd.Series) -> float:
    aligned = pd.concat([feature.rename("x"), target.rename("y")], axis=1).dropna()
    if aligned.empty:
        return 0.0

    def _corr(group: pd.DataFrame) -> float:
        if group.shape[0] < 2:
            return np.nan
        value = group["x"].corr(group["y"])
        return np.nan if pd.isna(value) else float(value)

    by_date = aligned.groupby(level=0, sort=False).apply(_corr)
    if by_date.dropna().empty:
        return 0.0
    return float(by_date.mean())


def _alpha_decay_analysis(
    close: pd.DataFrame,
    volume: pd.DataFrame,
    horizons: list[int] | None = None,
) -> dict[str, Any]:
    horizons = horizons or [5, 10, 20]
    X = make_features(close, volume)
    if X.empty:
        return {
            "horizons_days": horizons,
            "aggregate_ic": [0.0 for _ in horizons],
            "aggregate_abs_ic": [0.0 for _ in horizons],
            "per_feature": {},
        }

    per_feature: dict[str, list[float]] = {feature: [] for feature in X.columns}
    aggregate_ic: list[float] = []
    aggregate_abs_ic: list[float] = []

    for horizon in horizons:
        target = close.pct_change(horizon, fill_method=None).shift(-horizon).stack().rename("future_ret")
        X_aligned, y_aligned = X.align(target, join="inner", axis=0)
        if X_aligned.empty or y_aligned.empty:
            aggregate_ic.append(0.0)
            aggregate_abs_ic.append(0.0)
            for feature in per_feature:
                per_feature[feature].append(0.0)
            continue

        ic_values = []
        abs_values = []
        for feature in X_aligned.columns:
            ic = _cross_sectional_ic(X_aligned[feature], y_aligned)
            per_feature[feature].append(ic)
            ic_values.append(ic)
            abs_values.append(abs(ic))

        aggregate_ic.append(float(np.mean(ic_values)) if ic_values else 0.0)
        aggregate_abs_ic.append(float(np.mean(abs_values)) if abs_values else 0.0)

    return {
        "horizons_days": horizons,
        "horizons_weeks": [round(h / 5.0, 2) for h in horizons],
        "aggregate_ic": aggregate_ic,
        "aggregate_abs_ic": aggregate_abs_ic,
        "per_feature": per_feature,
    }


def _capacity_estimate(
    result: dict[str, Any],
    close: pd.DataFrame,
    volume: pd.DataFrame,
    config: BacktestConfig,
    participation_rate: float = 0.05,
) -> dict[str, Any]:
    positions: dict[pd.Timestamp, pd.Series] = result.get("positions", {})
    if not positions:
        return {
            "estimated_capacity_usd": 0.0,
            "weight_limited_capacity_usd": 0.0,
            "turnover_limited_capacity_usd": 0.0,
            "assumptions": {
                "participation_rate": participation_rate,
                "horizon_days": config.horizon_days,
            },
            "top_capacity_constraints": [],
        }

    latest_date = max(positions.keys())
    weights = positions[latest_date].dropna()
    weights = weights[weights.abs() > 1e-12]
    if weights.empty:
        return {
            "estimated_capacity_usd": 0.0,
            "weight_limited_capacity_usd": 0.0,
            "turnover_limited_capacity_usd": 0.0,
            "assumptions": {
                "participation_rate": participation_rate,
                "horizon_days": config.horizon_days,
            },
            "top_capacity_constraints": [],
        }

    adv_20d = (close * volume).rolling(20).mean()
    if latest_date not in adv_20d.index:
        return {
            "estimated_capacity_usd": 0.0,
            "weight_limited_capacity_usd": 0.0,
            "turnover_limited_capacity_usd": 0.0,
            "assumptions": {
                "participation_rate": participation_rate,
                "horizon_days": config.horizon_days,
            },
            "top_capacity_constraints": [],
        }

    adv_today = adv_20d.loc[latest_date].reindex(weights.index).fillna(0.0)
    tradable_dollars = adv_today * participation_rate
    per_name_capacity = tradable_dollars / weights.abs().replace(0, np.nan)
    weight_limited = float(per_name_capacity.min(skipna=True)) if not per_name_capacity.empty else 0.0
    if not np.isfinite(weight_limited):
        weight_limited = 0.0

    turnover_avg = float(result.get("turnover", pd.Series(dtype=float)).mean() or 0.0)
    horizon_days = max(1, int(config.horizon_days))
    turnover_limited = weight_limited
    if turnover_avg > 0:
        turnover_limited = float((tradable_dollars.sum() * horizon_days) / turnover_avg)

    estimated = float(min(weight_limited, turnover_limited))
    if not np.isfinite(estimated):
        estimated = 0.0

    constraints = (
        per_name_capacity.sort_values()
        .head(5)
        .dropna()
        .items()
    )
    top_capacity_constraints = [
        {"ticker": ticker, "capacity_usd": float(value)} for ticker, value in constraints
    ]

    return {
        "estimated_capacity_usd": max(estimated, 0.0),
        "weight_limited_capacity_usd": max(weight_limited, 0.0),
        "turnover_limited_capacity_usd": max(turnover_limited, 0.0),
        "assumptions": {
            "participation_rate": participation_rate,
            "horizon_days": horizon_days,
            "avg_turnover": turnover_avg,
            "latest_rebalance": str(latest_date.date()),
        },
        "top_capacity_constraints": top_capacity_constraints,
    }


def _sensitivity_grid(current: float, defaults: list[float], min_value: float, max_value: float) -> list[float]:
    values = defaults + [current]
    clipped = [min(max(v, min_value), max_value) for v in values]
    rounded = sorted({round(v, 4) for v in clipped})
    return rounded


def _sensitivity_analysis(
    close: pd.DataFrame,
    volume: pd.DataFrame,
    regime: pd.Series,
    benchmark_returns: pd.Series,
    config: BacktestConfig,
) -> dict[str, Any]:
    top_values = _sensitivity_grid(
        config.top_pct,
        [max(config.top_pct * 0.7, 0.05), config.top_pct, min(config.top_pct * 1.3, 0.3)],
        0.05,
        0.30,
    )
    cost_values = _sensitivity_grid(
        config.cost_bps,
        [0.0, config.cost_bps, max(5.0, config.cost_bps * 2.0)],
        0.0,
        50.0,
    )
    turnover_candidates = [
        0.25,
        0.5,
        1.0,
    ]
    if config.max_turnover is not None and config.max_turnover > 0:
        turnover_candidates.append(config.max_turnover)
        turnover_candidates.append(min(2.0, config.max_turnover * 1.5))
    turnover_values = sorted({round(v, 4) for v in turnover_candidates if v > 0})

    base_kwargs = {
        "rebalance_freq": config.rebalance_freq,
        "horizon_days": config.horizon_days,
        "long_short": config.long_short,
        "top_pct": config.top_pct,
        "cost_bps": config.cost_bps,
        "slippage_bps": config.slippage_bps,
        "borrow_bps": config.borrow_bps,
        "min_adv": config.min_adv,
        "regime_aware": config.regime_aware,
        "model_type": config.model_type,
        "train_lookback_days": config.train_lookback_days,
        "min_train_samples": config.min_train_samples,
        "periods_per_year": config.periods_per_year,
        "max_weight": config.max_weight,
        "max_turnover": config.max_turnover,
        "beta_neutral": config.beta_neutral,
        "beta_lookback_days": config.beta_lookback_days,
    }

    def _sharpe_for(**overrides: Any) -> float:
        params = base_kwargs.copy()
        params.update(overrides)
        trial = BacktestConfig(**params)
        trial_result = run_backtest(close, volume, regime, trial, benchmark_returns=benchmark_returns)
        return float(trial_result["metrics"].get("Sharpe", 0.0))

    top_vs_cost = []
    for top in top_values:
        row = []
        for cost in cost_values:
            row.append(_sharpe_for(top_pct=top, cost_bps=cost))
        top_vs_cost.append(row)

    top_vs_turnover = []
    for top in top_values:
        row = []
        for turnover in turnover_values:
            row.append(_sharpe_for(top_pct=top, max_turnover=turnover))
        top_vs_turnover.append(row)

    cost_sweep = [{"cost_bps": cost, "sharpe": _sharpe_for(cost_bps=cost)} for cost in cost_values]

    return {
        "top_pct_values": top_values,
        "cost_bps_values": cost_values,
        "turnover_values": turnover_values,
        "top_vs_cost_sharpe": top_vs_cost,
        "top_vs_turnover_sharpe": top_vs_turnover,
        "cost_sweep": cost_sweep,
    }


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/regime")
def get_regime(
    start: date,
    end: date,
    source: str = "stooq",
    method: str = "vol",
    cache_bust: str | None = None,
) -> dict[str, Any]:
    _validate_date_range(start, end)
    refresh_cache = cache_bust is not None
    spy_prices = load_prices(
        ["SPY"],
        str(start),
        str(end),
        source=source,
        refresh_cache=refresh_cache,
    )
    spy_close = spy_prices.close["SPY"].dropna()
    regime = label_regime(spy_close, method=method)
    return {
        "spy": _series_to_json(spy_close),
        "regime": _series_to_json(regime),
    }


@app.get("/backtest")
def get_backtest(
    start: date,
    end: date,
    source: str = "stooq",
    method: str = "vol",
    universe_size: int = 120,
    tickers: str | None = None,
    long_short: bool = True,
    top_pct: float = 0.10,
    cost_bps: float = 10.0,
    slippage_bps: float = 0.0,
    borrow_bps: float = 0.0,
    min_adv: float = 0.0,
    model: str = "ridge",
    beta_neutral: bool = False,
    max_weight: float | None = None,
    max_turnover: float | None = None,
    horizon_days: int = 5,
    regime_aware: bool = True,
    include_research: bool = False,
    oos_periods: int = 52,
    ci_samples: int = 200,
    cache_bust: str | None = None,
) -> dict[str, Any]:
    _validate_date_range(start, end)

    max_weight = None if max_weight is None or max_weight <= 0 else max_weight
    max_turnover = None if max_turnover is None or max_turnover <= 0 else max_turnover
    min_adv = max(0.0, min_adv)
    refresh_cache = cache_bust is not None
    universe = _resolve_universe(tickers, universe_size)

    payload = {
        "start": str(start),
        "end": str(end),
        "source": source,
        "method": method,
        "universe_size": universe_size,
        "tickers": universe,
        "long_short": long_short,
        "top_pct": top_pct,
        "cost_bps": cost_bps,
        "slippage_bps": slippage_bps,
        "borrow_bps": borrow_bps,
        "min_adv": min_adv,
        "model": model,
        "beta_neutral": beta_neutral,
        "max_weight": max_weight,
        "max_turnover": max_turnover,
        "horizon_days": horizon_days,
        "regime_aware": regime_aware,
        "include_research": include_research,
        "oos_periods": oos_periods,
        "ci_samples": ci_samples,
    }
    if cache_bust is None:
        key = _cache_key(payload)
        if key in _CACHE:
            return _CACHE[key]
    else:
        key = None

    spy_prices = load_prices(
        ["SPY"],
        str(start),
        str(end),
        source=source,
        refresh_cache=refresh_cache,
    )
    spy_close = spy_prices.close["SPY"].dropna()
    benchmark_returns = spy_close.pct_change(fill_method=None).dropna()
    regime = label_regime(spy_close, method=method)
    regime_order = _regime_order(method)

    prices = load_universe_prices(
        str(start),
        str(end),
        universe=universe,
        source=source,
        refresh_cache=refresh_cache,
    )

    config = BacktestConfig(
        long_short=long_short,
        top_pct=top_pct,
        cost_bps=cost_bps,
        slippage_bps=slippage_bps,
        borrow_bps=borrow_bps,
        min_adv=min_adv,
        regime_aware=regime_aware,
        model_type=model,
        max_weight=max_weight,
        max_turnover=max_turnover,
        beta_neutral=beta_neutral,
        horizon_days=horizon_days,
    )
    result = run_backtest(
        prices.close,
        prices.volume,
        regime,
        config,
        benchmark_returns=benchmark_returns,
    )

    returns_series = result["returns"]
    turnover_series = result["turnover"]

    spy_on_dates = spy_close.reindex(returns_series.index, method="ffill")
    aligned_benchmark = spy_on_dates.pct_change(fill_method=None)
    beta_value = _beta(returns_series, aligned_benchmark)
    neutral_returns = returns_series - beta_value * aligned_benchmark

    neutral_metrics = _metrics_from_returns(neutral_returns.dropna(), config.periods_per_year)
    neutral_metrics["Turnover"] = turnover_series.mean() if not turnover_series.empty else 0.0

    oos_metrics: dict[str, float] | None = None
    if not returns_series.empty and oos_periods > 0:
        oos_returns = returns_series.tail(oos_periods)
        oos_metrics = _metrics_from_returns(oos_returns, config.periods_per_year)
        oos_metrics["Turnover"] = (
            turnover_series.tail(oos_periods).mean()
            if not turnover_series.empty
            else 0.0
        )

    splits = None
    if returns_series.shape[0] > oos_periods > 0:
        test_start = returns_series.index[-oos_periods]
        train_end = returns_series.index[-oos_periods - 1]
        splits = {
            "train_start": str(returns_series.index[0].date()),
            "train_end": str(train_end.date()),
            "test_start": str(test_start.date()),
            "test_end": str(returns_series.index[-1].date()),
        }

    ci = _bootstrap_ci(returns_series, config.periods_per_year, samples=ci_samples)

    feature_importance = result.get("feature_importance", pd.Series(dtype=float))
    regime_decomposition = _regime_performance_decomposition(
        returns_series,
        regime,
        config.periods_per_year,
        regime_order,
    )

    response = {
        "metrics": result["metrics"],
        "oos_metrics": oos_metrics,
        "splits": splits,
        "beta": beta_value,
        "neutral_metrics": neutral_metrics,
        "equity": _series_to_json(result["equity"]),
        "returns": _series_to_json(result["returns"]),
        "turnover": _series_to_json(result["turnover"]),
        "neutral_equity": _series_to_json((1 + neutral_returns.dropna()).cumprod()),
        "neutral_returns": _series_to_json(neutral_returns.dropna()),
        "ci": ci,
        "feature_importance": {
            "features": feature_importance.index.tolist(),
            "values": [float(v) for v in feature_importance.values],
        },
        "regime_decomposition": regime_decomposition,
        "regime_transition": _regime_transition_analysis(regime, regime_order),
        "config": payload,
    }

    if include_research:
        response["alpha_decay"] = _alpha_decay_analysis(prices.close, prices.volume)
        response["capacity_estimate"] = _capacity_estimate(result, prices.close, prices.volume, config)
        response["sensitivity"] = _sensitivity_analysis(
            prices.close,
            prices.volume,
            regime,
            benchmark_returns,
            config,
        )

    if key is not None:
        _CACHE[key] = response
    return response


@app.get("/signals")
def get_signals(
    start: date,
    end: date,
    source: str = "stooq",
    method: str = "vol",
    universe_size: int = 120,
    tickers: str | None = None,
    long_short: bool = True,
    top_pct: float = 0.10,
    cost_bps: float = 10.0,
    slippage_bps: float = 0.0,
    borrow_bps: float = 0.0,
    min_adv: float = 0.0,
    model: str = "ridge",
    beta_neutral: bool = False,
    max_weight: float | None = None,
    max_turnover: float | None = None,
    horizon_days: int = 5,
    cache_bust: str | None = None,
) -> dict[str, Any]:
    _validate_date_range(start, end)

    max_weight = None if max_weight is None or max_weight <= 0 else max_weight
    max_turnover = None if max_turnover is None or max_turnover <= 0 else max_turnover
    min_adv = max(0.0, min_adv)
    refresh_cache = cache_bust is not None
    universe = _resolve_universe(tickers, universe_size)

    spy_prices = load_prices(
        ["SPY"],
        str(start),
        str(end),
        source=source,
        refresh_cache=refresh_cache,
    )
    spy_close = spy_prices.close["SPY"].dropna()
    spy_returns = spy_close.pct_change(fill_method=None).dropna()
    regime = label_regime(spy_close, method=method)

    prices = load_universe_prices(
        str(start),
        str(end),
        universe=universe,
        source=source,
        refresh_cache=refresh_cache,
    )

    config = BacktestConfig(
        long_short=long_short,
        top_pct=top_pct,
        cost_bps=cost_bps,
        slippage_bps=slippage_bps,
        borrow_bps=borrow_bps,
        min_adv=min_adv,
        regime_aware=True,
        model_type=model,
        max_weight=max_weight,
        max_turnover=max_turnover,
        beta_neutral=beta_neutral,
        horizon_days=horizon_days,
    )
    result = run_backtest(prices.close, prices.volume, regime, config, benchmark_returns=spy_returns)
    latest_date = max(result["positions"].keys()) if result["positions"] else None

    if latest_date is None:
        return {"date": None, "signals": []}

    weights = result["positions"][latest_date].sort_values(ascending=False)
    top_n = max(1, int(len(weights) * top_pct))
    top = weights.head(top_n)
    bottom = weights.tail(top_n) if long_short else pd.Series([], dtype=float)

    signals = []
    for ticker, weight in top.items():
        signals.append({"ticker": ticker, "weight": float(weight)})
    for ticker, weight in bottom.items():
        signals.append({"ticker": ticker, "weight": float(weight)})

    return {
        "date": str(latest_date.date()),
        "regime": regime.reindex([latest_date], method="ffill").iloc[0],
        "signals": signals,
    }


@app.get("/signal_attribution")
def get_signal_attribution(
    start: date,
    end: date,
    source: str = "stooq",
    method: str = "vol",
    universe_size: int = 120,
    tickers: str | None = None,
    cache_bust: str | None = None,
) -> dict[str, Any]:
    _validate_date_range(start, end)
    refresh_cache = cache_bust is not None
    universe = _resolve_universe(tickers, universe_size)

    spy_prices = load_prices(
        ["SPY"],
        str(start),
        str(end),
        source=source,
        refresh_cache=refresh_cache,
    )
    spy_close = spy_prices.close["SPY"].dropna()
    regime = label_regime(spy_close, method=method)

    prices = load_universe_prices(
        str(start),
        str(end),
        universe=universe,
        source=source,
        refresh_cache=refresh_cache,
    )

    close = prices.close
    volume = prices.volume
    returns = close.pct_change(5, fill_method=None).shift(-5)
    y = returns.stack().rename("future_ret")

    X = make_features(close, volume)
    X, y = X.align(y, join="inner", axis=0)

    if X.empty or y.empty:
        return {"features": [], "overall": [], "regime_order": [], "regimes": {}, "counts": {}}

    date_index = X.index.get_level_values(0)
    regime_for_rows = regime.reindex(date_index, method="ffill").values

    def _corr_for_mask(mask: pd.Series) -> list[float]:
        subset_X = X[mask]
        subset_y = y[mask]
        if subset_X.empty or subset_y.empty:
            return [0.0 for _ in X.columns]
        values = []
        for col in X.columns:
            corr = subset_X[col].corr(subset_y)
            values.append(0.0 if pd.isna(corr) else float(corr))
        return values

    overall = _corr_for_mask(pd.Series(True, index=X.index))

    regime_order = _regime_order(method)
    regimes: dict[str, list[float]] = {}
    counts: dict[str, int] = {"overall": int(len(X))}

    for label in regime_order:
        mask = pd.Series(regime_for_rows == label, index=X.index)
        regimes[label] = _corr_for_mask(mask)
        counts[label] = int(mask.sum())

    response = {
        "features": X.columns.tolist(),
        "overall": overall,
        "regime_order": regime_order,
        "regimes": regimes,
        "counts": counts,
    }
    return response
