from __future__ import annotations

import numpy as np
import pandas as pd


def sharpe(returns: pd.Series, periods_per_year: int = 52) -> float:
    if returns.std() == 0 or returns.dropna().empty:
        return 0.0
    return (returns.mean() / returns.std()) * np.sqrt(periods_per_year)


def cagr(returns: pd.Series, periods_per_year: int = 52) -> float:
    if returns.dropna().empty:
        return 0.0
    total_periods = returns.dropna().shape[0]
    total_return = (1 + returns).prod()
    return total_return ** (periods_per_year / total_periods) - 1


def max_drawdown(equity_curve: pd.Series) -> float:
    if equity_curve.dropna().empty:
        return 0.0
    running_max = equity_curve.cummax()
    drawdown = equity_curve / running_max - 1.0
    return drawdown.min()


def hit_rate(returns: pd.Series) -> float:
    if returns.dropna().empty:
        return 0.0
    return (returns > 0).mean()
