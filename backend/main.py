import csv
import io
import json
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from db import db_session, get_connection, init_db
from features import SurgeConfig, build_feature_panel
from model_engine import score_single_style_series, train_and_evaluate
from supabase_sync import SUPABASE_URL, sync_from_supabase_readonly

app = FastAPI(
    title="款式生命周期采集与起量预测系统 API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnnotationIn(BaseModel):
    style_no: str
    event_date: str
    event_type: str
    surge_override: Optional[int] = Field(default=None, description="1=强制标记起量, 0=排除起量, null=仅事件备注")
    note: str = ""


class TrainRequest(BaseModel):
    target_metric: str = "pay_qty"
    min_qty: int = 50
    multiplier: float = 2.5
    baseline_method: str = "median"
    lookback_days: int = 7
    backtest_days: int = 45
    min_style_total_qty: int = 100


class SupabaseSyncRequest(BaseModel):
    email: str
    password: str
    since_date: Optional[str] = None


@app.on_event("startup")
def on_startup():
    init_db()


@app.get("/api/overview")
def get_overview():
    conn = get_connection()
    try:
        style_cnt = conn.execute("SELECT COUNT(*) FROM styles").fetchone()[0]
        sales_cnt = conn.execute("SELECT COUNT(*) FROM style_daily_sales").fetchone()[0]
        restock_cnt = conn.execute("SELECT COUNT(*) FROM style_daily_restocks").fetchone()[0]
        ann_cnt = conn.execute("SELECT COUNT(*) FROM lifecycle_annotations").fetchone()[0]
        manual_ann_cnt = conn.execute(
            "SELECT COUNT(*) FROM lifecycle_annotations WHERE source = 'manual'"
        ).fetchone()[0]
        dy_cnt = conn.execute("SELECT COUNT(*) FROM external_douyin_signals").fetchone()[0]
        mkt_cnt = conn.execute("SELECT COUNT(*) FROM external_market_macro").fetchone()[0]

        date_span = conn.execute(
            "SELECT MIN(sale_date) AS min_d, MAX(sale_date) AS max_d FROM style_daily_sales"
        ).fetchone()

        stage_rows = conn.execute(
            """
            SELECT lifecycle_stage AS stage, COUNT(*) AS count,
                   ROUND(AVG(prob_1d), 4) AS avg_prob_1d,
                   ROUND(AVG(prob_7d), 4) AS avg_prob_7d
            FROM style_predictions
            GROUP BY lifecycle_stage
            ORDER BY count DESC
            """
        ).fetchall()

        high_prob_1d = conn.execute(
            "SELECT COUNT(*) FROM style_predictions WHERE prob_1d >= 0.30"
        ).fetchone()[0]
        high_prob_7d = conn.execute(
            "SELECT COUNT(*) FROM style_predictions WHERE prob_7d >= 0.50"
        ).fetchone()[0]

        macro_recent = conn.execute(
            """
            SELECT sale_date AS date, pay_qty, net_qty, refund_qty, pay_amount, active_styles, douyin_qty
            FROM warehouse_daily_macro
            ORDER BY sale_date DESC
            LIMIT 60
            """
        ).fetchall()

        latest_run = conn.execute(
            "SELECT * FROM model_runs ORDER BY created_at DESC LIMIT 1"
        ).fetchone()

        suppliers = conn.execute(
            """
            SELECT supplier_name, COUNT(*) AS cnt
            FROM styles
            WHERE supplier_name IS NOT NULL AND supplier_name <> ''
            GROUP BY supplier_name
            ORDER BY cnt DESC
            LIMIT 40
            """
        ).fetchall()

        sync_logs = conn.execute(
            "SELECT * FROM sync_logs ORDER BY id DESC LIMIT 8"
        ).fetchall()

        return {
            "supabase_url": SUPABASE_URL,
            "data_summary": {
                "total_styles": style_cnt,
                "total_daily_rows": sales_cnt,
                "total_restock_rows": restock_cnt,
                "total_annotations": ann_cnt,
                "manual_annotations": manual_ann_cnt,
                "douyin_signal_rows": dy_cnt,
                "market_macro_rows": mkt_cnt,
                "min_date": date_span["min_d"],
                "max_date": date_span["max_d"],
                "high_prob_1d_count": high_prob_1d,
                "high_prob_7d_count": high_prob_7d,
            },
            "stage_distribution": [dict(r) for r in stage_rows],
            "macro_recent": [dict(r) for r in reversed(macro_recent)],
            "suppliers": [dict(r) for r in suppliers],
            "sync_logs": [dict(r) for r in sync_logs],
            "latest_model": {
                "run_id": latest_run["run_id"],
                "created_at": latest_run["created_at"],
                "config": json.loads(latest_run["config_json"]),
                "metrics": json.loads(latest_run["metrics_json"]),
            }
            if latest_run
            else None,
        }
    finally:
        conn.close()


@app.get("/api/radar")
def get_radar(
    search: str = Query(default=""),
    stage: str = Query(default="ALL"),
    supplier: str = Query(default="ALL"),
    only_recent_days: int = Query(default=30, ge=0, le=500),
    min_stock: int = Query(default=0),
    sort_by: str = Query(default="prob_1d"),
    limit: int = Query(default=60, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
):
    allowed_sort = {
        "prob_1d": "p.prob_1d DESC",
        "prob_7d": "p.prob_7d DESC",
        "ma7_qty": "p.ma7_qty DESC",
        "momentum_3v7": "p.momentum_3v7 DESC",
        "total_pay_qty": "s.total_pay_qty DESC",
        "current_stock": "s.current_stock DESC",
        "restock_7d": "p.restock_7d DESC",
    }
    order_sql = allowed_sort.get(sort_by, "p.prob_1d DESC")

    where = ["1=1"]
    params: List[Any] = []

    if search.strip():
        like = f"%{search.strip()}%"
        where.append("(s.style_no LIKE ? OR s.product_name LIKE ? OR s.supplier_name LIKE ?)")
        params.extend([like, like, like])
    if stage and stage != "ALL":
        where.append("p.lifecycle_stage = ?")
        params.append(stage)
    if supplier and supplier != "ALL":
        where.append("s.supplier_name = ?")
        params.append(supplier)
    if min_stock > 0:
        where.append("s.current_stock >= ?")
        params.append(min_stock)

    conn = get_connection()
    try:
        if only_recent_days > 0:
            max_d = conn.execute("SELECT MAX(sale_date) FROM style_daily_sales").fetchone()[0]
            where.append("s.last_sale_date >= date(?, ?)")
            params.extend([max_d, f"-{only_recent_days} day"])

        where_sql = " AND ".join(where)
        total = conn.execute(
            f"""
            SELECT COUNT(*)
            FROM style_predictions p
            JOIN styles s ON s.style_no = p.style_no
            WHERE {where_sql}
            """,
            params,
        ).fetchone()[0]

        rows = conn.execute(
            f"""
            SELECT
                p.style_no, p.as_of_date, p.prob_1d, p.prob_7d, p.expected_days_to_next_surge,
                p.lifecycle_stage, p.wave_count, p.days_since_launch, p.days_since_last_surge,
                p.last_day_qty, p.ma7_qty, p.momentum_3v7, p.refund_rate_7d,
                p.active_shops_last, p.restock_7d, p.top_drivers_json,
                s.product_name, s.supplier_name, s.launch_at, s.first_sale_date, s.last_sale_date,
                s.total_pay_qty, s.total_net_qty, s.peak_day_qty, s.current_stock, s.on_order_qty,
                s.sale_price, s.image_url,
                (SELECT COUNT(*) FROM lifecycle_annotations a WHERE a.style_no = p.style_no) AS annotation_count
            FROM style_predictions p
            JOIN styles s ON s.style_no = p.style_no
            WHERE {where_sql}
            ORDER BY {order_sql}
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        items = []
        for r in rows:
            d = dict(r)
            d["top_drivers"] = json.loads(d.pop("top_drivers_json") or "[]")
            items.append(d)

        return {"total": total, "items": items}
    finally:
        conn.close()


@app.get("/api/styles/{style_no}")
def get_style_detail(style_no: str):
    conn = get_connection()
    try:
        style = conn.execute("SELECT * FROM styles WHERE style_no = ?", (style_no,)).fetchone()
        if not style:
            raise HTTPException(status_code=404, detail=f"未找到款号 {style_no}")

        pred = conn.execute(
            "SELECT * FROM style_predictions WHERE style_no = ?", (style_no,)
        ).fetchone()
        annotations = conn.execute(
            """
            SELECT id, style_no, event_date, event_type, surge_override, note, source, created_at
            FROM lifecycle_annotations
            WHERE style_no = ?
            ORDER BY event_date DESC, id DESC
            """,
            (style_no,),
        ).fetchall()
    finally:
        conn.close()

    scored = score_single_style_series(style_no)
    pred_dict = dict(pred) if pred else None
    if pred_dict:
        pred_dict["top_drivers"] = json.loads(pred_dict.pop("top_drivers_json") or "[]")

    return {
        "style": dict(style),
        "prediction": pred_dict,
        "annotations": [dict(a) for a in annotations],
        "waves": scored["waves"],
        "series": scored["series"],
        "config": scored["config"],
    }


@app.post("/api/annotations")
def create_annotation(payload: AnnotationIn):
    with db_session() as conn:
        exists = conn.execute(
            "SELECT 1 FROM styles WHERE style_no = ?", (payload.style_no,)
        ).fetchone()
        if not exists:
            raise HTTPException(status_code=404, detail=f"款号 {payload.style_no} 不存在")
        cur = conn.execute(
            """
            INSERT INTO lifecycle_annotations (style_no, event_date, event_type, surge_override, note, source)
            VALUES (?, ?, ?, ?, ?, 'manual')
            """,
            (
                payload.style_no,
                payload.event_date,
                payload.event_type,
                payload.surge_override,
                payload.note.strip(),
            ),
        )
        new_id = cur.lastrowid
        row = conn.execute(
            "SELECT * FROM lifecycle_annotations WHERE id = ?", (new_id,)
        ).fetchone()
    return {"status": "ok", "annotation": dict(row)}


@app.delete("/api/annotations/{ann_id}")
def delete_annotation(ann_id: int):
    with db_session() as conn:
        conn.execute("DELETE FROM lifecycle_annotations WHERE id = ?", (ann_id,))
    return {"status": "ok", "deleted_id": ann_id}


@app.get("/api/model/latest")
def get_latest_model():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM model_runs ORDER BY created_at DESC LIMIT 8"
        ).fetchall()
    finally:
        conn.close()

    if not rows:
        return {"latest": None, "history": []}

    latest = rows[0]
    return {
        "latest": {
            "run_id": latest["run_id"],
            "created_at": latest["created_at"],
            "config": json.loads(latest["config_json"]),
            "metrics": json.loads(latest["metrics_json"]),
            "feature_importance": json.loads(latest["feature_importance_json"]),
            "backtest_series": json.loads(latest["backtest_series_json"]),
        },
        "history": [
            {
                "run_id": r["run_id"],
                "created_at": r["created_at"],
                "config": json.loads(r["config_json"]),
                "metrics": {
                    "roc_auc_1d": json.loads(r["metrics_json"])["task_1d"]["roc_auc"],
                    "pr_auc_1d": json.loads(r["metrics_json"])["task_1d"]["pr_auc"],
                    "roc_auc_7d": json.loads(r["metrics_json"])["task_7d"]["roc_auc"],
                    "pr_auc_7d": json.loads(r["metrics_json"])["task_7d"]["pr_auc"],
                    "lift_20_1d": json.loads(r["metrics_json"])["task_1d"]["lift_at_20"],
                },
            }
            for r in rows
        ],
    }


@app.post("/api/model/train")
def trigger_model_train(req: TrainRequest):
    cfg = SurgeConfig(
        target_metric=req.target_metric,
        min_qty=req.min_qty,
        multiplier=req.multiplier,
        baseline_method=req.baseline_method,
        lookback_days=req.lookback_days,
        backtest_days=req.backtest_days,
        min_style_total_qty=req.min_style_total_qty,
    )
    try:
        result = train_and_evaluate(cfg)
        return {"status": "ok", **result}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/fusion/status")
def get_fusion_status():
    conn = get_connection()
    try:
        dy = conn.execute(
            """
            SELECT COUNT(*) AS rows, COUNT(DISTINCT style_no) AS styles,
                   MIN(signal_date) AS min_date, MAX(signal_date) AS max_date
            FROM external_douyin_signals
            """
        ).fetchone()
        mkt = conn.execute(
            """
            SELECT COUNT(*) AS rows, COUNT(DISTINCT category) AS categories,
                   MIN(signal_date) AS min_date, MAX(signal_date) AS max_date
            FROM external_market_macro
            """
        ).fetchone()
        dy_sample = conn.execute(
            "SELECT * FROM external_douyin_signals ORDER BY signal_date DESC LIMIT 5"
        ).fetchall()
        mkt_sample = conn.execute(
            "SELECT * FROM external_market_macro ORDER BY signal_date DESC LIMIT 5"
        ).fetchall()
    finally:
        conn.close()
    return {
        "douyin": dict(dy),
        "market": dict(mkt),
        "douyin_sample": [dict(r) for r in dy_sample],
        "market_sample": [dict(r) for r in mkt_sample],
    }


@app.get("/api/fusion/template/{kind}")
def download_fusion_template(kind: str):
    buf = io.StringIO()
    writer = csv.writer(buf)
    if kind == "douyin":
        writer.writerow(
            ["date", "style_no", "account_name", "impressions", "clicks", "ctr", "add_to_cart", "live_views", "gmv"]
        )
        writer.writerow(["2026-12-10", "25123001", "Lenakids官方旗舰店", 185000, 9200, 0.0497, 1450, 42000, 128500])
        writer.writerow(["2026-12-11", "25123001", "Lenakids官方旗舰店", 260000, 14300, 0.0550, 2380, 68000, 215000])
        filename = "template_douyin_clicks.csv"
    elif kind == "market":
        writer.writerow(
            ["date", "category", "market_index", "search_heat", "category_gmv_index", "temperature_c", "is_holiday"]
        )
        writer.writerow(["2026-12-10", "女童羽绒服/外套", 118.5, 8420, 125.0, 9.5, 0])
        writer.writerow(["2026-12-11", "女童羽绒服/外套", 136.2, 11200, 148.0, 6.0, 1])
        filename = "template_market_macro.csv"
    else:
        raise HTTPException(status_code=400, detail="Unsupported template kind")

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue().encode("utf-8-sig")]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@app.post("/api/fusion/douyin")
async def upload_douyin_csv(file: UploadFile = File(...)):
    raw = await file.read()
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for r in reader:
        d = (r.get("date") or r.get("signal_date") or "").strip()
        s = (r.get("style_no") or "").strip()
        if not d or not s:
            continue
        impr = int(float(r.get("impressions") or 0))
        clicks = int(float(r.get("clicks") or 0))
        ctr = float(r.get("ctr") or (clicks / impr if impr > 0 else 0.0))
        rows.append(
            (
                d,
                s,
                (r.get("account_name") or "default").strip(),
                impr,
                clicks,
                round(ctr, 5),
                int(float(r.get("add_to_cart") or 0)),
                int(float(r.get("live_views") or 0)),
                float(r.get("gmv") or 0),
            )
        )
    if not rows:
        raise HTTPException(status_code=400, detail="CSV 中未解析到有效记录，请确认包含 date 和 style_no 列。")

    with db_session() as conn:
        conn.executemany(
            """
            INSERT INTO external_douyin_signals
                (signal_date, style_no, account_name, impressions, clicks, ctr, add_to_cart, live_views, gmv)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(signal_date, style_no, account_name) DO UPDATE SET
                impressions=excluded.impressions,
                clicks=excluded.clicks,
                ctr=excluded.ctr,
                add_to_cart=excluded.add_to_cart,
                live_views=excluded.live_views,
                gmv=excluded.gmv,
                imported_at=CURRENT_TIMESTAMP
            """,
            rows,
        )
    return {"status": "ok", "rows_imported": len(rows)}


@app.post("/api/fusion/market")
async def upload_market_csv(file: UploadFile = File(...)):
    raw = await file.read()
    text = raw.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows = []
    for r in reader:
        d = (r.get("date") or r.get("signal_date") or "").strip()
        if not d:
            continue
        temp_raw = r.get("temperature_c")
        temp_val = float(temp_raw) if temp_raw not in (None, "") else None
        rows.append(
            (
                d,
                (r.get("category") or "ALL").strip(),
                float(r.get("market_index") or 100.0),
                float(r.get("search_heat") or 0.0),
                float(r.get("category_gmv_index") or 100.0),
                temp_val,
                int(float(r.get("is_holiday") or 0)),
            )
        )
    if not rows:
        raise HTTPException(status_code=400, detail="CSV 中未解析到有效记录，请确认包含 date 列。")

    with db_session() as conn:
        conn.executemany(
            """
            INSERT INTO external_market_macro
                (signal_date, category, market_index, search_heat, category_gmv_index, temperature_c, is_holiday)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(signal_date, category) DO UPDATE SET
                market_index=excluded.market_index,
                search_heat=excluded.search_heat,
                category_gmv_index=excluded.category_gmv_index,
                temperature_c=excluded.temperature_c,
                is_holiday=excluded.is_holiday,
                imported_at=CURRENT_TIMESTAMP
            """,
            rows,
        )
    return {"status": "ok", "rows_imported": len(rows)}


@app.get("/api/export/dataset")
def export_ml_dataset(
    style_no: Optional[str] = Query(default=None),
    limit_rows: int = Query(default=50000, ge=100, le=300000),
):
    cfg = SurgeConfig()
    conn = get_connection()
    try:
        run = conn.execute("SELECT config_json FROM model_runs ORDER BY created_at DESC LIMIT 1").fetchone()
        if run:
            cfg = SurgeConfig(**json.loads(run["config_json"]))
    finally:
        conn.close()

    panel, feature_cols, _ = build_feature_panel(cfg, single_style_no=style_no)
    if panel.empty:
        raise HTTPException(status_code=404, detail="无可导出的数据集。")

    export_cols = [
        "sale_date",
        "style_no",
        "pay_qty",
        "net_qty",
        "refund_qty",
        "pay_amount",
        "active_shops",
        "received_qty",
        "baseline_7d",
        "surge_threshold",
        "is_surge",
        "wave_id",
        "y_1d",
        "y_7d",
        *feature_cols,
    ]
    export_cols = [c for c in export_cols if c in panel.columns]
    out_df = panel[export_cols].tail(limit_rows)
    csv_bytes = out_df.to_csv(index=False).encode("utf-8-sig")
    fname = f"lifecycle_dataset_{style_no or 'all'}.csv"
    return StreamingResponse(
        iter([csv_bytes]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={fname}"},
    )


@app.post("/api/sync/supabase")
async def trigger_supabase_sync(req: SupabaseSyncRequest):
    try:
        res = await sync_from_supabase_readonly(
            email=req.email,
            password=req.password,
            since_date=req.since_date,
        )
        return res
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
