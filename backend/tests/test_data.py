import sys
from pathlib import Path

import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from data import _normalize_ohlcv, load_prices


def _sample_ohlcv(close_values: list[float]) -> pd.DataFrame:
    idx = pd.date_range("2020-01-01", periods=len(close_values), freq="D")
    return pd.DataFrame(
        {
            "open": close_values,
            "high": [v + 1 for v in close_values],
            "low": [v - 1 for v in close_values],
            "close": close_values,
            "volume": [1_000_000 + i for i in range(len(close_values))],
        },
        index=idx,
    )


def test_normalize_ohlcv_handles_tuple_columns():
    idx = pd.to_datetime(["2020-01-02", "2020-01-03"])
    columns = pd.MultiIndex.from_tuples(
        [
            ("Open", "SPY"),
            ("High", "SPY"),
            ("Low", "SPY"),
            ("Close", "SPY"),
            ("Volume", "SPY"),
        ]
    )
    df = pd.DataFrame(
        [[1.0, 1.2, 0.9, 1.1, 10], [1.1, 1.3, 1.0, 1.2, 11]],
        index=idx,
        columns=columns,
    )

    out = _normalize_ohlcv(df)

    assert {"open", "high", "low", "close", "volume"}.issubset(set(out.columns))
    assert out.index.is_monotonic_increasing


def test_load_prices_rejects_inverted_date_range():
    with pytest.raises(ValueError, match="Invalid date range"):
        load_prices([], "2025-01-01", "2020-12-31")


def test_load_prices_uses_cache_without_fetch(monkeypatch, tmp_path):
    cached = _sample_ohlcv([10.0, 11.0, 12.0])
    cache_file = tmp_path / "stooq_AAA.parquet"
    cached.to_parquet(cache_file)

    def _fail_fetch(*_args, **_kwargs):
        raise AssertionError("fetch should not be called when cache has data")

    monkeypatch.setattr("data._fetch_stooq", _fail_fetch)

    prices = load_prices(
        ["AAA"],
        "2020-01-01",
        "2020-01-03",
        source="stooq",
        cache_dir=tmp_path,
        allow_yfinance_fallback=False,
    )

    assert list(prices.close.columns) == ["AAA"]
    assert prices.close["AAA"].iloc[-1] == 12.0


def test_load_prices_refresh_cache_refetches(monkeypatch, tmp_path):
    cached = _sample_ohlcv([10.0, 10.0, 10.0])
    fetched = _sample_ohlcv([20.0, 21.0, 22.0])
    cache_file = tmp_path / "stooq_AAA.parquet"
    cached.to_parquet(cache_file)

    def _fetch_stub(*_args, **_kwargs):
        return fetched

    monkeypatch.setattr("data._fetch_stooq", _fetch_stub)

    prices = load_prices(
        ["AAA"],
        "2020-01-01",
        "2020-01-03",
        source="stooq",
        cache_dir=tmp_path,
        allow_yfinance_fallback=False,
        refresh_cache=True,
    )

    assert prices.close["AAA"].iloc[0] == 20.0

    updated = pd.read_parquet(cache_file)
    assert float(updated["close"].iloc[0]) == 20.0


def test_load_prices_falls_back_to_yfinance(monkeypatch, tmp_path):
    fallback = _sample_ohlcv([30.0, 31.0, 32.0])

    def _fetch_stooq_fail(*_args, **_kwargs):
        raise RuntimeError("stooq down")

    def _fetch_yf_stub(*_args, **_kwargs):
        return fallback

    monkeypatch.setattr("data._fetch_stooq", _fetch_stooq_fail)
    monkeypatch.setattr("data._fetch_yfinance", _fetch_yf_stub)

    prices = load_prices(
        ["AAA"],
        "2020-01-01",
        "2020-01-03",
        source="stooq",
        cache_dir=tmp_path,
        allow_yfinance_fallback=True,
    )

    assert prices.close["AAA"].iloc[-1] == 32.0
