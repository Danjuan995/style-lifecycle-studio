import sqlite3
import os
from pathlib import Path
from contextlib import contextmanager

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "lifecycle.db"
MODEL_DIR = DATA_DIR / "models"


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_DIR.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    ensure_dirs()
    conn = sqlite3.connect(str(DB_PATH), timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS styles (
    style_no TEXT PRIMARY KEY,
    product_name TEXT NOT NULL DEFAULT '',
    supplier_name TEXT NOT NULL DEFAULT '未知供应商',
    category TEXT NOT NULL DEFAULT '',
    launch_at TEXT,
    first_arrival_date TEXT,
    first_sale_date TEXT,
    last_sale_date TEXT,
    active_days INTEGER NOT NULL DEFAULT 0,
    total_pay_qty INTEGER NOT NULL DEFAULT 0,
    total_net_qty INTEGER NOT NULL DEFAULT 0,
    total_refund_qty INTEGER NOT NULL DEFAULT 0,
    total_pay_amount REAL NOT NULL DEFAULT 0,
    peak_day_qty INTEGER NOT NULL DEFAULT 0,
    sku_count INTEGER NOT NULL DEFAULT 0,
    shipped_qty INTEGER NOT NULL DEFAULT 0,
    preship_refund_qty INTEGER NOT NULL DEFAULT 0,
    postship_refund_qty INTEGER NOT NULL DEFAULT 0,
    purchased_qty INTEGER NOT NULL DEFAULT 0,
    current_stock INTEGER NOT NULL DEFAULT 0,
    on_order_qty INTEGER NOT NULL DEFAULT 0,
    sale_price REAL NOT NULL DEFAULT 0,
    cost_price REAL NOT NULL DEFAULT 0,
    image_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS style_daily_sales (
    sale_date TEXT NOT NULL,
    style_no TEXT NOT NULL,
    pay_qty INTEGER NOT NULL DEFAULT 0,
    net_qty INTEGER NOT NULL DEFAULT 0,
    refund_qty INTEGER NOT NULL DEFAULT 0,
    pay_amount REAL NOT NULL DEFAULT 0,
    pay_order_count INTEGER NOT NULL DEFAULT 0,
    pay_sku_count INTEGER NOT NULL DEFAULT 0,
    active_shops INTEGER NOT NULL DEFAULT 0,
    douyin_qty INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (sale_date, style_no)
);

CREATE INDEX IF NOT EXISTS idx_style_daily_sales_style_date
    ON style_daily_sales (style_no, sale_date);
CREATE INDEX IF NOT EXISTS idx_style_daily_sales_date
    ON style_daily_sales (sale_date);

CREATE TABLE IF NOT EXISTS warehouse_daily_macro (
    sale_date TEXT PRIMARY KEY,
    pay_qty INTEGER NOT NULL DEFAULT 0,
    net_qty INTEGER NOT NULL DEFAULT 0,
    refund_qty INTEGER NOT NULL DEFAULT 0,
    pay_amount REAL NOT NULL DEFAULT 0,
    active_styles INTEGER NOT NULL DEFAULT 0,
    active_shops INTEGER NOT NULL DEFAULT 0,
    douyin_qty INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS style_daily_restocks (
    receipt_date TEXT NOT NULL,
    style_no TEXT NOT NULL,
    received_qty INTEGER NOT NULL DEFAULT 0,
    batches INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (receipt_date, style_no)
);

CREATE INDEX IF NOT EXISTS idx_style_daily_restocks_style_date
    ON style_daily_restocks (style_no, receipt_date);

CREATE TABLE IF NOT EXISTS lifecycle_annotations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    style_no TEXT NOT NULL,
    event_date TEXT NOT NULL,
    event_type TEXT NOT NULL,
    surge_override INTEGER,
    note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_annotations_style_date
    ON lifecycle_annotations (style_no, event_date);

CREATE TABLE IF NOT EXISTS external_douyin_signals (
    signal_date TEXT NOT NULL,
    style_no TEXT NOT NULL,
    account_name TEXT NOT NULL DEFAULT 'default',
    impressions INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    ctr REAL NOT NULL DEFAULT 0,
    add_to_cart INTEGER NOT NULL DEFAULT 0,
    live_views INTEGER NOT NULL DEFAULT 0,
    gmv REAL NOT NULL DEFAULT 0,
    imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (signal_date, style_no, account_name)
);

CREATE INDEX IF NOT EXISTS idx_douyin_style_date
    ON external_douyin_signals (style_no, signal_date);

CREATE TABLE IF NOT EXISTS external_market_macro (
    signal_date TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'ALL',
    market_index REAL NOT NULL DEFAULT 100,
    search_heat REAL NOT NULL DEFAULT 0,
    category_gmv_index REAL NOT NULL DEFAULT 100,
    temperature_c REAL,
    is_holiday INTEGER NOT NULL DEFAULT 0,
    imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (signal_date, category)
);

CREATE TABLE IF NOT EXISTS model_runs (
    run_id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    config_json TEXT NOT NULL,
    metrics_json TEXT NOT NULL,
    feature_importance_json TEXT NOT NULL,
    backtest_series_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'completed'
);

CREATE TABLE IF NOT EXISTS style_predictions (
    style_no TEXT PRIMARY KEY,
    as_of_date TEXT NOT NULL,
    prob_1d REAL NOT NULL DEFAULT 0,
    prob_7d REAL NOT NULL DEFAULT 0,
    expected_days_to_next_surge REAL,
    lifecycle_stage TEXT NOT NULL DEFAULT '稳态长尾',
    wave_count INTEGER NOT NULL DEFAULT 0,
    days_since_launch INTEGER NOT NULL DEFAULT 0,
    days_since_last_surge INTEGER,
    last_day_qty INTEGER NOT NULL DEFAULT 0,
    ma7_qty REAL NOT NULL DEFAULT 0,
    momentum_3v7 REAL NOT NULL DEFAULT 0,
    refund_rate_7d REAL NOT NULL DEFAULT 0,
    active_shops_last INTEGER NOT NULL DEFAULT 0,
    restock_7d INTEGER NOT NULL DEFAULT 0,
    top_drivers_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_style_predictions_prob1d
    ON style_predictions (prob_1d DESC);
CREATE INDEX IF NOT EXISTS idx_style_predictions_prob7d
    ON style_predictions (prob_7d DESC);

CREATE TABLE IF NOT EXISTS sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    started_at TEXT NOT NULL,
    finished_at TEXT NOT NULL,
    rows_upserted INTEGER NOT NULL DEFAULT 0,
    max_date TEXT,
    status TEXT NOT NULL DEFAULT 'success',
    message TEXT NOT NULL DEFAULT ''
);
"""


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(SCHEMA_SQL)
