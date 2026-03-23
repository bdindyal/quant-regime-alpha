import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from regime import label_regime


def _spy_series(n: int = 320) -> pd.Series:
    idx = pd.date_range("2020-01-01", periods=n, freq="D")
    rng = np.random.default_rng(42)
    ret = rng.normal(0.0005, 0.01, size=n)
    close = 100 * np.exp(np.cumsum(ret))
    return pd.Series(close, index=idx, name="SPY")


def test_label_regime_vol_outputs_expected_labels():
    spy = _spy_series()
    regime = label_regime(spy, method="vol")

    labels = set(regime.dropna().unique())
    assert labels.issubset({"low_vol", "high_vol"})
    assert "low_vol" in labels


def test_label_regime_trend_outputs_expected_labels():
    spy = _spy_series()
    regime = label_regime(spy, method="trend")

    labels = set(regime.dropna().unique())
    assert labels.issubset({"risk_on", "risk_off"})
    assert labels


def test_label_regime_vol_trend_outputs_expected_labels():
    spy = _spy_series()
    regime = label_regime(spy, method="vol_trend")

    labels = set(regime.dropna().unique())
    expected = {
        "unknown",
        "low_vol_risk_on",
        "low_vol_risk_off",
        "high_vol_risk_on",
        "high_vol_risk_off",
    }
    assert labels.issubset(expected)
    assert labels - {"unknown"}


def test_label_regime_unknown_method_raises():
    spy = _spy_series()
    with pytest.raises(ValueError, match="Unknown regime method"):
        label_regime(spy, method="does_not_exist")
