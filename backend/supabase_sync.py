import os
from datetime import datetime
from typing import Any, Dict, Optional

import httpx

from db import db_session

SUPABASE_URL = os.environ.get("OPSPILOT_SUPABASE_URL", "")
SUPABASE_PUBLISHABLE_KEY = os.environ.get("OPSPILOT_SUPABASE_PUBLISHABLE_KEY", "")


async def sync_from_supabase_readonly(
    email: str,
    password: str,
    since_date: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Strictly READ-ONLY incremental sync from OpsPilots Supabase using the user's
    authenticated Supabase session (respects RLS is_ops_internal(auth.uid())).
    Never writes to or modifies any production table.
    """
    started = datetime.now().isoformat(timespec="seconds")
    async with httpx.AsyncClient(timeout=45.0) as client:
        auth_resp = await client.post(
            f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
            headers={
                "apikey": SUPABASE_PUBLISHABLE_KEY,
                "Content-Type": "application/json",
            },
            json={"email": email, "password": password},
        )
        if auth_resp.status_code != 200:
            detail = auth_resp.text[:300]
            raise ValueError(f"Supabase 登录失败（HTTP {auth_resp.status_code}）：{detail}")

        token = auth_resp.json().get("access_token")
        if not token:
            raise ValueError("Supabase 登录成功但未返回 access_token。")

        headers = {
            "apikey": SUPABASE_PUBLISHABLE_KEY,
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }

        if not since_date:
            with db_session() as conn:
                row = conn.execute("SELECT MAX(sale_date) FROM style_daily_sales").fetchone()
                since_date = row[0] if row and row[0] else "2026-11-01"

        # Pull incremental rows from sales_style_daily_summary with pagination
        all_rows = []
        page_size = 1000
        offset = 0
        while offset < 50000:
            params = {
                "select": "summary_date,platform,shop_name,style_no,pay_order_count,pay_sku_count,pay_qty,pay_amount,refund_qty,net_qty",
                "summary_date": f"gte.{since_date}",
                "order": "summary_date.asc,style_no.asc",
                "limit": str(page_size),
                "offset": str(offset),
            }
            resp = await client.get(
                f"{SUPABASE_URL}/rest/v1/sales_style_daily_summary",
                headers=headers,
                params=params,
            )
            if resp.status_code != 200:
                raise ValueError(f"读取 sales_style_daily_summary 失败（HTTP {resp.status_code}）：{resp.text[:300]}")
            batch = resp.json()
            if not batch:
                break
            all_rows.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size

        # Aggregate per (summary_date, style_no) and per summary_date macro
        agg_style: Dict[tuple, Dict[str, Any]] = {}
        agg_macro: Dict[str, Dict[str, Any]] = {}

        for r in all_rows:
            d = r.get("summary_date")
            s = (r.get("style_no") or "").strip()
            if not d or not s:
                continue
            pq = int(float(r.get("pay_qty") or 0))
            nq = int(float(r.get("net_qty") or 0))
            rq = int(float(r.get("refund_qty") or 0))
            pa = float(r.get("pay_amount") or 0)
            oc = int(r.get("pay_order_count") or 0)
            sc = int(r.get("pay_sku_count") or 0)
            sh = (r.get("shop_name") or "").strip()
            is_dy = r.get("platform") == "头条放心购"

            key = (d, s)
            if key not in agg_style:
                agg_style[key] = {
                    "pq": 0, "nq": 0, "rq": 0, "pa": 0.0,
                    "oc": 0, "sc": 0, "shops": set(), "dq": 0,
                }
            st = agg_style[key]
            st["pq"] += pq
            st["nq"] += nq
            st["rq"] += rq
            st["pa"] += pa
            st["oc"] += oc
            st["sc"] += sc
            if sh:
                st["shops"].add(sh)
            if is_dy:
                st["dq"] += pq

            if d not in agg_macro:
                agg_macro[d] = {
                    "pq": 0, "nq": 0, "rq": 0, "pa": 0.0,
                    "styles": set(), "shops": set(), "dq": 0,
                }
            mc = agg_macro[d]
            mc["pq"] += pq
            mc["nq"] += nq
            mc["rq"] += rq
            mc["pa"] += pa
            mc["styles"].add(s)
            if sh:
                mc["shops"].add(sh)
            if is_dy:
                mc["dq"] += pq

        with db_session() as conn:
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
                    (d, s, v["pq"], v["nq"], v["rq"], round(v["pa"], 2), v["oc"], v["sc"], len(v["shops"]), v["dq"])
                    for (d, s), v in agg_style.items()
                ],
            )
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
                    (d, v["pq"], v["nq"], v["rq"], round(v["pa"], 2), len(v["styles"]), len(v["shops"]), v["dq"])
                    for d, v in agg_macro.items()
                ],
            )
            # Refresh style summary dates & totals for touched styles
            touched_styles = list({s for (_, s) in agg_style.keys()})
            for s in touched_styles:
                conn.execute(
                    """
                    INSERT INTO styles (style_no, product_name, first_sale_date, last_sale_date, active_days,
                                        total_pay_qty, total_net_qty, total_refund_qty, total_pay_amount, peak_day_qty)
                    SELECT
                        style_no, style_no, MIN(sale_date), MAX(sale_date), COUNT(*),
                        SUM(pay_qty), SUM(net_qty), SUM(refund_qty), SUM(pay_amount), MAX(pay_qty)
                    FROM style_daily_sales WHERE style_no = ?
                    GROUP BY style_no
                    ON CONFLICT(style_no) DO UPDATE SET
                        last_sale_date=excluded.last_sale_date,
                        active_days=excluded.active_days,
                        total_pay_qty=excluded.total_pay_qty,
                        total_net_qty=excluded.total_net_qty,
                        total_refund_qty=excluded.total_refund_qty,
                        total_pay_amount=excluded.total_pay_amount,
                        peak_day_qty=excluded.peak_day_qty,
                        updated_at=CURRENT_TIMESTAMP
                    """,
                    (s,),
                )

            max_date = conn.execute("SELECT MAX(sale_date) FROM style_daily_sales").fetchone()[0]
            finished = datetime.now().isoformat(timespec="seconds")
            conn.execute(
                """
                INSERT INTO sync_logs (source, started_at, finished_at, rows_upserted, max_date, status, message)
                VALUES ('supabase_auth_incremental', ?, ?, ?, ?, 'success', ?)
                """,
                (
                    started,
                    finished,
                    len(agg_style),
                    max_date,
                    f"从 OpsPilots 只读增量拉取 >= {since_date}：原始 {len(all_rows)} 行，归并更新 {len(agg_style)} 条款式日销",
                ),
            )

    return {
        "status": "success",
        "since_date": since_date,
        "raw_rows_fetched": len(all_rows),
        "style_day_rows_upserted": len(agg_style),
        "days_updated": len(agg_macro),
        "latest_date": max_date,
    }
