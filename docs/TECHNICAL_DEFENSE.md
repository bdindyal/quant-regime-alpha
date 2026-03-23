# Technical Defense Guide

Use this to prepare for technical interviews and project deep-dives.

## 1) One-Minute Thesis
This project tests whether cross-sectional equity signals have regime-dependent efficacy.  
I compare a regime-aware model (trained on same-regime history) against a naive pooled model under identical walk-forward, cost, and risk constraints.  
I evaluate both in-sample and out-of-sample, with confidence intervals and regime-level decomposition, then stress test robustness with sensitivity sweeps and capacity estimates.

## 2) OOS Design Defense
### What I did
- Weekly walk-forward rebalance (`W-FRI`)
- Rolling lookback window (default 252 days)
- Last 52 rebalances reported as out-of-sample

### Why this is defensible
- Avoids single split luck
- Enforces time ordering
- Mimics production-like retraining cadence

### Tradeoffs to acknowledge
- Weekly cadence may miss faster alpha decay
- Fixed lookback may not be optimal across regimes

## 3) Leakage Controls Defense
### What I did
- Targets use forward returns (`shift(-horizon)`)
- Training mask uses only dates strictly before rebalance date
- Regime-aware training uses only current-regime history
- No future prices/regimes in feature construction at prediction time

### What can still leak if not careful
- Universe changes can introduce survivorship bias
- Cached data pipelines can accidentally mix future adjustments if vendor behavior changes

### How to strengthen further
- Add point-in-time universe snapshots
- Add explicit leakage unit tests for all feature columns

## 4) Cost Modeling Defense
### What I did
- Transaction cost in bps on turnover
- Optional slippage penalty linked to inverse liquidity rank
- Optional borrow cost on short exposure

### Why it is useful
- Prevents overstating paper alpha
- Makes strategy comparison more realistic

### Limitations to state clearly
- Not a full market impact model
- No explicit spread/queue/latency microstructure model

## 5) Capacity Assumption Defense
### What I did
- ADV-based approximation
- Participation-rate assumption (default 5%)
- Capacity constrained by position sizing and turnover

### What interviewers may ask
- "Is this true deployable capital?"
  - No; it is an order-of-magnitude screening estimate.
- "What is missing?"
  - Impact convexity, cross-impact, borrow availability dynamics, and crowding.

## 6) Regime Methodology Defense
### Why these regime definitions
- `vol`: captures stress/calm market states
- `trend`: captures directional risk-on/off behavior
- `vol_trend`: captures interaction effects

### Why compare to naive model
- Isolates incremental value from regime conditioning
- Controls for model class, features, and costs

## 7) Feature Choice Defense
- `momentum_60_5`: medium-term trend persistence
- `reversal_5d`: short-term mean reversion
- `vol_20d`, `ret_z_20d`, `vol_z_20d`: risk and cross-sectional normalization

If challenged:
- These are simple, interpretable baselines.
- Goal is research framework quality, not feature mining.

## 8) Interpreting Research-Lab Outputs
### Regime transition matrix
- Shows state persistence and regime stability assumptions.

### Alpha decay
- Shows horizon sensitivity and signal half-life behavior.

### Sensitivity sweeps
- Demonstrates robustness to cost and parameter changes.

### Regime decomposition
- Shows where regime-aware adds or fails to add value.

### Capacity estimate
- Frames scalability and practical deployability.

## 9) Strong Answers to Common Pushback
### "Could this just be overfitting by regime?"
Yes, that risk exists. I mitigate with walk-forward evaluation, OOS slice, and robustness sweeps. I also compare against a naive baseline under identical constraints.

### "Why not just use a bigger ML model?"
I prioritized interpretability and research control. The question is regime conditioning value, not model complexity.

### "How production-ready is this?"
Research-grade. For production: point-in-time data controls, execution simulation, monitoring, and model governance are next.

## 10) Closing Line
This is a structured research platform that answers a specific hypothesis with realistic constraints, robustness checks, and interpretable diagnostics, rather than a single backtest snapshot.
