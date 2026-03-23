# Regime-Aware Equity Alpha Platform (Backend)

Python backend + Streamlit dashboard for a regime-aware equity research project.

## Quickstart (uv)

```bash
cd backend
uv venv
source .venv/bin/activate
uv pip install -e .
streamlit run app.py
```

## FastAPI (for the React UI)

```bash
cd backend
source .venv/bin/activate
uvicorn api:app --reload --port 8000
```

Example endpoints:
- `GET /health`
- `GET /regime?start=2016-01-01&end=2024-12-31&method=vol|trend|vol_trend`
- `GET /backtest?start=2016-01-01&end=2024-12-31&model=ridge|gbrt&beta_neutral=false`
- `GET /signals?start=2016-01-01&end=2024-12-31`
- `GET /signal_attribution?start=2016-01-01&end=2024-12-31&method=vol|trend|vol_trend`

## Config highlights
- `model`: `ridge` or `gbrt` (gradient boosting baseline)
- `beta_neutral`: target near-zero portfolio beta
- `max_weight`, `max_turnover`: simple risk constraints
- `slippage_bps`, `borrow_bps`: execution cost modeling
- `min_adv`: liquidity filter in USD (20d average dollar volume)

## Data sources

- Default: Stooq via `pandas_datareader` (free, no key).
- Optional: yfinance fallback (enabled by default in `data.py`).

Cached price data is stored in `backend/data/cache/*.parquet`.

## Tests
```bash
cd backend
pytest
```
