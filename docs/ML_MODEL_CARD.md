# Model card: Predict AI demand forecasting

| | |
| --- | --- |
| **Component** | `services/ml-api` (FastAPI) with a fallback baseline in `apps/web/lib/domain/forecast/baseline.ts` |
| **Task** | Forecast daily demand (quantity **served**) per menu item for 1–7 days ahead, and recommend a preparation quantity |
| **Candidates** | Historical average (baseline), Linear Regression, Random Forest (scikit-learn) |
| **Selection** | Lowest held-out MAE; an ML model is chosen only if its MAE is at least 1% lower than the baseline's |
| **Status** | Prototype, evaluated **only on synthetic data** |

## Intended use

- **For:** kitchen and food-service managers deciding how much of each menu item to prepare, using their own recorded history.
- **Users see:** a forecast, an 80% range where enough evidence exists, a recommended preparation quantity at a chosen service level, the usual preparation for comparison, the model used and why, and held-out error metrics.
- **Not for:** food-safety decisions, staffing or financial forecasting, or any automated action. Recommendations are advisory, and a person decides what to cook.

## Data

- **Input:** daily rows of `date, menu_item, quantity_prepared, quantity_served, quantity_discarded?, unit, expected_customers?, actual_customers?, is_holiday?, special_event?`, from CSV upload (template provided) or manual entry. Validation happens in the web app before anything reaches the model.
- **Target:** `quantity_served`. Served is a **censored** proxy for demand: on days when an item ran out, true demand was higher than recorded. The model cannot see that unmet demand.
- **Units:** each item must use one unit throughout. Items with mixed units are excluded with a warning.
- **Organization isolation:** each model is trained only on one organization's data.

### Demo dataset (synthetic)

`services/ml-api/scripts/generate_synthetic_data.py` (seed `20261125`) generates 126 days × 5 menu items = **630 synthetic observations** for a fictional campus dining hall:

- weekday demand profiles per item, a slow upward trend, 4 holidays (−45% customers) and 6 "open day" events (+35%)
- log-normal noise on customers (σ = 0.06) and item demand (σ = 0.08)
- "staff habit" preparation: last week's same-day served quantity + 18%, which creates realistic overproduction for the model to reduce

The demo seed shifts the dates so the series ends yesterday. Every model trained on it is stored with `is_synthetic_data = true`, and the UI shows a "Synthetic data" warning next to all its results.

## Features

Every feature for target date *t* uses only observations dated **t − 7 days or earlier**. This makes the features leakage-free for evaluation and means forecasts up to 7 days ahead never depend on predicted values.

| Feature | Description |
| --- | --- |
| `lag_7`, `lag_14` | Served quantity on the same weekday 1 and 2 weeks earlier |
| `sw_mean4` | Mean of the same weekday over the previous 4 weeks (lags 7–28) |
| `roll7_lag7` | Mean of the 7 days ending 7 days before *t* |
| `item_mean_lag7` | Item mean over all history up to *t* − 7 |
| `weekday`, `menu_item` | One-hot categorical |
| `is_holiday`, `has_event` | Calendar flags provided by the user |
| `trend` | Days since the start of the data |
| `expected_customers` | Used only if ≥ 80% of rows have it. Gaps are filled from the same-weekday 4-week mean, then the item median |

Preprocessing: median imputation and standard scaling for numeric features, one-hot encoding (unknown categories ignored) for categorical features.

**Scale-free target (pipeline v2).** One model serves every menu item, and items differ in scale (about 100 portions of curry vs 15 kg of soup a day). The ML models therefore learn demand *relative to each item's own level*: the target and the lag features are divided by `item_mean_lag7` (the item's mean demand up to *t* − 7, so still leakage-free), and predictions are multiplied back. Fitting raw quantities let the large items dominate the loss; in the walk-forward backtest the two kg items were then forecast worse than the baseline. With the scale-free target every item beats the baseline.

## Training and evaluation

- **Split:** time-ordered. The last max(14, 20%) of feature-ready dates are held out, with no shuffling and no overlap. A date is feature-ready once it has at least 7 days of prior history.
- **Held-out days are scored with forecast-time information.** The web app sends no advance information about forecast days, so a held-out day's expected customers are replaced by the same-weekday 4-week mean and its holiday/event flags by "none", which is exactly what a real forecast sees. Scoring with the day's real values made the evaluation optimistic and the uncertainty too narrow. The walk-forward backtest below found this: the 80% range held actual demand on only 65% of days.
- **Minimum history:** 21 feature-ready dates are needed to evaluate the baseline, and 42 to train and compare the ML models. With less data, the UI says how many more days are needed and uses the baseline with **no accuracy figures**.
- **Models:** `LinearRegression()`, and `RandomForestRegressor(n_estimators=200, min_samples_leaf=2, max_features=0.7, random_state=42)`. Predictions are clipped at 0. After selection, the chosen ML model is refit on all feature-ready rows for forecasting.
- **Metrics:**
  - **MAE**: mean absolute error, in the item's unit
  - **RMSE**: root mean squared error, which penalises large misses
  - **WAPE**: Σ|error| ÷ Σ actual, undefined (not shown) when actual demand sums to 0

  Metrics are computed across all held-out item-days. Because items have different units (portions vs kg), MAE and RMSE mix units, so **WAPE is the most comparable figure**.

### Results on the synthetic demo dataset

Pipeline v2 on the 630 observations, 5 items, held-out period of the last 24 days (120 item-days):

| Model | MAE | RMSE | WAPE |
| --- | --- | --- | --- |
| **Random Forest (selected)** | 7.87 | 13.07 | 11.9% |
| Linear Regression | 8.17 | 12.87 | 12.3% |
| Historical average (baseline) | 8.26 | 13.03 | 12.5% |

The previous version reported 10.1% for the Random Forest because held-out days were scored with information that forecasts never get. The figure above is the honest one.

> These numbers describe performance on **synthetic data produced by a known generator**. They show the pipeline works end to end. They are **not** evidence of real-world accuracy and must not be presented as such. No real-world evaluation has been performed.

## Walk-forward backtest

`npm run ml:backtest` (`services/ml-api/scripts/backtest.py`, logic in `app/services/backtest.py`) replays the whole pipeline as deployed. At 10 weekly origins (15 Sep to 17 Nov on the synthetic dataset), `train()` sees only observations up to the origin, does its own holdout and model selection, and `forecast()` predicts the next 7 days with no future inputs. That gives 350 item-days that were never seen in training, scored against what was served. A test checks that no training call ever sees a date after its origin.

| Forecast (walk-forward, 350 item-days) | MAE | RMSE | WAPE |
| --- | --- | --- | --- |
| **Selected model, as deployed** (Random Forest at 9 origins, Linear Regression at 1) | 7.04 | 11.18 | 10.7% |
| Historical average (baseline) | 7.92 | 12.71 | 12.1% |

Per item, the selected model beats the baseline for all five (WAPE 9.9–11.9% vs 11.1–13.2%). The 80% range held recorded demand on **85.7%** of item-days (64.6% before the fixes below).

**What would have happened in the kitchen?** Recorded demand is quantity *served*, which the kitchen's own preparation caps. On sell-out days true demand was higher, and the kitchen's habit can never look short against demand it capped itself. The synthetic generator knows the uncensored demand, so the backtest also scores both preparation policies against it. The kitchen's habit (last week + 18%) over-prepared **and** sold out on 22% (portions) / 26% (kg) of item-days.

| Service level | Covered recorded demand | Overproduction vs habit (portions / kg) | Days sold out (portions / kg); habit 22% / 26% | Unmet demand vs habit (portions / kg) |
| --- | --- | --- | --- | --- |
| 50% | 56% | −63% / −62% | 50% / 52% | +55% / +67% |
| 70% | 74% | −48% / −40% | 36% / 34% | +13% / +19% |
| **80% (default)** | 82% | **−33% / −22%** | 30% / 26% | **−15% / −12%** |
| 90% | 95% | +18% / +28% | 13% / 12% | −59% / −62% |
| 95% | 97% | +29% / +35% | 12% / 11% | −68% / −67% |

At the default service level, following the recommendations would have cut overproduction by a third (portions) and a fifth (kg) **and** left less demand unmet, with more frequent but smaller sell-outs for portion items. Higher levels buy fewer sell-outs with more surplus. The kitchen chooses the trade-off, which is why the service level is a control on the forecasting page.

> **Synthetic data only.** These figures show the pipeline and the backtest work end to end. They are not evidence of real-world accuracy or impact, and must not be presented as such.

### Fixed because of the backtest (pipeline v2)

| Finding | Fix |
| --- | --- |
| The 80% range held demand on 64.6% of item-days, and recommendations covered 73–76% at an 80% service level | Held-out days are scored with forecast-time information, and quantiles are split-conformal (below) |
| Lentil soup and sourdough bread (kg) were forecast worse than the baseline | Scale-free target for the pooled models |
| Cached models trained by the old pipeline would keep serving old evaluations | `PIPELINE_VERSION` is stored with each model; older artefacts are retrained |

## Uncertainty and recommendations

- **80% range:** forecast + split-conformal 10th and 90th percentiles of that item's held-out residuals: the floor((n + 1) · 0.1)-th and ceil((n + 1) · 0.9)-th smallest of *n* residuals. With about 20 residuals per item, a plain empirical quantile covers new days less often than stated; the finite-sample order statistic keeps the coverage for exchangeable residuals. This needs at least 14 residuals per item; otherwise no range is shown and the UI says so.
- **Recommended preparation:** forecast + the conformal residual quantile at the chosen service level (50–95%, default 80%), rounded up (whole portions; 0.1 kg). When an item has too few held-out days to guarantee the level (n / (n + 1) < level), the buffer is the largest observed shortfall and a warning says so.
- **No other confidence scores** are produced or displayed.
- **Estimated avoidable overproduction** = usual preparation − recommended preparation, summed over positive differences. It is always labelled an estimate and never added to verified redistribution totals.

## Monitoring

- Every run stores the model version, data fingerprint (SHA-256 of the normalised observations), data range, candidates, metrics, selection reason and warnings (`forecast_models`, `model_evaluations`).
- **Out-of-sample tracking:** forecasts saved earlier are compared with demand recorded later and shown separately from the training holdout.
- If the ML service is unavailable, the web app computes the baseline itself and records `engine = fallback_baseline`, so users can always see which engine produced a number.

## Limitations and risks

- **Synthetic-only evaluation.** Real kitchens have menu changes, promotions, weather effects, stock-outs and recording errors that the generator does not model.
- **Censored demand.** Under-preparation hides true demand, so the model can learn to under-forecast items that often sell out. On the synthetic data the kitchen sold out on about a quarter of item-days, and at the 80% service level the recommendations covered recorded demand on 82% of item-days but true demand on about 70%. A higher service level mitigates this; modelling censoring explicitly is future work.
- **One model choice for all items.** Selection is global (one algorithm for every item). The scale-free target removed the per-item gap seen in the backtest, but per-item selection is not implemented.
- **Short horizons only.** Up to 7 days, by design.
- **New items** have no history and receive no forecast until enough days are recorded.
- **Mixed units across items** make MAE/RMSE hard to read. Prefer WAPE.
- **Point-in-time data.** Retraining happens on demand (with a cache keyed by data fingerprint), and there is no automatic drift detection beyond out-of-sample tracking.

## Ethical considerations

- Over-reliance could lead to under-preparation, so recommendations include a safety buffer and are advisory.
- The model never decides whether food is safe to donate or eat.
- Only the organization's own data is used. No personal data about diners is required or collected.

## Tests

`npm run ml:test` (pytest, 36 tests) checks, among others: the walk-forward backtest never trains on data after its origin; conformal quantiles keep their coverage where a plain quantile falls short; held-out days are scored without advance knowledge of the day; the scale-free model forecasts a small and a large item equally well in relative terms; models from an older pipeline are retrained; features use only data ≥ 7 days old, the time-ordered split has no overlap, insufficient history reports no accuracy, ML is selected only when it beats the baseline, higher service levels never lower recommendations, mixed units are excluded, WAPE is undefined for zero demand, the API key is enforced, organization ids cannot cause path traversal in the model cache, and the forecast horizon is respected.
