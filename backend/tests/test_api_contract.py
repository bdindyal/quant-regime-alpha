import importlib
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pandas as pd
import pytest

pytest.importorskip("fastapi")

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

api = importlib.import_module("api")


def _price_payload(tickers: list[str], start: str, end: str) -> SimpleNamespace:
    dates = pd.bdate_range(start=start, end=end)
    if len(dates) < 30:
        dates = pd.bdate_range(start="2020-01-01", periods=60)
    close = pd.DataFrame(index=dates)
    volume = pd.DataFrame(index=dates)
    for i, ticker in enumerate(tickers):
        base = 100 + i * 5
        close[ticker] = np.linspace(base, base * 1.1, len(dates))
        volume[ticker] = 1_000_000 + i * 10_000
    return SimpleNamespace(close=close, volume=volume, ohlcv={})


def _stub_run_backtest(*_args, **_kwargs):
    idx = pd.to_datetime(["2020-02-07", "2020-02-14", "2020-02-21"])
    returns = pd.Series([0.01, -0.005, 0.012], index=idx)
    turnover = pd.Series([0.2, 0.15, 0.1], index=idx)
    equity = (1.0 + returns).cumprod()
    positions = {idx[-1]: pd.Series({"AAA": 0.6, "BBB": 0.4, "CCC": -0.3})}
    feature_importance = pd.Series({"momentum_60_5": 0.4, "reversal_5d": 0.2})
    return {
        "returns": returns,
        "turnover": turnover,
        "equity": equity,
        "positions": positions,
        "feature_importance": feature_importance,
        "metrics": {
            "CAGR": 0.12,
            "Sharpe": 1.4,
            "Max Drawdown": -0.08,
            "Hit Rate": 0.66,
            "Turnover": float(turnover.mean()),
        },
    }


def test_get_backtest_contract_with_custom_tickers(monkeypatch):
    monkeypatch.setattr(api, "run_backtest", _stub_run_backtest)
    monkeypatch.setattr(
        api,
        "load_prices",
        lambda tickers, start, end, source="stooq", refresh_cache=False: _price_payload(
            list(tickers), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "load_universe_prices",
        lambda start, end, universe=None, source="stooq", refresh_cache=False: _price_payload(
            list(universe or []), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "label_regime",
        lambda spy_close, method="vol": pd.Series("low_vol", index=spy_close.index),
    )

    out = api.get_backtest(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-03-31").date(),
        source="stooq",
        method="vol",
        universe_size=2,
        tickers=" msft, aapl, msft ",
        long_short=False,
        top_pct=0.2,
        model="ridge",
        include_research=True,
    )

    assert out["config"]["tickers"] == ["MSFT", "AAPL"]
    assert "feature_importance" in out
    assert out["feature_importance"]["features"] == ["momentum_60_5", "reversal_5d"]
    assert len(out["returns"]["index"]) == 3
    assert "regime_decomposition" in out
    assert "regime_transition" in out
    assert "alpha_decay" in out
    assert "capacity_estimate" in out
    assert "sensitivity" in out


def test_get_backtest_includes_regime_transition_without_research(monkeypatch):
    monkeypatch.setattr(api, "run_backtest", _stub_run_backtest)
    monkeypatch.setattr(
        api,
        "load_prices",
        lambda tickers, start, end, source="stooq", refresh_cache=False: _price_payload(
            list(tickers), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "load_universe_prices",
        lambda start, end, universe=None, source="stooq", refresh_cache=False: _price_payload(
            list(universe or []), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "label_regime",
        lambda spy_close, method="vol": pd.Series("low_vol", index=spy_close.index),
    )

    out = api.get_backtest(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-03-31").date(),
        source="stooq",
        method="vol",
        include_research=False,
    )

    assert "regime_transition" in out
    assert "alpha_decay" not in out
    assert "capacity_estimate" not in out
    assert "sensitivity" not in out


def test_get_signals_respects_long_short_flag(monkeypatch):
    monkeypatch.setattr(api, "run_backtest", _stub_run_backtest)
    monkeypatch.setattr(
        api,
        "load_prices",
        lambda tickers, start, end, source="stooq", refresh_cache=False: _price_payload(
            list(tickers), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "load_universe_prices",
        lambda start, end, universe=None, source="stooq", refresh_cache=False: _price_payload(
            list(universe or []), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "label_regime",
        lambda spy_close, method="vol": pd.Series("low_vol", index=spy_close.index),
    )

    out_long_only = api.get_signals(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-03-31").date(),
        long_short=False,
        top_pct=0.34,
    )
    out_long_short = api.get_signals(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-03-31").date(),
        long_short=True,
        top_pct=0.34,
    )

    assert out_long_only["signals"]
    assert all(signal["weight"] >= 0 for signal in out_long_only["signals"])
    assert any(signal["weight"] < 0 for signal in out_long_short["signals"])


def test_get_regime_forwards_refresh_flag(monkeypatch):
    seen = {"refresh_cache": None}

    def _load_prices(tickers, start, end, source="stooq", refresh_cache=False):
        seen["refresh_cache"] = refresh_cache
        return _price_payload(list(tickers), start, end)

    monkeypatch.setattr(api, "load_prices", _load_prices)
    monkeypatch.setattr(
        api,
        "label_regime",
        lambda spy_close, method="vol": pd.Series("low_vol", index=spy_close.index),
    )

    out = api.get_regime(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-03-31").date(),
        cache_bust="force-refresh",
    )

    assert seen["refresh_cache"] is True
    assert set(out.keys()) == {"spy", "regime"}
    assert len(out["spy"]["index"]) > 0


def test_get_signal_attribution_contract(monkeypatch):
    monkeypatch.setattr(
        api,
        "load_prices",
        lambda tickers, start, end, source="stooq", refresh_cache=False: _price_payload(
            list(tickers), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "load_universe_prices",
        lambda start, end, universe=None, source="stooq", refresh_cache=False: _price_payload(
            list(universe or []), start, end
        ),
    )
    monkeypatch.setattr(
        api,
        "label_regime",
        lambda spy_close, method="vol": pd.Series(
            np.where(np.arange(len(spy_close)) % 2 == 0, "low_vol", "high_vol"),
            index=spy_close.index,
        ),
    )

    def _make_features(close: pd.DataFrame, _volume: pd.DataFrame) -> pd.DataFrame:
        target = close.pct_change(5).shift(-5).stack().dropna()
        idx = target.index
        return pd.DataFrame(
            {
                "feature_a": np.linspace(0.0, 1.0, len(idx)),
                "feature_b": np.linspace(1.0, 0.0, len(idx)),
            },
            index=idx,
        )

    monkeypatch.setattr(api, "make_features", _make_features)

    out = api.get_signal_attribution(
        start=pd.Timestamp("2020-01-01").date(),
        end=pd.Timestamp("2020-04-30").date(),
        method="vol",
    )

    assert out["features"] == ["feature_a", "feature_b"]
    assert set(out["regime_order"]) == {"low_vol", "high_vol"}
    assert set(out["regimes"].keys()) == {"low_vol", "high_vol"}
    assert out["counts"]["overall"] > 0
