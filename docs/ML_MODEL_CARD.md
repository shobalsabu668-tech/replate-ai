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

## Training and evaluation

- **Split:** time-ordered. The last max(14, 20%) of feature-ready dates are held out, with no shuffling and no overlap. A date is feature-ready once it has at least 7 days of prior history.
- **Minimum history:** 21 feature-ready dates are needed to evaluate the baseline, and 42 to train and compare the ML models. With less data, the UI says how many more days are needed and uses the baseline with **no accuracy figures**.
- **Models:** `LinearRegression()`, and `RandomForestRegressor(n_estimators=200, min_samples_leaf=2, max_features=0.7, random_state=42)`. Predictions are clipped at 0. After selection, the chosen ML model is refit on all feature-ready rows for forecasting.
- **Metrics:**
  - **MAE**: mean absolute error, in the item's unit
  - **RMSE**: root mean squared error, which penalises large misses
  - **WAPE**: Σ|error| ÷ Σ actual, undefined (not shown) when actual demand sums to 0

  Metrics are computed across all held-out item-days. Because items have different units (portions vs kg), MAE and RMSE mix units, so **WAPE is the most comparable figure**.

### Results on the synthetic demo dataset

Latest seeded run: 630 observations, 5 items, held-out period of the last 24 days (120 item-days).

| Model | MAE | RMSE | WAPE |
| --- | --- | --- | --- |
| **Random Forest (selected)** | 6.71 | 9.72 | 10.1% |
| Linear Regression | 7.23 | 9.38 | 10.9% |
| Historical average (baseline) | 8.26 | 13.03 | 12.5% |

> These numbers describe performance on **synthetic data produced by a known generator**. They show the pipeline works end to end. They are **not** evidence of real-world accuracy and must not be presented as such. No real-world evaluation has been performed.

## Uncertainty and recommendations

- **80% range:** forecast + the 10th and 90th percentiles of that item's held-out residuals. This needs at least 14 residuals per item; otherwise no range is shown and the UI says so.
- **Recommended preparation:** forecast + the residual quantile at the chosen service level (50–95%, default 80%), rounded up (whole portions; 0.1 kg). The service level is the share of held-out days on which that buffer would have covered actual demand.
- **No other confidence scores** are produced or displayed.
- **Estimated avoidable overproduction** = usual preparation − recommended preparation, summed over positive differences. It is always labelled an estimate and never added to verified redistribution totals.

## Monitoring

- Every run stores the model version, data fingerprint (SHA-256 of the normalised observations), data range, candidates, metrics, selection reason and warnings (`forecast_models`, `model_evaluations`).
- **Out-of-sample tracking:** forecasts saved earlier are compared with demand recorded later and shown separately from the training holdout.
- If the ML service is unavailable, the web app computes the baseline itself and records `engine = fallback_baseline`, so users can always see which engine produced a number.

## Limitations and risks

- **Synthetic-only evaluation.** Real kitchens have menu changes, promotions, weather effects, stock-outs and recording errors that the generator does not model.
- **Censored demand.** Under-preparation hides true demand, so the model can learn to under-forecast items that often sell out. A high service level partly mitigates this.
- **Short horizons only.** Up to 7 days, by design.
- **New items** have no history and receive no forecast until enough days are recorded.
- **Mixed units across items** make MAE/RMSE hard to read. Prefer WAPE.
- **Point-in-time data.** Retraining happens on demand (with a cache keyed by data fingerprint), and there is no automatic drift detection beyond out-of-sample tracking.

## Ethical considerations

- Over-reliance could lead to under-preparation, so recommendations include a safety buffer and are advisory.
- The model never decides whether food is safe to donate or eat.
- Only the organization's own data is used. No personal data about diners is required or collected.

## Tests

`npm run ml:test` (pytest) checks, among others: features use only data ≥ 7 days old, the time-ordered split has no overlap, insufficient history reports no accuracy, ML is selected only when it beats the baseline, higher service levels never lower recommendations, mixed units are excluded, WAPE is undefined for zero demand, the API key is enforced, organization ids cannot cause path traversal in the model cache, and the forecast horizon is respected.
