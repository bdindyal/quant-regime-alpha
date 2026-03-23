from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import pandas as pd
from pandas_datareader import data as pdr

try:
    import yfinance as yf

    _HAS_YF = True
except Exception:
    _HAS_YF = False


@dataclass
class Prices:
    close: pd.DataFrame
    volume: pd.DataFrame
    ohlcv: dict[str, pd.DataFrame]


TICKER_UNIVERSE = [
    "AAPL",
    "MSFT",
    "AMZN",
    "NVDA",
    "META",
    "GOOGL",
    "GOOG",
    "TSLA",
    "BRK-B",
    "JPM",
    "UNH",
    "V",
    "XOM",
    "JNJ",
    "WMT",
    "PG",
    "MA",
    "AVGO",
    "HD",
    "MRK",
    "CVX",
    "ABBV",
    "COST",
    "KO",
    "PEP",
    "BAC",
    "LLY",
    "MCD",
    "CSCO",
    "PFE",
    "TMO",
    "CRM",
    "ABT",
    "ACN",
    "NFLX",
    "NKE",
    "AMD",
    "DHR",
    "LIN",
    "QCOM",
    "TXN",
    "ADBE",
    "ORCL",
    "AMAT",
    "INTU",
    "C",
    "WFC",
    "PM",
    "BMY",
    "UPS",
    "MS",
    "BA",
    "GS",
    "SBUX",
    "ISRG",
    "CAT",
    "GE",
    "LOW",
    "INTC",
    "RTX",
    "T",
    "SPGI",
    "HON",
    "DE",
    "LMT",
    "IBM",
    "AMGN",
    "COP",
    "MDLZ",
    "ELV",
    "GILD",
    "PLD",
    "BKNG",
    "ADI",
    "BLK",
    "SYK",
    "MMC",
    "CVS",
    "AXP",
    "CME",
    "MO",
    "DUK",
    "SO",
    "PYPL",
    "TMUS",
    "USB",
    "PNC",
    "TGT",
    "FDX",
    "ADP",
    "SCHW",
    "FISV",
    "VRTX",
    "CI",
    "ZTS",
    "AMT",
    "MU",
    "NOW",
    "MDT",
    "REGN",
    "EOG",
    "CSX",
    "NSC",
    "SLB",
    "AON",
    "ITW",
    "EQIX",
    "F",
    "GM",
]


_STOOQ_OVERRIDES = {
    "BRK-B": "BRK-B.US",
    "BRK.B": "BRK-B.US",
}


def _to_stooq_symbol(ticker: str) -> str:
    if ticker in _STOOQ_OVERRIDES:
        return _STOOQ_OVERRIDES[ticker]
    return f"{ticker.replace('.', '-').upper()}.US"


def _normalize_column_name(column: object) -> str:
    def _clean(value: object) -> str:
        return str(value).strip().lower().replace(" ", "_")

    if isinstance(column, tuple):
        parts = [_clean(part) for part in column if str(part).strip()]
        for candidate in parts:
            if candidate in {"open", "high", "low", "close", "adj_close", "volume"}:
                return candidate
        return parts[0] if parts else ""
    return _clean(column)


def _normalize_ohlcv(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [_normalize_column_name(c) for c in df.columns]
    df.index = pd.to_datetime(df.index)
    df = df.sort_index()
    return df


def _validate_date_range(start: str, end: str) -> None:
    start_ts = pd.Timestamp(start)
    end_ts = pd.Timestamp(end)
    if start_ts > end_ts:
        raise ValueError(
            f"Invalid date range: start ({start_ts.date()}) must be on or before end ({end_ts.date()})."
        )


def _read_cache(path: Path, start: str, end: str) -> pd.DataFrame | None:
    if not path.exists():
        return None
    df = pd.read_parquet(path)
    df.index = pd.to_datetime(df.index)
    return df.loc[start:end]


def _write_cache(path: Path, df: pd.DataFrame) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(path)


def _fetch_stooq(ticker: str, start: str, end: str) -> pd.DataFrame:
    symbol = _to_stooq_symbol(ticker)
    df = pdr.DataReader(symbol, "stooq", start=start, end=end)
    return _normalize_ohlcv(df)


def _fetch_yfinance(ticker: str, start: str, end: str) -> pd.DataFrame:
    if not _HAS_YF:
        raise RuntimeError("yfinance is not available.")
    df = yf.download(ticker, start=start, end=end, auto_adjust=False, progress=False)
    df = df.rename(columns={"Adj Close": "Adj_Close"})
    return _normalize_ohlcv(df)


def load_prices(
    tickers: Iterable[str],
    start: str,
    end: str,
    source: str = "stooq",
    cache_dir: str | Path = "data/cache",
    allow_yfinance_fallback: bool = True,
    refresh_cache: bool = False,
) -> Prices:
    _validate_date_range(start, end)

    cache_dir = Path(cache_dir)
    close_frames = []
    volume_frames = []
    ohlcv = {"open": [], "high": [], "low": [], "close": [], "volume": []}

    for ticker in tickers:
        cache_path = cache_dir / f"{source}_{ticker}.parquet"
        if refresh_cache and cache_path.exists():
            cache_path.unlink(missing_ok=True)

        df = None if refresh_cache else _read_cache(cache_path, start, end)
        if df is None or df.empty:
            try:
                if source == "stooq":
                    df = _fetch_stooq(ticker, start, end)
                elif source == "yfinance":
                    df = _fetch_yfinance(ticker, start, end)
                else:
                    raise ValueError(f"Unknown source: {source}")
            except Exception:
                if allow_yfinance_fallback and source != "yfinance":
                    df = _fetch_yfinance(ticker, start, end)
                else:
                    raise
            _write_cache(cache_path, df)

        if "close" not in df.columns or "volume" not in df.columns:
            continue

        close_frames.append(df["close"].rename(ticker))
        volume_frames.append(df["volume"].rename(ticker))
        for col in ohlcv:
            if col in df.columns:
                ohlcv[col].append(df[col].rename(ticker))

    close = pd.concat(close_frames, axis=1).sort_index()
    volume = pd.concat(volume_frames, axis=1).sort_index()
    ohlcv_wide = {k: pd.concat(v, axis=1).sort_index() for k, v in ohlcv.items() if v}
    return Prices(close=close, volume=volume, ohlcv=ohlcv_wide)


def load_universe_prices(
    start: str,
    end: str,
    universe: Iterable[str] | None = None,
    source: str = "stooq",
    cache_dir: str | Path = "data/cache",
    refresh_cache: bool = False,
) -> Prices:
    tickers = list(universe) if universe is not None else TICKER_UNIVERSE
    return load_prices(
        tickers,
        start,
        end,
        source=source,
        cache_dir=cache_dir,
        refresh_cache=refresh_cache,
    )
