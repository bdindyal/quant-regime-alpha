from __future__ import annotations

import pandas as pd


def label_regime(spy_close: pd.Series, method: str = "vol") -> pd.Series:
    spy_close = spy_close.dropna()

    if method == "vol":
        returns = spy_close.pct_change(fill_method=None)
        vol_30d = returns.rolling(30).std() * (252**0.5)
        threshold = vol_30d.quantile(0.70)
        regime = pd.Series("low_vol", index=spy_close.index)
        regime[vol_30d >= threshold] = "high_vol"
        return regime

    if method == "trend":
        sma_200 = spy_close.rolling(200).mean()
        regime = pd.Series("risk_off", index=spy_close.index)
        regime[spy_close >= sma_200] = "risk_on"
        return regime

    if method == "vol_trend":
        returns = spy_close.pct_change(fill_method=None)
        vol_30d = returns.rolling(30).std() * (252**0.5)
        threshold = vol_30d.quantile(0.70)
        sma_200 = spy_close.rolling(200).mean()

        regime = pd.Series("unknown", index=spy_close.index)
        valid = vol_30d.notna() & sma_200.notna()
        high_vol = vol_30d >= threshold
        risk_on = spy_close >= sma_200

        regime[valid & ~high_vol & risk_on] = "low_vol_risk_on"
        regime[valid & ~high_vol & ~risk_on] = "low_vol_risk_off"
        regime[valid & high_vol & risk_on] = "high_vol_risk_on"
        regime[valid & high_vol & ~risk_on] = "high_vol_risk_off"
        return regime

    raise ValueError(f"Unknown regime method: {method}")
