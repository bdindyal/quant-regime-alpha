from __future__ import annotations

from dataclasses import dataclass
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_squared_error
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from features import make_features
from metrics import cagr, hit_rate, max_drawdown, sharpe


@dataclass
class BacktestConfig:
    rebalance_freq: str = "W-FRI"
    horizon_days: int = 5
    long_short: bool = True
    top_pct: float = 0.1
    cost_bps: float = 10.0
    slippage_bps: float = 0.0
    borrow_bps: float = 0.0
    min_adv: float = 0.0
    regime_aware: bool = True
    model_type: str = "ridge"
    train_lookback_days: int = 252
    min_train_samples: int = 500
    periods_per_year: int = 52
    max_weight: float | None = None
    max_turnover: float | None = None
    beta_neutral: bool = False
    beta_lookback_days: int = 252
    gbrt_max_iter: int = 120
    gbrt_learning_rate: float = 0.05
    gbrt_max_depth: int = 3
    gbrt_min_samples_leaf: int = 40
    gbrt_n_iter_no_change: int = 10
    gbrt_validation_fraction: float = 0.1
    gbrt_max_train_samples: int = 12000


def _prepare_dataset(
    close: pd.DataFrame,
    volume: pd.DataFrame,
    horizon_days: int,
) -> tuple[pd.DataFrame, pd.Series]:
    X = make_features(close, volume)
    future_ret = close.pct_change(horizon_days, fill_method=None).shift(-horizon_days)
    y = future_ret.stack().rename("future_ret")
    X, y = X.align(y, join="inner", axis=0)
    return X, y


def _subsample_training_set(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    max_samples: int | None,
) -> tuple[pd.DataFrame, pd.Series]:
    if max_samples is None or max_samples <= 0:
        return X_train, y_train
    if X_train.shape[0] <= max_samples:
        return X_train, y_train

    rng = np.random.default_rng(42)
    idx = np.sort(rng.choice(X_train.shape[0], size=max_samples, replace=False))
    return X_train.iloc[idx], y_train.iloc[idx]


def _train_model(X_train: pd.DataFrame, y_train: pd.Series, config: BacktestConfig):
    model_key = config.model_type.lower().strip()
    if model_key in {"ridge", "linear"}:
        model = make_pipeline(
            SimpleImputer(strategy="median"),
            StandardScaler(),
            Ridge(alpha=1.0),
        )
        model.fit(X_train, y_train)
        return model

    if model_key in {"gbrt", "hgb", "hist_gb", "hist_gbm"}:
        X_fit, y_fit = _subsample_training_set(X_train, y_train, config.gbrt_max_train_samples)
        model = make_pipeline(
            SimpleImputer(strategy="median"),
            HistGradientBoostingRegressor(
                max_depth=config.gbrt_max_depth,
                min_samples_leaf=config.gbrt_min_samples_leaf,
                learning_rate=config.gbrt_learning_rate,
                max_iter=config.gbrt_max_iter,
                n_iter_no_change=config.gbrt_n_iter_no_change,
                validation_fraction=config.gbrt_validation_fraction,
                random_state=42,
            ),
        )
        model.fit(X_fit, y_fit)
        return model

    raise ValueError(f"Unknown model type: {config.model_type}")


def _extract_feature_importance(model, feature_names: list[str]) -> pd.Series | None:
    estimator = model.steps[-1][1] if hasattr(model, "steps") else model

    if hasattr(estimator, "coef_"):
        values = np.asarray(estimator.coef_).ravel()
        if values.size == len(feature_names):
            return pd.Series(np.abs(values), index=feature_names, dtype=float)

    if hasattr(estimator, "feature_importances_"):
        values = np.asarray(estimator.feature_importances_).ravel()
        if values.size == len(feature_names):
            return pd.Series(values, index=feature_names, dtype=float)

    return None


def _permutation_feature_importance(
    model,
    X_train: pd.DataFrame,
    y_train: pd.Series,
    max_samples: int = 4000,
    n_repeats: int = 5,
) -> pd.Series:
    if X_train.empty:
        return pd.Series(dtype=float)

    if X_train.shape[0] > max_samples:
        rng = np.random.default_rng(42)
        sample_idx = np.sort(rng.choice(X_train.shape[0], size=max_samples, replace=False))
        X_eval = X_train.iloc[sample_idx]
        y_eval = y_train.iloc[sample_idx]
    else:
        X_eval = X_train
        y_eval = y_train

    try:
        baseline_pred = model.predict(X_eval)
        baseline_loss = mean_squared_error(y_eval, baseline_pred)
    except Exception:
        return pd.Series(0.0, index=X_train.columns, dtype=float)

    rng = np.random.default_rng(42)
    importances: dict[str, float] = {}
    for feature in X_eval.columns:
        losses = []
        for _ in range(max(1, n_repeats)):
            X_perm = X_eval.copy()
            X_perm[feature] = rng.permutation(X_perm[feature].values)
            perm_pred = model.predict(X_perm)
            perm_loss = mean_squared_error(y_eval, perm_pred)
            losses.append(max(0.0, float(perm_loss - baseline_loss)))
        importances[feature] = float(np.mean(losses)) if losses else 0.0

    return pd.Series(importances, index=X_train.columns, dtype=float)


def _normalize_weights(weights: pd.Series, long_short: bool) -> pd.Series:
    if weights.empty:
        return weights

    if long_short:
        longs = weights[weights > 0]
        shorts = weights[weights < 0]
        if not longs.empty:
            weights.loc[longs.index] = longs / longs.sum()
        if not shorts.empty:
            weights.loc[shorts.index] = shorts / shorts.abs().sum()
        return weights

    weights = weights.copy()
    weights[weights < 0] = 0
    total = weights.sum()
    if total != 0:
        weights = weights / total
    return weights


def _enforce_signs(weights: pd.Series, base_weights: pd.Series | None) -> pd.Series:
    if base_weights is None or weights.empty:
        return weights
    adjusted = weights.copy()
    signs = np.sign(base_weights)
    adjusted.loc[signs >= 0] = adjusted.loc[signs >= 0].clip(lower=0)
    adjusted.loc[signs <= 0] = adjusted.loc[signs <= 0].clip(upper=0)
    return adjusted


def _apply_max_weight(
    weights: pd.Series,
    max_weight: float | None,
    long_short: bool,
    base_weights: pd.Series | None = None,
) -> pd.Series:
    if max_weight is None or max_weight <= 0 or weights.empty:
        return weights
    clipped = weights.clip(lower=-max_weight, upper=max_weight)
    clipped = _enforce_signs(clipped, base_weights)
    return _normalize_weights(clipped, long_short)


def _beta_neutralize(
    weights: pd.Series,
    betas: pd.Series,
    long_short: bool,
    base_weights: pd.Series | None,
) -> pd.Series:
    if weights.empty:
        return weights
    betas = betas.reindex(weights.index).fillna(0.0)
    denom = float((betas**2).sum())
    if denom == 0:
        return weights
    lam = float((weights * betas).sum() / denom)
    adjusted = weights - lam * betas
    adjusted = _enforce_signs(adjusted, base_weights)
    return _normalize_weights(adjusted, long_short)


def _cap_turnover(
    weights: pd.Series,
    prev_weights: pd.Series,
    max_turnover: float | None,
) -> pd.Series:
    if max_turnover is None or max_turnover <= 0 or weights.empty:
        return weights
    aligned_weights, aligned_prev = _align_weights(weights, prev_weights)
    delta = aligned_weights - aligned_prev
    turnover = delta.abs().sum() / 2.0
    if turnover == 0 or turnover <= max_turnover:
        return weights
    scale = max_turnover / turnover
    return aligned_prev + delta * scale


def _estimate_trade_cost(
    delta: pd.Series,
    adv_today: pd.Series | None,
    base_bps: float,
    slippage_bps: float,
) -> float:
    trade_size = delta.abs()
    if trade_size.sum() == 0:
        return 0.0

    if adv_today is None:
        per_asset_bps = pd.Series(base_bps, index=trade_size.index)
    else:
        adv_today = adv_today.reindex(trade_size.index).replace(0, np.nan)
        if slippage_bps > 0:
            inv_liq = 1.0 / adv_today
            penalty = inv_liq.rank(pct=True).fillna(1.0)
            per_asset_bps = base_bps + slippage_bps * penalty
        else:
            per_asset_bps = pd.Series(base_bps, index=trade_size.index)

    cost = (trade_size * per_asset_bps).sum() / 2.0 / 10000.0
    return float(cost)


def _estimate_borrow_cost(weights: pd.Series, borrow_bps: float, horizon_days: int) -> float:
    if borrow_bps <= 0 or weights.empty:
        return 0.0
    short_exposure = weights[weights < 0].abs().sum()
    annualized = borrow_bps / 10000.0
    return float(short_exposure * annualized * (horizon_days / 252))


def _rolling_beta(
    asset_returns: pd.DataFrame,
    benchmark_returns: pd.Series,
    window: int,
) -> pd.DataFrame:
    bench_var = benchmark_returns.rolling(window).var()
    betas = pd.DataFrame(index=asset_returns.index, columns=asset_returns.columns, dtype=float)
    for col in asset_returns.columns:
        cov = asset_returns[col].rolling(window).cov(benchmark_returns)
        betas[col] = cov / bench_var
    return betas


def _align_weights(current: pd.Series, previous: pd.Series) -> tuple[pd.Series, pd.Series]:
    idx = current.index.union(previous.index)
    return current.reindex(idx).fillna(0.0), previous.reindex(idx).fillna(0.0)


def run_backtest(
    close: pd.DataFrame,
    volume: pd.DataFrame,
    regime: pd.Series,
    config: BacktestConfig,
    benchmark_returns: pd.Series | None = None,
) -> dict:
    X, y = _prepare_dataset(close, volume, config.horizon_days)
    if X.empty or y.empty:
        empty_series = pd.Series(dtype=float)
        return {
            "returns": empty_series,
            "turnover": empty_series,
            "equity": empty_series,
            "positions": {},
            "feature_importance": empty_series,
            "metrics": {
                "CAGR": 0.0,
                "Sharpe": 0.0,
                "Max Drawdown": 0.0,
                "Hit Rate": 0.0,
                "Turnover": 0.0,
            },
        }

    date_index = X.index.get_level_values(0)
    all_dates = X.index.get_level_values(0).unique().sort_values()
    regime_lookup = regime.reindex(all_dates, method="ffill")
    row_regime = regime_lookup.reindex(date_index, method="ffill").values

    rebal_dates = pd.date_range(all_dates.min(), all_dates.max(), freq=config.rebalance_freq)
    rebal_dates = rebal_dates.intersection(all_dates)

    adv_20d = (close * volume).rolling(20).mean()

    betas = None
    if benchmark_returns is not None:
        bench = benchmark_returns.reindex(close.index).dropna()
        if not bench.empty:
            asset_returns = close.pct_change(fill_method=None).reindex(bench.index)
            betas = _rolling_beta(asset_returns, bench, config.beta_lookback_days)

    returns = []
    turnover = []
    positions: dict[pd.Timestamp, pd.Series] = {}
    prev_weights = None
    feature_importance_rows: list[pd.Series] = []
    last_model = None
    last_X_train: pd.DataFrame | None = None
    last_y_train: pd.Series | None = None

    for date in rebal_dates:
        current_regime = regime_lookup.loc[date]
        train_mask = date_index < date
        if config.train_lookback_days:
            lookback_start = pd.Timestamp(date) - pd.Timedelta(days=config.train_lookback_days)
            train_mask &= date_index >= lookback_start
        if config.regime_aware:
            train_mask &= row_regime == current_regime

        X_train = X[train_mask]
        y_train = y[train_mask]

        if X_train.shape[0] < config.min_train_samples:
            continue

        # Drop features that are entirely missing in this train window.
        valid_cols = X_train.columns[X_train.notna().any(axis=0)]
        if len(valid_cols) == 0:
            continue
        X_train = X_train.loc[:, valid_cols]
        y_train = y_train.reindex(X_train.index)

        model = _train_model(X_train, y_train, config)
        last_model = model
        last_X_train = X_train
        last_y_train = y_train

        direct_importance = _extract_feature_importance(model, X_train.columns.tolist())
        if direct_importance is not None and not direct_importance.empty:
            feature_importance_rows.append(direct_importance)

        X_today = X.loc[date, valid_cols]
        preds = pd.Series(model.predict(X_today), index=X_today.index, name="pred")
        preds = preds.dropna()

        if preds.empty:
            continue

        if config.min_adv > 0:
            adv_today = adv_20d.loc[date].reindex(preds.index)
            liquid = adv_today[adv_today >= config.min_adv].index
            preds = preds.loc[preds.index.intersection(liquid)]
            if preds.empty:
                continue

        n = max(1, int(len(preds) * config.top_pct))
        longs = preds.nlargest(n).index
        shorts = preds.nsmallest(n).index if config.long_short else []

        weights = pd.Series(0.0, index=preds.index)
        weights.loc[longs] = 1.0 / max(1, len(longs))
        if config.long_short and len(shorts) > 0:
            weights.loc[shorts] = -1.0 / max(1, len(shorts))

        base_weights = weights.copy()
        weights = _apply_max_weight(weights, config.max_weight, config.long_short, base_weights)
        if config.beta_neutral and betas is not None:
            beta_today = betas.loc[date] if date in betas.index else None
            if beta_today is not None:
                weights = _beta_neutralize(weights, beta_today, config.long_short, base_weights)
                weights = _apply_max_weight(weights, config.max_weight, config.long_short, base_weights)

        if config.max_turnover is not None and config.max_turnover > 0:
            prev_for_turnover = prev_weights
            if prev_for_turnover is None:
                prev_for_turnover = pd.Series(0.0, index=weights.index)
            weights = _cap_turnover(weights, prev_for_turnover, config.max_turnover)

        if prev_weights is not None:
            aligned_weights, aligned_prev = _align_weights(weights, prev_weights)
        else:
            aligned_weights = weights
            aligned_prev = pd.Series(0.0, index=weights.index)

        delta = aligned_weights - aligned_prev
        step_turnover = delta.abs().sum() / 2.0

        adv_today = adv_20d.loc[date] if date in adv_20d.index else None
        trade_cost = _estimate_trade_cost(delta, adv_today, config.cost_bps, config.slippage_bps)
        borrow_cost = _estimate_borrow_cost(aligned_weights, config.borrow_bps, config.horizon_days)
        cost = trade_cost + borrow_cost

        y_next = y.loc[date].reindex(aligned_weights.index).fillna(0.0)
        pnl = (aligned_weights * y_next).sum() - cost

        returns.append((date, pnl))
        turnover.append((date, step_turnover))
        positions[date] = aligned_weights
        prev_weights = aligned_weights

    returns_series = pd.Series(dict(returns)).sort_index()
    turnover_series = pd.Series(dict(turnover)).sort_index()
    equity = (1 + returns_series).cumprod()

    if feature_importance_rows:
        feature_importance = pd.concat(feature_importance_rows, axis=1).mean(axis=1)
    elif last_model is not None and last_X_train is not None and last_y_train is not None:
        feature_importance = _permutation_feature_importance(last_model, last_X_train, last_y_train)
    else:
        feature_importance = pd.Series(dtype=float)
    feature_importance = feature_importance.sort_values(ascending=False)

    result = {
        "returns": returns_series,
        "turnover": turnover_series,
        "equity": equity,
        "positions": positions,
        "feature_importance": feature_importance,
        "metrics": {
            "CAGR": cagr(returns_series, config.periods_per_year),
            "Sharpe": sharpe(returns_series, config.periods_per_year),
            "Max Drawdown": max_drawdown(equity),
            "Hit Rate": hit_rate(returns_series),
            "Turnover": turnover_series.mean() if not turnover_series.empty else 0.0,
        },
    }
    return result
