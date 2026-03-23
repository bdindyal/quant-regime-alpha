# Regime-Aware Equity Alpha Platform

An end-to-end research platform that tests cross-sectional equity signals across market regimes. It pairs a Python backend (FastAPI + Streamlit) with a React analytics UI for interactive backtests, regime diagnostics, and signal reporting.

## Highlights
- Regime labeling from SPY: volatility, trend, or combined vol + trend
- Feature pipeline: 60d momentum excluding last 5d, 5d reversal, 20d vol, return and volume z-scores
- Walk-forward weekly backtest with transaction costs, liquidity filter, and turnover/position caps
- Regime-aware vs naive single-model comparison (Ridge or Gradient Boosting)
- Faster GBRT path with early stopping and train-set subsampling for practical runtimes
- Optional beta-neutral portfolio construction
- Beta-adjusted metrics, out-of-sample slice, bootstrap confidence intervals
- Signal attribution (IC by regime) and current signal table
- Research-lab diagnostics: regime transition matrix, alpha decay, capacity estimate, sensitivity heatmaps, regime performance decomposition
- Excel report export from the UI
- Cached OHLCV data (Stooq default; Yahoo Finance fallback)

## Research Narrative

### Hypothesis
Conditioning cross-sectional equity models on market regime should improve risk-adjusted performance versus a single pooled model after realistic implementation frictions.

### Method
- Label market regimes from SPY (`vol`, `trend`, `vol_trend`)
- Train weekly walk-forward models (Ridge/GBRT), comparing:
  - Regime-aware training (same-regime history only)
  - Naive training (all history)
- Apply realistic constraints/costs:
  - transaction costs, slippage, borrow
  - ADV filter, max weight, max turnover, optional beta neutrality
- Evaluate with in-sample + out-of-sample split, bootstrap CIs, and regime decomposition.

### Key Results (replace with your latest run values)
Use the exported report and Research Lab outputs from your latest run to fill this table before interviews:

| Metric | Naive | Regime-aware | Delta |
|---|---:|---:|---:|
| Sharpe | `TBD` | `TBD` | `TBD` |
| CAGR | `TBD` | `TBD` | `TBD` |
| Max Drawdown | `TBD` | `TBD` | `TBD` |
| OOS Sharpe (last 52 rebalances) | `TBD` | `TBD` | `TBD` |
| Beta-adjusted Sharpe | `TBD` | `TBD` | `TBD` |
| Estimated Capacity | `TBD` | `TBD` | `TBD` |

### Failure Modes / Risks
- Regime misspecification: poor labels can hurt model selection.
- Non-stationarity: historical relationships can break in new market regimes.
- Cost-model mismatch: heuristic slippage/borrow may differ from real execution.
- Capacity simplification: estimate is rough, not a full market-impact model.
- Data quality and survivorship risk if universe/data assumptions are not continuously audited.

## Architecture
- `backend/`: Python backend and research modules (`data.py`, `features.py`, `regime.py`, `backtest.py`, `metrics.py`)
- `src/`: React + Vite frontend (TypeScript, Tailwind, Recharts)

## Quickstart

### Option A: Run everything (API + UI)
```bash
npm install
npm run dev:all
```
This starts the FastAPI server on `http://localhost:8000` and the Vite UI on `http://localhost:5173`.

### Option B: Backend API only
Python requirement: `>=3.11,<3.13`.

Using `uv`:
```bash
cd backend
uv venv
source .venv/bin/activate
uv pip install -e .
uvicorn api:app --reload --port 8000
```

Using `venv` + pip:
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e .
uvicorn api:app --reload --port 8000
```

### Option C: Streamlit research dashboard
```bash
cd backend
source .venv/bin/activate
streamlit run app.py
```

### Option D: Frontend only
```bash
npm install
npm run dev
```
If the API is not on localhost, set:
```bash
VITE_API_BASE_URL=http://localhost:8000
```

## API Endpoints
- `GET /health`
- `GET /regime?start=YYYY-MM-DD&end=YYYY-MM-DD&source=stooq|yfinance&method=vol|trend|vol_trend`
- `GET /backtest?start=...&end=...&source=...&method=...&model=ridge|gbrt&beta_neutral=false&max_weight=0.05&max_turnover=0.5`
- `GET /signals?start=...&end=...&source=...&method=...`
- `GET /signal_attribution?start=...&end=...&source=...&method=...`

## Performance Notes
- Gradient Boosting is much slower than Ridge because the model retrains at each rebalance.
- The GBRT implementation now uses:
  - early stopping (`n_iter_no_change`)
  - a lower default `max_iter`
  - train-window subsampling (`gbrt_max_train_samples`)
- Research-mode sensitivity analysis is intentionally expensive because it runs many additional backtests. In the React UI it only runs when launching from the Research tab.

## Data
- Default source: Stooq via `pandas_datareader` (no API key required)
- Fallback: Yahoo Finance via `yfinance`
- Cached to `backend/data/cache/*.parquet` for fast reloads
- Universe defined in `backend/data.py` (100+ liquid US equities)

## Tests
```bash
cd backend
pytest
```

Backend coverage includes:
- data normalization / cache / fallback behavior
- feature engineering calculations
- regime labeling modes
- backtest mechanics (turnover cap, long-only path, no-trade path, feature-importance path)
- API contract tests with mocked dependencies (`backend/tests/test_api_contract.py`)
  - note: these are skipped if `fastapi` is not installed in the active Python environment

Frontend E2E (Playwright, mocked API responses):
```bash
npm install
npx playwright install
npm run test:e2e
```

Additional E2E modes:
```bash
npm run test:e2e:headed
npm run test:e2e:ui
```

## Interview Prep Pack
- Technical defense guide: `docs/TECHNICAL_DEFENSE.md`
- Interview prep plan: `docs/INTERVIEW_PREP.md`

## Notes
- Models include Ridge regression and a Gradient Boosting baseline.
- Intended for research/education; not investment advice.
