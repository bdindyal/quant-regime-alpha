import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from backtest import BacktestConfig, run_backtest


def _make_prices(n_days: int = 260, n_assets: int = 6):
    dates = pd.date_range("2020-01-01", periods=n_days, freq="B")
    rng = np.random.default_rng(42)
    returns = rng.normal(0, 0.01, size=(n_days, n_assets))
    prices = 100 * np.exp(np.cumsum(returns, axis=0))
    close = pd.DataFrame(prices, index=dates, columns=[f"T{i}" for i in range(n_assets)])
    volume = pd.DataFrame(
        rng.integers(1_000_000, 5_000_000, size=(n_days, n_assets)),
        index=dates,
        columns=close.columns,
    )
    regime = pd.Series(np.where(np.arange(n_days) % 2 == 0, "low_vol", "high_vol"), index=dates)
    benchmark_returns = pd.Series(rng.normal(0, 0.01, size=n_days), index=dates)
    return close, volume, regime, benchmark_returns


def test_run_backtest_smoke():
    close, volume, regime, benchmark_returns = _make_prices()
    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.4,
        cost_bps=5.0,
        model_type="ridge",
    )
    result = run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)

    assert result["returns"].empty is False
    assert result["equity"].empty is False
    assert result["feature_importance"].empty is False
    assert "CAGR" in result["metrics"]
    assert "Sharpe" in result["metrics"]


def test_turnover_cap_respected():
    close, volume, regime, benchmark_returns = _make_prices()
    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.5,
        cost_bps=5.0,
        max_turnover=0.2,
        model_type="ridge",
    )
    result = run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)

    assert result["turnover"].empty is False
    assert result["turnover"].max() <= 0.2 + 1e-6


def test_long_only_positions_are_non_negative():
    close, volume, regime, benchmark_returns = _make_prices(n_assets=10)
    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.2,
        cost_bps=5.0,
        long_short=False,
        model_type="ridge",
    )
    result = run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)

    assert result["positions"]
    for weights in result["positions"].values():
        assert (weights >= -1e-12).all()
        if not weights.empty:
            assert abs(weights.sum() - 1.0) < 1e-8


def test_feature_importance_fallback_path(monkeypatch):
    close, volume, regime, benchmark_returns = _make_prices(n_assets=8)

    monkeypatch.setattr("backtest._extract_feature_importance", lambda *_args, **_kwargs: None)

    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.25,
        cost_bps=5.0,
        model_type="ridge",
    )
    result = run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)

    assert result["returns"].empty is False
    assert result["feature_importance"].empty is False
    assert result["feature_importance"].sort_values(ascending=False).equals(
        result["feature_importance"]
    )


def test_high_min_adv_can_disable_trading():
    close, volume, regime, benchmark_returns = _make_prices(n_assets=6)
    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.5,
        cost_bps=5.0,
        min_adv=1e15,
        model_type="ridge",
    )
    result = run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)

    assert result["returns"].empty
    assert result["equity"].empty
    assert result["metrics"]["CAGR"] == 0.0
    assert result["metrics"]["Sharpe"] == 0.0


def test_unknown_model_raises():
    close, volume, regime, benchmark_returns = _make_prices(n_assets=6)
    config = BacktestConfig(
        rebalance_freq="W-FRI",
        train_lookback_days=120,
        min_train_samples=60,
        top_pct=0.5,
        cost_bps=5.0,
        model_type="not_a_model",
    )

    with pytest.raises(ValueError, match="Unknown model type"):
        run_backtest(close, volume, regime, config, benchmark_returns=benchmark_returns)
