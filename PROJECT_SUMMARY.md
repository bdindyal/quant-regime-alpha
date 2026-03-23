# Regime-Aware Equity Alpha Platform - Project Summary

## One-liner
A regime-aware equity research platform that labels market states from SPY and backtests cross-sectional signals with realistic costs, constraints, and model baselines.

## What problem it solves
Equity signals behave differently in calm vs stressed markets. This project tests whether conditioning a model on the current regime improves risk-adjusted performance and provides transparency into which signals work best in each regime.

## How it works (high level)
- Ingests daily OHLCV data for SPY and a universe of 100+ liquid US equities (Stooq by default, Yahoo fallback), cached to Parquet
- Labels regimes using 30-day volatility, 200DMA trend, or a combined vol + trend classifier
- Builds cross-sectional features: 60d momentum excluding last 5d, 5d reversal, 20d vol, return/volume z-scores
- Trains Ridge or Gradient Boosting models on a rolling window; regime-aware mode trains only on same-regime history
- Uses a runtime-optimized GBRT path (early stopping + train subsampling) to keep walk-forward backtests deployable
- Walk-forward backtest with weekly rebalancing, long/short top-bottom quantiles, and transaction costs
- Adds beta-neutral option, liquidity filter (min 20d ADV), and turnover/position caps
- Reports performance metrics (CAGR, Sharpe, drawdown, hit rate, turnover), beta-adjusted metrics, OOS slice, and bootstrap confidence intervals
- Surfaces results in a React dashboard and Streamlit research app, including regime attribution (IC by regime) and Excel export

## Resume bullets (pick 2-3)
- Built a regime-aware equity alpha research platform that labels market states from SPY and evaluates cross-sectional signals with a walk-forward backtest.
- Implemented a feature pipeline (momentum, reversal, volatility, volume z-scores) and regime-conditioned models (Ridge and Gradient Boosting) with beta-neutral and turnover constraints.
- Delivered a FastAPI + React analytics UI with regime/return visualizations, beta-adjusted metrics, bootstrap confidence intervals, signal attribution, and Excel export.
- Added multi-source data ingestion (Stooq/Yahoo) with Parquet caching and liquidity filters for reproducible experiments across 100+ equities.

## Interview talking points
- Why regime conditioning: signals are not stationary; the project tests whether regime-specific models improve stability.
- Research hygiene: walk-forward training, explicit transaction costs, and out-of-sample slices reduce backtest overfitting.
- Diagnostics: beta-adjusted performance, confidence intervals, and signal IC by regime help interpret results.
- System design: separation of data/feature/model/backtest modules, a clean API, and a UI for decision support.

## Tech stack
Python, pandas, scikit-learn, FastAPI, Streamlit, Plotly, React, TypeScript, Vite, Tailwind, Recharts.

## Limitations to acknowledge (and how to improve)
- No sector neutrality or factor risk model; add sector constraints or a multi-factor risk model.
- Slippage model is heuristic; calibrate with spreads, borrow rates, and liquidity curves.
- Regime labeling uses market-only features; add macro/credit/volatility term-structure inputs.
- Sensitivity analysis in research mode runs many additional backtests and can be slow by design.
