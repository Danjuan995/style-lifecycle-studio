import json
import pickle
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
from sklearn.preprocessing import StandardScaler

from db import MODEL_DIR, db_session, get_connection
from features import (
    FEATURE_LABELS_ZH,
    SurgeConfig,
    build_feature_panel,
    classify_lifecycle_stage,
)

MODEL_ARTIFACT_PATH = MODEL_DIR / "latest_models.pkl"


def _safe_float(val: Any, default: float = 0.0) -> float:
    try:
        f = float(val)
        return default if (np.isnan(f) or np.isinf(f)) else round(f, 6)
    except Exception:
        return default


def _compute_ranking_metrics(
    test_df: pd.DataFrame, prob_col: str, target_col: str, ks: Tuple[int, ...] = (20, 50)
) -> Dict[str, float]:
    out: Dict[str, float] = {}
    for k in ks:
        precs = []
        recalls = []
        for _, grp in test_df.groupby("sale_date"):
            if len(grp) < 5:
                continue
            top = grp.nlargest(min(k, len(grp)), prob_col)
            hits = float(top[target_col].sum())
            total_pos = float(grp[target_col].sum())
            precs.append(hits / max(len(top), 1))
            if total_pos > 0:
                recalls.append(hits / total_pos)
        out[f"precision_at_{k}"] = round(float(np.mean(precs)) if precs else 0.0, 4)
        out[f"recall_at_{k}"] = round(float(np.mean(recalls)) if recalls else 0.0, 4)
    return out


def _compute_calibration_bins(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 8) -> List[Dict]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    bins = []
    for i in range(n_bins):
        lo, hi = edges[i], edges[i + 1]
        if i == n_bins - 1:
            mask = (y_prob >= lo) & (y_prob <= hi)
        else:
            mask = (y_prob >= lo) & (y_prob < hi)
        cnt = int(mask.sum())
        if cnt == 0:
            continue
        bins.append(
            {
                "bin": f"{int(lo * 100)}-{int(hi * 100)}%",
                "pred_mean": round(float(y_prob[mask].mean()), 4),
                "actual_rate": round(float(y_true[mask].mean()), 4),
                "count": cnt,
            }
        )
    return bins


def _compute_feature_attribution(
    model: HistGradientBoostingClassifier,
    X_live: np.ndarray,
    medians: np.ndarray,
    feature_cols: List[str],
    top_feature_indices: List[int],
    base_probs: np.ndarray,
) -> List[List[Dict]]:
    """
    Exact marginal perturbation attribution for top features:
    delta_j = P(x) - P(x with feature j replaced by training median).
    Batched into a single predict_proba call for speed.
    """
    n = len(X_live)
    k = len(top_feature_indices)
    if n == 0 or k == 0:
        return [[] for _ in range(n)]

    # Build perturbed matrix of shape (n * k, num_features)
    perturbed = np.repeat(X_live, k, axis=0)
    for idx_pos, feat_idx in enumerate(top_feature_indices):
        perturbed[idx_pos::k, feat_idx] = medians[feat_idx]

    pert_probs = model.predict_proba(perturbed)[:, 1].reshape(n, k)
    deltas = base_probs[:, None] - pert_probs

    results: List[List[Dict]] = []
    for i in range(n):
        row_drivers = []
        order = np.argsort(-np.abs(deltas[i]))[:5]
        for pos in order:
            f_idx = top_feature_indices[pos]
            fname = feature_cols[f_idx]
            d = float(deltas[i, pos])
            if abs(d) < 0.002:
                continue
            row_drivers.append(
                {
                    "feature": fname,
                    "label": FEATURE_LABELS_ZH.get(fname, fname),
                    "value": round(float(X_live[i, f_idx]), 3),
                    "impact": round(d, 4),
                }
            )
        results.append(row_drivers)
    return results


def train_and_evaluate(config: Optional[SurgeConfig] = None) -> Dict[str, Any]:
    if config is None:
        config = SurgeConfig()

    panel, feature_cols, external_flags = build_feature_panel(config)
    if panel.empty:
        raise ValueError("本地特征仓为空，请先同步 OpsPilots 数据。")

    max_dt = panel["dt"].max()
    split_dt = max_dt - pd.Timedelta(days=int(config.backtest_days))

    # --- Task 1: Next-Day Surge (y_1d) ---
    df_1d = panel[panel["y_1d"].notna()].copy()
    train_1d = df_1d[df_1d["dt"] < split_dt]
    test_1d = df_1d[df_1d["dt"] >= split_dt].copy()

    if len(train_1d) < 200 or len(test_1d) < 50:
        # Fallback split at 80% chronological quantile
        q_dt = df_1d["dt"].quantile(0.8)
        split_dt = pd.to_datetime(q_dt)
        train_1d = df_1d[df_1d["dt"] < split_dt]
        test_1d = df_1d[df_1d["dt"] >= split_dt].copy()

    X_tr1 = train_1d[feature_cols].values.astype(np.float32)
    y_tr1 = train_1d["y_1d"].values.astype(np.int32)
    X_te1 = test_1d[feature_cols].values.astype(np.float32)
    y_te1 = test_1d["y_1d"].values.astype(np.int32)

    gbdt_1d = HistGradientBoostingClassifier(
        max_iter=180,
        learning_rate=0.055,
        max_leaf_nodes=31,
        min_samples_leaf=40,
        l2_regularization=1.0,
        early_stopping=True,
        validation_fraction=0.12,
        n_iter_no_change=15,
        random_state=42,
    )
    gbdt_1d.fit(X_tr1, y_tr1)
    prob_te1 = gbdt_1d.predict_proba(X_te1)[:, 1]
    test_1d["prob_1d"] = prob_te1

    # Logistic Regression baseline for comparison
    scaler = StandardScaler()
    X_tr1_sc = scaler.fit_transform(np.nan_to_num(X_tr1, nan=0.0))
    X_te1_sc = scaler.transform(np.nan_to_num(X_te1, nan=0.0))
    lr_1d = LogisticRegression(max_iter=300, C=0.5, random_state=42)
    lr_1d.fit(X_tr1_sc, y_tr1)
    prob_lr1 = lr_1d.predict_proba(X_te1_sc)[:, 1]

    # --- Task 2: Next-7-Day Surge (y_7d) ---
    df_7d = panel[panel["y_7d"].notna()].copy()
    train_7d = df_7d[df_7d["dt"] < split_dt]
    test_7d = df_7d[df_7d["dt"] >= split_dt].copy()

    X_tr7 = train_7d[feature_cols].values.astype(np.float32)
    y_tr7 = train_7d["y_7d"].values.astype(np.int32)
    X_te7 = test_7d[feature_cols].values.astype(np.float32)
    y_te7 = test_7d["y_7d"].values.astype(np.int32)

    gbdt_7d = HistGradientBoostingClassifier(
        max_iter=180,
        learning_rate=0.055,
        max_leaf_nodes=31,
        min_samples_leaf=40,
        l2_regularization=1.0,
        early_stopping=True,
        validation_fraction=0.12,
        n_iter_no_change=15,
        random_state=42,
    )
    gbdt_7d.fit(X_tr7, y_tr7)
    prob_te7 = gbdt_7d.predict_proba(X_te7)[:, 1]
    test_7d["prob_7d"] = prob_te7

    # --- Evaluation Metrics ---
    base_rate_1d = float(y_te1.mean()) if len(y_te1) else 0.0
    base_rate_7d = float(y_te7.mean()) if len(y_te7) else 0.0
    rank_1d = _compute_ranking_metrics(test_1d, "prob_1d", "y_1d", ks=(20, 50))
    rank_7d = _compute_ranking_metrics(test_7d, "prob_7d", "y_7d", ks=(20, 50))

    metrics = {
        "as_of_date": max_dt.strftime("%Y-%m-%d"),
        "split_date": split_dt.strftime("%Y-%m-%d"),
        "train_rows": int(len(train_1d)),
        "test_rows": int(len(test_1d)),
        "total_styles": int(panel["style_no"].nunique()),
        "total_surge_events": int(panel["is_surge"].sum()),
        "external_signals": external_flags,
        "task_1d": {
            "roc_auc": round(float(roc_auc_score(y_te1, prob_te1)), 4) if len(np.unique(y_te1)) > 1 else 0.5,
            "pr_auc": round(float(average_precision_score(y_te1, prob_te1)), 4) if len(np.unique(y_te1)) > 1 else 0.0,
            "brier": round(float(brier_score_loss(y_te1, prob_te1)), 4),
            "base_rate": round(base_rate_1d, 4),
            "lift_at_20": round(rank_1d["precision_at_20"] / max(base_rate_1d, 1e-6), 2),
            "baseline_lr_roc_auc": round(float(roc_auc_score(y_te1, prob_lr1)), 4) if len(np.unique(y_te1)) > 1 else 0.5,
            "baseline_lr_pr_auc": round(float(average_precision_score(y_te1, prob_lr1)), 4) if len(np.unique(y_te1)) > 1 else 0.0,
            **rank_1d,
            "calibration": _compute_calibration_bins(y_te1, prob_te1),
        },
        "task_7d": {
            "roc_auc": round(float(roc_auc_score(y_te7, prob_te7)), 4) if len(np.unique(y_te7)) > 1 else 0.5,
            "pr_auc": round(float(average_precision_score(y_te7, prob_te7)), 4) if len(np.unique(y_te7)) > 1 else 0.0,
            "brier": round(float(brier_score_loss(y_te7, prob_te7)), 4),
            "base_rate": round(base_rate_7d, 4),
            "lift_at_20": round(rank_7d["precision_at_20"] / max(base_rate_7d, 1e-6), 2),
            **rank_7d,
            "calibration": _compute_calibration_bins(y_te7, prob_te7),
        },
    }

    # --- Permutation Feature Importance on sampled validation set ---
    rng = np.random.RandomState(42)
    sample_n = min(6000, len(X_te1))
    sample_idx = rng.choice(len(X_te1), size=sample_n, replace=False)
    perm = permutation_importance(
        gbdt_1d,
        X_te1[sample_idx],
        y_te1[sample_idx],
        scoring="average_precision",
        n_repeats=3,
        random_state=42,
    )
    imp_order = np.argsort(-perm.importances_mean)
    feature_importance = []
    for idx in imp_order[:20]:
        fname = feature_cols[int(idx)]
        feature_importance.append(
            {
                "feature": fname,
                "label": FEATURE_LABELS_ZH.get(fname, fname),
                "importance": round(max(float(perm.importances_mean[idx]), 0.0), 5),
                "std": round(float(perm.importances_std[idx]), 5),
            }
        )

    # --- Daily Backtest Hit Timeline (Test Period) ---
    backtest_series = []
    for dt_str, grp in test_1d.groupby("sale_date"):
        top30 = grp.nlargest(min(30, len(grp)), "prob_1d")
        hits_30 = int(top30["y_1d"].sum())
        actual_surges = int(grp["y_1d"].sum())
        backtest_series.append(
            {
                "date": dt_str,
                "actual_surges": actual_surges,
                "top30_hits": hits_30,
                "precision_30": round(hits_30 / max(len(top30), 1), 4),
                "avg_top30_prob": round(float(top30["prob_1d"].mean()), 4),
                "active_styles": int(len(grp)),
            }
        )

    # --- Score Latest Snapshot for ALL styles ---
    latest_rows = panel.groupby("style_no", sort=False).tail(1).copy().reset_index(drop=True)
    X_live = latest_rows[feature_cols].values.astype(np.float32)
    live_p1 = gbdt_1d.predict_proba(X_live)[:, 1]
    live_p7 = gbdt_7d.predict_proba(X_live)[:, 1]
    # Guarantee coherence: 7-day probability >= 1-day probability
    live_p7 = np.maximum(live_p7, live_p1)

    # Exact perturbation attributions for top 14 important features
    medians = np.nanmedian(X_tr1, axis=0).astype(np.float32)
    top_feat_indices = [int(i) for i in imp_order[:14]]
    drivers_list = _compute_feature_attribution(
        gbdt_7d, X_live, medians, feature_cols, top_feat_indices, live_p7
    )

    # Persist model artifacts for single-style historical backtest curves
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    with open(MODEL_ARTIFACT_PATH, "wb") as f:
        pickle.dump(
            {
                "config": config.to_dict(),
                "feature_cols": feature_cols,
                "gbdt_1d": gbdt_1d,
                "gbdt_7d": gbdt_7d,
                "medians": medians,
                "top_feat_indices": top_feat_indices,
                "as_of_date": max_dt.strftime("%Y-%m-%d"),
            },
            f,
        )

    # Write run + predictions into SQLite
    run_id = f"run_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
    pred_records = []
    for i, row in latest_rows.iterrows():
        p1 = float(live_p1[i])
        p7 = float(live_p7[i])
        # Daily hazard rate implied by 7-day survival probability: 1 - (1 - h)^7 = p7
        daily_h = 1.0 - (1.0 - min(max(p7, 0.005), 0.995)) ** (1.0 / 7.0)
        exp_days = round(min(1.0 / max(daily_h, 0.01), 90.0), 1)
        dsls_raw = float(row["days_since_last_surge"])
        dsls = None if dsls_raw >= 990 else int(dsls_raw)
        stage = classify_lifecycle_stage(
            days_since_launch=int(row["days_since_launch"]),
            wave_count=int(row["wave_count_so_far"]),
            days_since_last_surge=dsls,
            is_surging_today=int(row["is_surging_today"]),
            ma7=float(row["ma7"]),
            momentum_3v7=float(row["momentum_3v7"]),
            ratio_ma7_to_peak=float(row["ratio_ma7_to_peak"]),
            restock_7d=float(row["restock_7d_raw"]),
            shops_delta=float(row["shops_delta_vs_ma7"]),
            prob_7d=p7,
        )
        pred_records.append(
            (
                str(row["style_no"]),
                str(row["sale_date"]),
                round(p1, 5),
                round(p7, 5),
                exp_days,
                stage,
                int(row["wave_count_so_far"]),
                int(row["days_since_launch"]),
                dsls,
                int(row["pay_qty"]),
                round(float(row["ma7"]), 2),
                round(float(row["momentum_3v7"]), 3),
                round(float(row["refund_rate_7d"]), 4),
                int(row["active_shops_t"]),
                int(row["restock_7d_raw"]),
                json.dumps(drivers_list[i], ensure_ascii=False),
            )
        )

    with db_session() as conn:
        conn.execute("DELETE FROM style_predictions")
        conn.executemany(
            """
            INSERT INTO style_predictions (
                style_no, as_of_date, prob_1d, prob_7d, expected_days_to_next_surge,
                lifecycle_stage, wave_count, days_since_launch, days_since_last_surge,
                last_day_qty, ma7_qty, momentum_3v7, refund_rate_7d, active_shops_last,
                restock_7d, top_drivers_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            """,
            pred_records,
        )
        conn.execute(
            """
            INSERT INTO model_runs (
                run_id, config_json, metrics_json, feature_importance_json, backtest_series_json, status
            ) VALUES (?, ?, ?, ?, ?, 'completed')
            """,
            (
                run_id,
                json.dumps(config.to_dict(), ensure_ascii=False),
                json.dumps(metrics, ensure_ascii=False),
                json.dumps(feature_importance, ensure_ascii=False),
                json.dumps(backtest_series, ensure_ascii=False),
            ),
        )

    return {
        "run_id": run_id,
        "config": config.to_dict(),
        "metrics": metrics,
        "feature_importance": feature_importance,
        "backtest_series": backtest_series,
        "scored_styles": len(pred_records),
    }


def load_latest_artifact() -> Optional[Dict[str, Any]]:
    if not MODEL_ARTIFACT_PATH.exists():
        return None
    with open(MODEL_ARTIFACT_PATH, "rb") as f:
        return pickle.load(f)


def score_single_style_series(style_no: str) -> Dict[str, Any]:
    artifact = load_latest_artifact()
    cfg = SurgeConfig(**artifact["config"]) if artifact else SurgeConfig()
    panel, feature_cols, _ = build_feature_panel(cfg, single_style_no=style_no)
    if panel.empty:
        return {"series": [], "waves": [], "config": cfg.to_dict()}

    # Historical predicted probability overlay if model features match
    if artifact and all(c in panel.columns for c in artifact["feature_cols"]):
        X = panel[artifact["feature_cols"]].values.astype(np.float32)
        p1 = artifact["gbdt_1d"].predict_proba(X)[:, 1]
        p7 = np.maximum(artifact["gbdt_7d"].predict_proba(X)[:, 1], p1)
        panel["pred_prob_1d"] = np.round(p1, 4)
        panel["pred_prob_7d"] = np.round(p7, 4)
    else:
        panel["pred_prob_1d"] = 0.0
        panel["pred_prob_7d"] = 0.0

    # Extract waves summary
    waves = []
    surge_rows = panel[panel["wave_id"] > 0]
    if not surge_rows.empty:
        for wid, grp in surge_rows.groupby("wave_id"):
            waves.append(
                {
                    "wave_id": int(wid),
                    "start_date": str(grp["sale_date"].iloc[0]),
                    "end_date": str(grp["sale_date"].iloc[-1]),
                    "duration_days": int(len(grp)),
                    "peak_qty": int(grp["pay_qty"].max()),
                    "total_qty": int(grp["pay_qty"].sum()),
                    "avg_shops": round(float(grp["active_shops_t"].mean()), 1),
                }
            )

    series = []
    for _, r in panel.iterrows():
        series.append(
            {
                "date": str(r["sale_date"]),
                "pay_qty": int(r["pay_qty"]),
                "net_qty": int(r["net_qty"]),
                "refund_qty": int(r["refund_qty"]),
                "pay_amount": round(float(r["pay_amount"]), 1),
                "active_shops": int(r["active_shops_t"]),
                "pay_sku_count": int(r["pay_sku_count_t"]),
                "restock_qty": int(r["received_qty"]),
                "baseline_7d": round(float(r["baseline_7d"]), 1),
                "surge_threshold": round(float(r["surge_threshold"]), 1),
                "is_surge": int(r["is_surge"]),
                "wave_id": int(r["wave_id"]),
                "refund_rate": round(float(r["refund_rate_t"]), 3),
                "unit_price": round(float(r["unit_price_t"]), 1),
                "pred_prob_1d": float(r["pred_prob_1d"]),
                "pred_prob_7d": float(r["pred_prob_7d"]),
                "dy_clicks": int(r["dy_clicks"]),
                "mkt_index": round(float(r["mkt_index"]), 1),
            }
        )

    return {"series": series, "waves": waves, "config": cfg.to_dict()}


if __name__ == "__main__":
    res = train_and_evaluate(SurgeConfig())
    print("Run ID:", res["run_id"])
    print("Scored styles:", res["scored_styles"])
    print("Task 1d metrics:", json.dumps(res["metrics"]["task_1d"], ensure_ascii=False, indent=2))
    print("Task 7d metrics:", json.dumps(res["metrics"]["task_7d"], ensure_ascii=False, indent=2))
    print("Top 8 features:", [f["label"] for f in res["feature_importance"][:8]])
