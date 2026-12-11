import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path

from db import db_session, init_db

STEPS_DIR = Path(os.environ.get("OPSPILOT_SEED_DIR", "./data/seed_extracts"))


def parse_mcp_sql_output(step_num: int):
    path = STEPS_DIR / str(step_num) / "output.txt"
    raw = path.read_text(encoding="utf-8")
    outer = json.loads(raw)
    text = outer["result"]
    match = re.search(
        r"<untrusted-data-[^>]+>\s*(\[\s*\{.*?\}\s*\]|\[\s*\])\s*</untrusted-data-[^>]+>",
        text,
        re.S,
    )
    if not match:
        raise ValueError(f"Could not extract JSON payload from step {step_num}")
    return json.loads(match.group(1))


def seed_all():
    init_db()
    started = datetime.now().isoformat(timespec="seconds")

    macro_rows = parse_mcp_sql_output(52)
    style_rows = parse_mcp_sql_output(53)
    promo_rows = parse_mcp_sql_output(54)
    restock_rows = parse_mcp_sql_output(68)

    sales_rows = []
    for step_num in (57, 58, 59, 60, 61):
        chunk = parse_mcp_sql_output(step_num)
        sales_rows.extend(chunk)

    print(
        f"Loaded extracts: macro={len(macro_rows)}, styles={len(style_rows)}, "
        f"sales={len(sales_rows)}, restocks={len(restock_rows)}, promos={len(promo_rows)}"
    )

    with db_session() as conn:
        conn.executemany(
            """
            INSERT INTO warehouse_daily_macro
                (sale_date, pay_qty, net_qty, refund_qty, pay_amount, active_styles, active_shops, douyin_qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(sale_date) DO UPDATE SET
                pay_qty=excluded.pay_qty,
                net_qty=excluded.net_qty,
                refund_qty=excluded.refund_qty,
                pay_amount=excluded.pay_amount,
                active_styles=excluded.active_styles,
                active_shops=excluded.active_shops,
                douyin_qty=excluded.douyin_qty
            """,
            [
                (
                    r["d"],
                    int(float(r.get("pay_qty") or 0)),
                    int(float(r.get("net_qty") or 0)),
                    int(float(r.get("refund_qty") or 0)),
                    float(r.get("pay_amount") or 0),
                    int(r.get("active_styles") or 0),
                    int(r.get("active_shops") or 0),
                    int(float(r.get("douyin_qty") or 0)),
                )
                for r in macro_rows
            ],
        )

        conn.executemany(
            """
            INSERT INTO styles (
                style_no, product_name, supplier_name, category, launch_at, first_arrival_date,
                first_sale_date, last_sale_date, active_days, total_pay_qty, total_net_qty,
                total_refund_qty, total_pay_amount, peak_day_qty, sku_count, shipped_qty,
                preship_refund_qty, postship_refund_qty, purchased_qty, current_stock,
                on_order_qty, sale_price, cost_price, image_url, updated_at
            ) VALUES (
                ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?, CURRENT_TIMESTAMP
            )
            ON CONFLICT(style_no) DO UPDATE SET
                product_name=excluded.product_name,
                supplier_name=excluded.supplier_name,
                category=excluded.category,
                launch_at=excluded.launch_at,
                first_arrival_date=excluded.first_arrival_date,
                first_sale_date=excluded.first_sale_date,
                last_sale_date=excluded.last_sale_date,
                active_days=excluded.active_days,
                total_pay_qty=excluded.total_pay_qty,
                total_net_qty=excluded.total_net_qty,
                total_refund_qty=excluded.total_refund_qty,
                total_pay_amount=excluded.total_pay_amount,
                peak_day_qty=excluded.peak_day_qty,
                sku_count=excluded.sku_count,
                shipped_qty=excluded.shipped_qty,
                preship_refund_qty=excluded.preship_refund_qty,
                postship_refund_qty=excluded.postship_refund_qty,
                purchased_qty=excluded.purchased_qty,
                current_stock=excluded.current_stock,
                on_order_qty=excluded.on_order_qty,
                sale_price=excluded.sale_price,
                cost_price=excluded.cost_price,
                image_url=excluded.image_url,
                updated_at=CURRENT_TIMESTAMP
            """,
            [
                (
                    r["style_no"],
                    r.get("product_name") or r["style_no"],
                    r.get("supplier_name") or "未知供应商",
                    r.get("category") or "",
                    r.get("launch_at"),
                    r.get("first_arrival_date"),
                    r.get("first_sale_date"),
                    r.get("last_sale_date"),
                    int(r.get("active_days") or 0),
                    int(float(r.get("total_pay_qty") or 0)),
                    int(float(r.get("total_net_qty") or 0)),
                    int(float(r.get("total_refund_qty") or 0)),
                    float(r.get("total_pay_amount") or 0),
                    int(float(r.get("peak_day_qty") or 0)),
                    int(r.get("sku_count") or 0),
                    int(float(r.get("shipped_qty") or 0)),
                    int(float(r.get("preship_refund_qty") or 0)),
                    int(float(r.get("postship_refund_qty") or 0)),
                    int(float(r.get("purchased_qty") or 0)),
                    int(float(r.get("current_stock") or 0)),
                    int(float(r.get("on_order_qty") or 0)),
                    float(r.get("sale_price") or 0),
                    float(r.get("cost_price") or 0),
                    r.get("image_url") or "",
                )
                for r in style_rows
            ],
        )

        conn.executemany(
            """
            INSERT INTO style_daily_sales
                (sale_date, style_no, pay_qty, net_qty, refund_qty, pay_amount,
                 pay_order_count, pay_sku_count, active_shops, douyin_qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(sale_date, style_no) DO UPDATE SET
                pay_qty=excluded.pay_qty,
                net_qty=excluded.net_qty,
                refund_qty=excluded.refund_qty,
                pay_amount=excluded.pay_amount,
                pay_order_count=excluded.pay_order_count,
                pay_sku_count=excluded.pay_sku_count,
                active_shops=excluded.active_shops,
                douyin_qty=excluded.douyin_qty
            """,
            [
                (
                    r["d"],
                    r["s"],
                    int(float(r.get("pq") or 0)),
                    int(float(r.get("nq") or 0)),
                    int(float(r.get("rq") or 0)),
                    float(r.get("pa") or 0),
                    int(r.get("oc") or 0),
                    int(r.get("sc") or 0),
                    int(r.get("sh") or 0),
                    int(float(r.get("dq") or 0)),
                )
                for r in sales_rows
            ],
        )

        conn.executemany(
            """
            INSERT INTO style_daily_restocks (receipt_date, style_no, received_qty, batches)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(receipt_date, style_no) DO UPDATE SET
                received_qty=excluded.received_qty,
                batches=excluded.batches
            """,
            [
                (
                    r["d"],
                    r["s"],
                    int(float(r.get("rq") or 0)),
                    int(r.get("batches") or 1),
                )
                for r in restock_rows
            ],
        )

        # Seed existing ops_forecast_promo_days as initial reference annotations (idempotent)
        existing_promo = conn.execute(
            "SELECT COUNT(*) FROM lifecycle_annotations WHERE source = 'opspilot_promo'"
        ).fetchone()[0]
        if existing_promo == 0 and promo_rows:
            conn.executemany(
                """
                INSERT INTO lifecycle_annotations (style_no, event_date, event_type, surge_override, note, source)
                VALUES (?, ?, '历史大促/爆破日', NULL, ?, 'opspilot_promo')
                """,
                [
                    (
                        r["style_no"],
                        r["promo_date"],
                        f"OpsPilot 自动识别活动日（当日 {r.get('detected_qty')} 件 vs 基线 {r.get('baseline_qty')} 件）",
                    )
                    for r in promo_rows
                ],
            )

        max_date = conn.execute("SELECT MAX(sale_date) FROM style_daily_sales").fetchone()[0]
        finished = datetime.now().isoformat(timespec="seconds")
        conn.execute(
            """
            INSERT INTO sync_logs (source, started_at, finished_at, rows_upserted, max_date, status, message)
            VALUES ('opspilots_initial_seed', ?, ?, ?, ?, 'success', ?)
            """,
            (
                started,
                finished,
                len(sales_rows),
                max_date,
                f"同步 {len(style_rows)} 款、{len(sales_rows)} 条日销、{len(restock_rows)} 条入库到货、{len(macro_rows)} 天大盘仓汇总",
            ),
        )

    print(f"SQLite feature store seeded successfully! Latest sale_date: {max_date}")


if __name__ == "__main__":
    seed_all()
