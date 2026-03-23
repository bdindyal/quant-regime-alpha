from __future__ import annotations

import datetime as dt

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st

from backtest import BacktestConfig, run_backtest
from data import TICKER_UNIVERSE, load_prices, load_universe_prices
from regime import label_regime


st.set_page_config(page_title="Regime-Aware Equity Alpha Platform", layout="wide")

st.title("Regime-Aware Equity Alpha Platform")
st.caption(
    "This project studies whether equity signals behave differently across market regimes "
    "and evaluates whether conditioning models on regime improves risk-adjusted performance."
)

with st.sidebar:
    st.header("Configuration")
    start_date = st.date_input("Start", value=dt.date(2016, 1, 1))
    end_date = st.date_input("End", value=dt.date(2024, 12, 31))
    data_source = st.selectbox("Data Source", ["stooq", "yfinance"], index=0)
    universe_size = st.slider("Universe Size", 50, 200, 120, 10)
    regime_method = st.selectbox("Regime Method", ["vol", "trend", "vol_trend"], index=0)
    model_type = st.selectbox("Model", ["ridge", "gbrt"], index=0)
    long_short = st.toggle("Long/Short", value=True)
    beta_neutral = st.toggle("Beta Neutral", value=False)
    top_pct = st.slider("Top/Bottom %", 0.05, 0.30, 0.10, 0.05)
    cost_bps = st.slider("Transaction Cost (bps)", 0.0, 25.0, 10.0, 1.0)
    slippage_bps = st.slider("Slippage (bps)", 0.0, 50.0, 0.0, 1.0)
    borrow_bps = st.slider("Borrow (bps, annualized)", 0.0, 50.0, 0.0, 1.0)
    max_weight = st.slider("Max Weight per Name", 0.0, 0.20, 0.0, 0.01)
    max_turnover = st.slider("Max Turnover per Rebalance", 0.0, 2.0, 0.0, 0.1)
    min_adv_mm = st.slider("Min 20d ADV ($MM)", 0, 200, 0, 5)
    force_refresh = st.toggle("Force Refresh (ignore cache)", value=False)
    run_btn = st.button("Run Backtest")

if "results" not in st.session_state:
    st.session_state["results"] = None
if "config_snapshot" not in st.session_state:
    st.session_state["config_snapshot"] = None


@st.cache_data(show_spinner=False)
def _load_spy(start: str, end: str, source: str, cache_key: str) -> pd.Series:
    spy_prices = load_prices(["SPY"], start, end, source=source)
    return spy_prices.close["SPY"].dropna()


@st.cache_data(show_spinner=False)
def _load_universe(start: str, end: str, source: str, size: int, cache_key: str):
    universe = TICKER_UNIVERSE[:size]
    return load_universe_prices(start, end, universe=universe, source=source)


if run_btn:
    run_id = dt.datetime.utcnow().strftime("%Y%m%d-%H%M%S")
    cache_key = run_id if force_refresh else "stable"
    try:
        with st.spinner("Loading data..."):
            spy_close = _load_spy(str(start_date), str(end_date), data_source, cache_key)
            prices = _load_universe(str(start_date), str(end_date), data_source, universe_size, cache_key)

        regime = label_regime(spy_close, method=regime_method)
        spy_returns = spy_close.pct_change(fill_method=None).dropna()

        max_weight_val = max_weight if max_weight > 0 else None
        max_turnover_val = max_turnover if max_turnover > 0 else None
        min_adv = float(min_adv_mm) * 1_000_000

        config = BacktestConfig(
            long_short=long_short,
            top_pct=top_pct,
            cost_bps=cost_bps,
            slippage_bps=slippage_bps,
            borrow_bps=borrow_bps,
            min_adv=min_adv,
            regime_aware=True,
            model_type=model_type,
            max_weight=max_weight_val,
            max_turnover=max_turnover_val,
            beta_neutral=beta_neutral,
        )

        with st.spinner("Running regime-aware backtest..."):
            aware = run_backtest(prices.close, prices.volume, regime, config, benchmark_returns=spy_returns)

        config.regime_aware = False
        with st.spinner("Running naive backtest..."):
            naive = run_backtest(prices.close, prices.volume, regime, config, benchmark_returns=spy_returns)

        st.session_state["results"] = {
            "run_id": run_id,
            "aware": aware,
            "naive": naive,
            "regime": regime,
            "spy_close": spy_close,
            "prices": prices,
        }
        st.session_state["config_snapshot"] = {
            "data_source": data_source,
            "start_date": str(start_date),
            "end_date": str(end_date),
            "universe_size": universe_size,
            "regime_method": regime_method,
            "model_type": model_type,
            "beta_neutral": beta_neutral,
            "long_short": long_short,
            "top_pct": top_pct,
            "cost_bps": cost_bps,
            "slippage_bps": slippage_bps,
            "borrow_bps": borrow_bps,
            "max_weight": max_weight_val,
            "max_turnover": max_turnover_val,
            "min_adv": min_adv,
        }
    except Exception as exc:
        st.session_state["results"] = None
        st.error("Backtest failed. See error details below.")
        st.exception(exc)

if st.session_state["results"] is not None:
    results = st.session_state["results"]
    config_snapshot = st.session_state["config_snapshot"] or {}
    aware = results["aware"]
    naive = results["naive"]
    regime = results["regime"]
    spy_close = results["spy_close"]
    run_id = results["run_id"]

    tabs = st.tabs(
        [
            "Overview",
            "Regime",
            "Backtest",
            "Compare",
            "Signals Today",
            "Methodology",
        ]
    )

    with tabs[0]:
        st.caption(
            "Run ID: "
            f"{run_id} | Source: {config_snapshot.get('data_source')} | Range: "
            f"{config_snapshot.get('start_date')} to {config_snapshot.get('end_date')} | "
            f"Universe: {config_snapshot.get('universe_size')} | "
            f"Model: {config_snapshot.get('model_type')}"
        )
        st.subheader("Current Regime")
        latest_regime = regime.dropna().iloc[-1]
        st.metric("Regime", latest_regime)

        st.subheader("SPY Price with Regime Coloring")
        df_regime = pd.DataFrame(
            {
                "date": spy_close.index,
                "price": spy_close.values,
                "regime": regime.reindex(spy_close.index, method="ffill").values,
            }
        )
        fig = px.line(df_regime, x="date", y="price", color="regime")
        fig.update_layout(height=420, legend_title_text="")
        st.plotly_chart(fig, use_container_width=True)

    with tabs[1]:
        st.subheader("Regime Definition")
        if regime_method == "vol":
            st.write("Rolling 30-day volatility of SPY. High-vol = top 30% of observations.")
            spy_ret = spy_close.pct_change(fill_method=None)
            vol_30d = spy_ret.rolling(30).std() * (252**0.5)
            threshold = vol_30d.quantile(0.70)
            fig = go.Figure()
            fig.add_trace(go.Scatter(x=vol_30d.index, y=vol_30d, name="30d Vol"))
            fig.add_trace(
                go.Scatter(
                    x=vol_30d.index,
                    y=[threshold] * len(vol_30d),
                    name="High-Vol Threshold",
                    line=dict(dash="dash"),
                )
            )
            fig.update_layout(height=420)
            st.plotly_chart(fig, use_container_width=True)
        elif regime_method == "trend":
            st.write("Trend regime: SPY above/below 200DMA.")
            sma_200 = spy_close.rolling(200).mean()
            fig = go.Figure()
            fig.add_trace(go.Scatter(x=spy_close.index, y=spy_close, name="SPY"))
            fig.add_trace(go.Scatter(x=sma_200.index, y=sma_200, name="200DMA"))
            fig.update_layout(height=420)
            st.plotly_chart(fig, use_container_width=True)
        else:
            st.write("Combined regime: volatility (high/low) + trend (risk on/off).")
            sma_200 = spy_close.rolling(200).mean()
            vol_30d = spy_close.pct_change(fill_method=None).rolling(30).std() * (252**0.5)
            fig = go.Figure()
            fig.add_trace(go.Scatter(x=spy_close.index, y=spy_close, name="SPY"))
            fig.add_trace(go.Scatter(x=sma_200.index, y=sma_200, name="200DMA"))
            fig.update_layout(height=420)
            st.plotly_chart(fig, use_container_width=True)
            st.caption("Vol threshold is set at the 70th percentile of 30d volatility.")

    with tabs[2]:
        st.subheader("Regime-Aware Backtest")
        equity = aware["equity"]
        fig = px.line(equity, y=equity.values, x=equity.index, labels={"y": "Equity"})
        fig.update_layout(height=420)
        st.plotly_chart(fig, use_container_width=True)

        st.subheader("Metrics")
        metrics_df = pd.DataFrame(aware["metrics"], index=["Regime-Aware"]).T
        st.dataframe(metrics_df, use_container_width=True)

    with tabs[3]:
        st.subheader("Regime-Aware vs Naive")
        compare = pd.DataFrame(
            {
                "Regime-Aware": aware["metrics"],
                "Naive": naive["metrics"],
            }
        )
        st.dataframe(compare, use_container_width=True)

        fig = go.Figure()
        fig.add_trace(go.Scatter(x=aware["equity"].index, y=aware["equity"], name="Regime-Aware"))
        fig.add_trace(go.Scatter(x=naive["equity"].index, y=naive["equity"], name="Naive"))
        fig.update_layout(height=420)
        st.plotly_chart(fig, use_container_width=True)

    with tabs[4]:
        st.subheader("Signals Today")
        if not aware["positions"]:
            st.info("No positions were generated for this run with the current constraints.")
        else:
            latest_date = max(aware["positions"].keys())
            positions = aware["positions"][latest_date].sort_values(ascending=False)
            top = positions.head(10).rename("weight")
            bottom = positions.tail(10).rename("weight")

            st.write(f"Latest rebalance date: {latest_date.date()}")
            st.dataframe(top.to_frame(), use_container_width=True)
            if config_snapshot.get("long_short"):
                st.dataframe(bottom.to_frame(), use_container_width=True)

    with tabs[5]:
        st.subheader("Methodology")
        st.markdown(
            """
            **Data ingestion**  
            Daily OHLCV for SPY and a liquid US equity universe. Prices are cached to disk for fast reloads.

            **Feature engineering**  
            Momentum (60d excluding last 5d), 5d reversal, 20d volatility, and return/volume z-scores.

            **Regime labeling**  
            Volatility-based (top 30% vol = high-vol), trend-based (SPY above/below 200DMA), or combined vol + trend.

            **Model training**  
            Walk-forward weekly rebalance with Ridge or Gradient Boosting. Regime-aware models train on regime-matched history.

            **Portfolio construction**  
            Long top decile / short bottom decile (or long-only), with optional beta-neutrality, max weight, and turnover caps.

            **Execution costs**  
            Base transaction costs plus optional slippage and borrow costs; liquidity filter via minimum 20d ADV.
            """
        )
else:
    st.info("Configure settings in the sidebar and click Run Backtest.")
