import sys
from pathlib import Path

import numpy as np
import pandas as pd

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from features import make_features


def _make_inputs():
    dates = pd.date_range("2020-01-01", periods=100, freq="D")
    close = pd.DataFrame(
        {
            "AAA": np.linspace(100, 200, len(dates)),
            "BBB": np.linspace(120, 240, len(dates)),
        },
        index=dates,
    )
    volume = pd.DataFrame(
        {
            "AAA": np.linspace(1_000_000, 2_000_000, len(dates)),
            "BBB": np.linspace(1_500_000, 2_500_000, len(dates)),
        },
        index=dates,
    )
    return close, volume


def test_make_features_schema_and_index():
    close, volume = _make_inputs()
    X = make_features(close, volume)

    expected_cols = {"momentum_60_5", "reversal_5d", "vol_20d", "ret_z_20d", "vol_z_20d"}
    assert set(X.columns) == expected_cols
    assert isinstance(X.index, pd.MultiIndex)
    assert X.index.nlevels == 2

    tickers = set(X.index.get_level_values(1))
    assert tickers == {"AAA", "BBB"}


def test_make_features_expected_momentum_value():
    close, volume = _make_inputs()
    X = make_features(close, volume)

    date = close.index[70]
    actual = X.loc[(date, "AAA"), "momentum_60_5"]
    expected = close.loc[close.index[65], "AAA"] / close.loc[close.index[10], "AAA"] - 1.0

    assert np.isfinite(actual)
    assert abs(actual - expected) < 1e-12
