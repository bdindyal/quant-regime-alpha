from __future__ import annotations

import pandas as pd


def make_features(close: pd.DataFrame, volume: pd.DataFrame) -> pd.DataFrame:
    returns = close.pct_change(fill_method=None)

    momentum = close.shift(5) / close.shift(60) - 1.0
    reversal_5d = close.pct_change(5, fill_method=None)
    vol_20d = returns.rolling(20).std() * (252**0.5)
    ret_z_20d = (returns - returns.rolling(20).mean()) / returns.rolling(20).std()
    vol_z_20d = (volume - volume.rolling(20).mean()) / volume.rolling(20).std()

    features = {
        "momentum_60_5": momentum,
        "reversal_5d": reversal_5d,
        "vol_20d": vol_20d,
        "ret_z_20d": ret_z_20d,
        "vol_z_20d": vol_z_20d,
    }

    stacked = []
    for name, df in features.items():
        s = df.stack().rename(name)
        stacked.append(s)

    X = pd.concat(stacked, axis=1).sort_index()
    return X
