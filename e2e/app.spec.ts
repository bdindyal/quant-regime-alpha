import { expect, test } from "@playwright/test";

type BacktestResponse = {
  metrics: Record<string, number>;
  oos_metrics: Record<string, number>;
  splits: {
    train_start: string;
    train_end: string;
    test_start: string;
    test_end: string;
  };
  beta: number;
  neutral_metrics: Record<string, number>;
  equity: { index: string[]; values: number[] };
  returns: { index: string[]; values: number[] };
  turnover: { index: string[]; values: number[] };
  neutral_equity: { index: string[]; values: number[] };
  neutral_returns: { index: string[]; values: number[] };
  ci: { equity_lower: number[]; equity_upper: number[]; sharpe_ci: [number, number] };
  feature_importance: { features: string[]; values: number[] };
  config: Record<string, unknown>;
};

function makeBacktestResponse(multiplier: number): BacktestResponse {
  const index = ["2024-01-05", "2024-01-12", "2024-01-19", "2024-01-26"];
  const returns = [0.01, -0.003, 0.012, 0.004].map((v) => v * multiplier);
  const equity = [1.0];
  for (let i = 1; i < index.length; i += 1) {
    equity.push(equity[i - 1] * (1 + returns[i]));
  }
  return {
    metrics: {
      CAGR: 0.15 * multiplier,
      Sharpe: 1.25 * multiplier,
      "Max Drawdown": -0.09,
      "Hit Rate": 0.62,
      Turnover: 0.23,
    },
    oos_metrics: {
      CAGR: 0.12 * multiplier,
      Sharpe: 1.1 * multiplier,
      "Max Drawdown": -0.08,
      "Hit Rate": 0.58,
      Turnover: 0.21,
    },
    splits: {
      train_start: "2023-01-06",
      train_end: "2023-12-29",
      test_start: "2024-01-05",
      test_end: "2024-01-26",
    },
    beta: 0.12,
    neutral_metrics: {
      CAGR: 0.11,
      Sharpe: 1.05,
      "Max Drawdown": -0.07,
      "Hit Rate": 0.61,
      Turnover: 0.23,
    },
    equity: { index, values: equity },
    returns: { index, values: returns },
    turnover: { index, values: [0.2, 0.25, 0.18, 0.29] },
    neutral_equity: { index, values: [1.0, 1.01, 1.02, 1.03] },
    neutral_returns: { index, values: [0.005, 0.002, 0.004, 0.003] },
    ci: {
      equity_lower: equity.map((v) => v * 0.97),
      equity_upper: equity.map((v) => v * 1.03),
      sharpe_ci: [0.8, 1.6],
    },
    feature_importance: {
      features: ["momentum_60_5", "reversal_5d", "vol_20d"],
      values: [0.42, 0.29, 0.14].map((v) => v * multiplier),
    },
    config: {},
  };
}

async function mockApi(page) {
  let capturedBacktestQuery = "";
  const regimePayload = {
    spy: {
      index: ["2024-01-05", "2024-01-12", "2024-01-19", "2024-01-26"],
      values: [470, 472, 468, 475],
    },
    regime: {
      index: ["2024-01-05", "2024-01-12", "2024-01-19", "2024-01-26"],
      values: ["low_vol", "high_vol", "low_vol", "low_vol"],
    },
  };
  const aware = makeBacktestResponse(1.0);
  const naive = makeBacktestResponse(0.8);
  const signalsPayload = {
    date: "2024-01-26",
    regime: "low_vol",
    signals: [
      { ticker: "AAPL", weight: 0.3 },
      { ticker: "MSFT", weight: 0.25 },
      { ticker: "TSLA", weight: -0.2 },
    ],
  };
  const attributionPayload = {
    features: ["momentum_60_5", "reversal_5d", "vol_20d"],
    overall: [0.11, -0.08, 0.03],
    regime_order: ["low_vol", "high_vol"],
    regimes: {
      low_vol: [0.15, -0.02, 0.05],
      high_vol: [0.02, -0.14, 0.01],
    },
    counts: { overall: 1000, low_vol: 650, high_vol: 350 },
  };

  await page.route("**/regime?*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(regimePayload) });
  });
  await page.route("**/backtest?*regime_aware=true*", async (route) => {
    capturedBacktestQuery = route.request().url();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(aware) });
  });
  await page.route("**/backtest?*regime_aware=false*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(naive) });
  });
  await page.route("**/signals?*", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(signalsPayload) });
  });
  await page.route("**/signal_attribution?*", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(attributionPayload),
    });
  });

  return {
    getCapturedBacktestQuery: () => capturedBacktestQuery,
  };
}

test("runs a mocked backtest and renders core tabs", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");

  await expect(page.getByText("Regime-Aware Equity Alpha Platform")).toBeVisible();
  await page.getByRole("button", { name: "Run Backtest" }).click();

  await expect(page.getByText("Current Signals")).toBeVisible();
  await expect(page.getByText("Performance Metrics Comparison")).toBeVisible();
  await expect(page.getByText("Feature Importance")).toBeVisible();
  await expect(page.getByRole("button", { name: "Export Report" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export Equity CSV" })).toBeVisible();
});

test("sends long-only + normalized tickers in API query", async ({ page }) => {
  const mock = await mockApi(page);
  await page.goto("/");

  await page.locator("#tickers").fill("aapl, msft, brk.b");
  await page.locator("#long-short").click();
  await page.getByRole("button", { name: "Run Backtest" }).click();
  await expect(page.getByText("Current Signals")).toBeVisible();

  const query = mock.getCapturedBacktestQuery();
  expect(query).toContain("long_short=false");
  expect(query).toContain("tickers=AAPL%2CMSFT%2CBRK-B");
});
