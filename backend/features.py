import json
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from db import get_connection


@dataclass
class SurgeConfig:
    target_metric: str = "pay_qty"        # "pay_qty" or "net_qty"
    min_qty: int = 50                     # absolute floor for a surge day
    multiplier: float = 2.5               # relative multiplier vs prior 7d baseline
    baseline_method: str = "median"       # "median" or "mean"
    lookback_days: int = 7                # baseline lookback window
    backtest_days: int = 45               # chronological holdout window in days
    min_style_total_qty: int = 100        # minimum cumulative style qty to enter training

    def to_dict(self) -> Dict:
        return asdict(self)


BASE_FEATURES: List[str] = [
    "log1p_qty_t",
    "log1p_net_qty_t",
    "log1p_qty_lag1",
    "log1p_qty_lag2",
    "log1p_qty_lag3",
    "log1p_ma3",
    "log1p_ma7",
    "log1p_ma14",
    "log1p_ma30",
    "ratio_t_vs_ma7",
    "momentum_3v7",
    "momentum_7v30",
    "trend_slope_3d",
    "cv7",
    "nonzero_days_7d",
    "nonzero_days_14d",
    "days_since_launch",
    "log1p_cum_qty",
    "log1p_peak_qty",
    "ratio_ma7_to_peak",
    "wave_count_so_far",
    "surge_days_30d",
    "days_since_last_surge",
    "has_ever_surged",
    "is_surging_today",
    "is_surging_yesterday",
    "active_shops_t",
    "shops_delta_vs_ma7",
    "pay_sku_count_t",
    "douyin_share_t",
    "unit_price_t",
    "price_ratio_vs_ma14",
    "refund_rate_t",
    "refund_rate_7d",
    "net_ratio_7d",
    "log1p_restock_today",
    "log1p_restock_3d",
    "log1p_restock_7d",
    "log1p_restock_14d",
    "days_since_last_restock",
    "dow",
    "dom",
    "month",
    "is_weekend",
    "log1p_wh_qty_t",
    "wh_momentum_3v7",
    "style_share_of_wh_t",
]

DOUYIN_FEATURES: List[str] = [
    "log1p_dy_impressions",
    "log1p_dy_clicks",
    "dy_ctr",
    "log1p_dy_add_to_cart",
    "log1p_dy_live_views",
    "dy_clicks_momentum",
]

MARKET_FEATURES: List[str] = [
    "mkt_index",
    "mkt_search_heat",
    "mkt_gmv_index",
    "mkt_temp_c",
    "mkt_is_holiday",
]

FEATURE_LABELS_ZH: Dict[str, str] = {
    "log1p_qty_t": "当日支付件数",
    "log1p_net_qty_t": "当日净销件数",
    "log1p_qty_lag1": "昨日支付件数",
    "log1p_qty_lag2": "前日支付件数",
    "log1p_qty_lag3": "3日前支付件数",
    "log1p_ma3": "近3日均销",
    "log1p_ma7": "近7日均销",
    "log1p_ma14": "近14日均销",
    "log1p_ma30": "近30日均销",
    "ratio_t_vs_ma7": "当日/7日均销比",
    "momentum_3v7": "3日vs7日加速动量",
    "momentum_7v30": "7日vs30日趋势",
    "trend_slope_3d": "3日斜率变化",
    "cv7": "近7日销量波动率",
    "nonzero_days_7d": "近7日动销天数",
    "nonzero_days_14d": "近14日动销天数",
    "days_since_launch": "款龄(上新天数)",
    "log1p_cum_qty": "累计销量规模",
    "log1p_peak_qty": "历史单日峰值",
    "ratio_ma7_to_peak": "当前均销/历史峰值比",
    "wave_count_so_far": "历史起量波次数",
    "surge_days_30d": "近30日起量天数",
    "days_since_last_surge": "距上次起量天数",
    "has_ever_surged": "是否曾起量",
    "is_surging_today": "当日是否处于起量态",
    "is_surging_yesterday": "昨日是否处于起量态",
    "active_shops_t": "当日动销店铺数",
    "shops_delta_vs_ma7": "动销店铺扩散增量",
    "pay_sku_count_t": "当日动销SKU数",
    "douyin_share_t": "抖音渠道占比",
    "unit_price_t": "当日成交均价",
    "price_ratio_vs_ma14": "价格折扣系数(vs14日)",
    "refund_rate_t": "当日退款率",
    "refund_rate_7d": "近7日退款率",
    "net_ratio_7d": "近7日净销留存率",
    "log1p_restock_today": "当日大货入库量",
    "log1p_restock_3d": "近3日大货入库量",
    "log1p_restock_7d": "近7日大货入库量",
    "log1p_restock_14d": "近14日大货入库量",
    "days_since_last_restock": "距上次到仓天数",
    "dow": "星期周期",
    "dom": "月中日期",
    "month": "月份季节性",
    "is_weekend": "是否周末",
    "log1p_wh_qty_t": "本仓当日大盘总销量",
    "wh_momentum_3v7": "本仓大盘3v7势能",
    "style_share_of_wh_t": "本款占仓库大盘份额",
    "log1p_dy_impressions": "抖音曝光量(外部)",
    "log1p_dy_clicks": "抖音点击量(外部)",
    "dy_ctr": "抖音点击率CTR(外部)",
    "log1p_dy_add_to_cart": "抖音加购数(外部)",
    "log1p_dy_live_views": "抖音直播间观看(外部)",
    "dy_clicks_momentum": "抖音点击加速动量(外部)",
    "mkt_index": "行业大盘指数(外部)",
    "mkt_search_heat": "类目搜索热度(外部)",
    "mkt_gmv_index": "类目GMV指数(外部)",
    "mkt_temp_c": "气温/换季因子(外部)",
    "mkt_is_holiday": "大促/节假日标记(外部)",
}


def classify_lifecycle_stage(
    days_since_launch: int,
    wave_count: int,
    days_since_last_surge: Optional[int],
    is_surging_today: int,
    ma7: float,
    momentum_3v7: float,
    ratio_ma7_to_peak: float,
    restock_7d: float,
    shops_delta: float,
    prob_7d: float = 0.0,
) -> str:
    if days_since_launch <= 7 and wave_count == 0:
        return "新品测款"
    if days_since_launch <= 14 and wave_count == 1 and (
        is_surging_today == 1 or (days_since_last_surge is not None and days_since_last_surge <= 3)
    ):
        return "首发爆发"
    if wave_count >= 2 and (
        is_surging_today == 1 or (days_since_last_surge is not None and days_since_last_surge <= 5)
    ):
        return "多波起量"
    if is_surging_today == 1:
        return "首发爆发" if wave_count <= 1 else "多波起量"
    if (
        days_since_launch > 7
        and ma7 >= 3
        and (momentum_3v7 >= 1.3 or restock_7d >= 50 or shops_delta >= 1.5 or prob_7d >= 0.42)
    ):
        return "二波蓄势"
    if ma7 < 5 and (
        days_since_last_surge is None or days_since_last_surge > 21 or ratio_ma7_to_peak < 0.04
    ):
        return "衰退清尾"
    return "稳态长尾"


def build_feature_panel(
    config: SurgeConfig,
    single_style_no: Optional[str] = None,
) -> Tuple[pd.DataFrame, List[str], Dict[str, bool]]:
    """
    Constructs a continuous daily style lifecycle panel strictly without future leakage.
    Returns (panel_df, active_feature_cols, external_flags).
    """
    conn = get_connection()
    try:
        if single_style_no:
            styles_df = pd.read_sql_query(
                "SELECT style_no, launch_at, first_sale_date, last_sale_date, total_pay_qty, category "
                "FROM styles WHERE style_no = ?",
                conn,
                params=(single_style_no,),
            )
            sales_df = pd.read_sql_query(
                "SELECT sale_date, style_no, pay_qty, net_qty, refund_qty, pay_amount, "
                "pay_order_count, pay_sku_count, active_shops, douyin_qty "
                "FROM style_daily_sales WHERE style_no = ? ORDER BY sale_date",
                conn,
                params=(single_style_no,),
            )
            restocks_df = pd.read_sql_query(
                "SELECT receipt_date AS sale_date, style_no, received_qty "
                "FROM style_daily_restocks WHERE style_no = ?",
                conn,
                params=(single_style_no,),
            )
            ann_df = pd.read_sql_query(
                "SELECT style_no, event_date AS sale_date, surge_override "
                "FROM lifecycle_annotations WHERE style_no = ? AND surge_override IS NOT NULL",
                conn,
                params=(single_style_no,),
            )
            douyin_df = pd.read_sql_query(
                "SELECT signal_date AS sale_date, style_no, "
                "SUM(impressions) AS dy_impressions, SUM(clicks) AS dy_clicks, "
                "AVG(ctr) AS dy_ctr, SUM(add_to_cart) AS dy_add_to_cart, SUM(live_views) AS dy_live_views "
                "FROM external_douyin_signals WHERE style_no = ? GROUP BY signal_date, style_no",
                conn,
                params=(single_style_no,),
            )
        else:
            styles_df = pd.read_sql_query(
                """
                SELECT style_no, launch_at, first_sale_date, last_sale_date, total_pay_qty, category
                FROM styles
                WHERE total_pay_qty >= ? OR last_sale_date >= date((SELECT MAX(sale_date) FROM style_daily_sales), '-60 day')
                """,
                conn,
                params=(config.min_style_total_qty,),
            )
            sales_df = pd.read_sql_query(
                """
                SELECT s.sale_date, s.style_no, s.pay_qty, s.net_qty, s.refund_qty, s.pay_amount,
                       s.pay_order_count, s.pay_sku_count, s.active_shops, s.douyin_qty
                FROM style_daily_sales s
                INNER JOIN styles st ON st.style_no = s.style_no
                WHERE st.total_pay_qty >= ?
                   OR st.last_sale_date >= date((SELECT MAX(sale_date) FROM style_daily_sales), '-60 day')
                """,
                conn,
                params=(config.min_style_total_qty,),
            )
            restocks_df = pd.read_sql_query(
                "SELECT receipt_date AS sale_date, style_no, received_qty FROM style_daily_restocks",
                conn,
            )
            ann_df = pd.read_sql_query(
                "SELECT style_no, event_date AS sale_date, surge_override "
                "FROM lifecycle_annotations WHERE surge_override IS NOT NULL",
                conn,
            )
            douyin_df = pd.read_sql_query(
                "SELECT signal_date AS sale_date, style_no, "
                "SUM(impressions) AS dy_impressions, SUM(clicks) AS dy_clicks, "
                "AVG(ctr) AS dy_ctr, SUM(add_to_cart) AS dy_add_to_cart, SUM(live_views) AS dy_live_views "
                "FROM external_douyin_signals GROUP BY signal_date, style_no",
                conn,
            )

        macro_df = pd.read_sql_query(
            "SELECT sale_date, pay_qty AS wh_qty_t FROM warehouse_daily_macro ORDER BY sale_date",
            conn,
        )
        market_df = pd.read_sql_query(
            "SELECT signal_date AS sale_date, AVG(market_index) AS mkt_index, "
            "AVG(search_heat) AS mkt_search_heat, AVG(category_gmv_index) AS mkt_gmv_index, "
            "AVG(COALESCE(temperature_c, 20.0)) AS mkt_temp_c, MAX(is_holiday) AS mkt_is_holiday "
            "FROM external_market_macro GROUP BY signal_date",
            conn,
        )
    finally:
        conn.close()

    if sales_df.empty or styles_df.empty:
        return pd.DataFrame(), list(BASE_FEATURES), {"douyin": False, "market": False}

    global_max_date = pd.to_datetime(macro_df["sale_date"].max())
    recent_cutoff = global_max_date - pd.Timedelta(days=75)

    # Build continuous daily index per style from first_sale_date to end_date
    styles_df["first_dt"] = pd.to_datetime(styles_df["first_sale_date"])
    styles_df["last_dt"] = pd.to_datetime(styles_df["last_sale_date"])
    styles_df["launch_dt"] = pd.to_datetime(styles_df["launch_at"], errors="coerce").fillna(
        styles_df["first_dt"]
    )
    # Active recent styles extend to global_max_date so they can be scored live today;
    # older inactive styles extend 21 days past their last sale to capture decline phase.
    styles_df["end_dt"] = np.where(
        styles_df["last_dt"] >= recent_cutoff,
        global_max_date,
        (styles_df["last_dt"] + pd.Timedelta(days=21)).clip(upper=global_max_date),
    )
    styles_df["end_dt"] = pd.to_datetime(styles_df["end_dt"])

    # Fast vectorized date expansion via numpy repeat
    span_days = (styles_df["end_dt"] - styles_df["first_dt"]).dt.days.clip(lower=0) + 1
    total_rows = int(span_days.sum())
    style_arr = np.repeat(styles_df["style_no"].values, span_days.values)
    launch_arr = np.repeat(styles_df["launch_dt"].values, span_days.values)
    first_arr = np.repeat(styles_df["first_dt"].values, span_days.values)

    # Offsets 0..span-1 within each style
    offsets = np.arange(total_rows, dtype=np.int64) - np.repeat(
        np.cumsum(span_days.values) - span_days.values, span_days.values
    )
    date_arr = first_arr + pd.to_timedelta(offsets, unit="D")

    panel = pd.DataFrame(
        {
            "style_no": style_arr,
            "dt": pd.to_datetime(date_arr),
            "launch_dt": pd.to_datetime(launch_arr),
        }
    )
    panel["sale_date"] = panel["dt"].dt.strftime("%Y-%m-%d")

    # Merge sales
    sales_df["sale_date"] = sales_df["sale_date"].astype(str)
    panel = panel.merge(sales_df, on=["style_no", "sale_date"], how="left")
    num_zero_cols = [
        "pay_qty",
        "net_qty",
        "refund_qty",
        "pay_amount",
        "pay_order_count",
        "pay_sku_count",
        "active_shops",
        "douyin_qty",
    ]
    for col in num_zero_cols:
        panel[col] = panel[col].fillna(0.0).astype(np.float32)

    # Merge restocks
    if not restocks_df.empty:
        restocks_df["sale_date"] = restocks_df["sale_date"].astype(str)
        panel = panel.merge(restocks_df, on=["style_no", "sale_date"], how="left")
        panel["received_qty"] = panel["received_qty"].fillna(0.0).astype(np.float32)
    else:
        panel["received_qty"] = np.float32(0.0)

    # Merge warehouse macro
    macro_df = macro_df.sort_values("sale_date").copy()
    macro_df["wh_qty_t"] = macro_df["wh_qty_t"].astype(np.float32)
    wh_ma3 = macro_df["wh_qty_t"].rolling(3, min_periods=1).mean()
    wh_ma7 = macro_df["wh_qty_t"].rolling(7, min_periods=1).mean()
    macro_df["wh_momentum_3v7"] = ((wh_ma3 + 1.0) / (wh_ma7 + 1.0)).astype(np.float32)
    panel = panel.merge(
        macro_df[["sale_date", "wh_qty_t", "wh_momentum_3v7"]], on="sale_date", how="left"
    )
    panel["wh_qty_t"] = panel["wh_qty_t"].fillna(0.0).astype(np.float32)
    panel["wh_momentum_3v7"] = panel["wh_momentum_3v7"].fillna(1.0).astype(np.float32)

    # Merge external Douyin signals if present
    has_douyin = not douyin_df.empty
    if has_douyin:
        panel = panel.merge(douyin_df, on=["style_no", "sale_date"], how="left")
        for c in ("dy_impressions", "dy_clicks", "dy_ctr", "dy_add_to_cart", "dy_live_views"):
            panel[c] = panel[c].fillna(0.0).astype(np.float32)
    else:
        for c in ("dy_impressions", "dy_clicks", "dy_ctr", "dy_add_to_cart", "dy_live_views"):
            panel[c] = np.float32(0.0)

    # Merge external Market macro if present
    has_market = not market_df.empty
    if has_market:
        panel = panel.merge(market_df, on="sale_date", how="left")
        panel["mkt_index"] = panel["mkt_index"].fillna(100.0).astype(np.float32)
        panel["mkt_search_heat"] = panel["mkt_search_heat"].fillna(0.0).astype(np.float32)
        panel["mkt_gmv_index"] = panel["mkt_gmv_index"].fillna(100.0).astype(np.float32)
        panel["mkt_temp_c"] = panel["mkt_temp_c"].fillna(20.0).astype(np.float32)
        panel["mkt_is_holiday"] = panel["mkt_is_holiday"].fillna(0.0).astype(np.float32)
    else:
        panel["mkt_index"] = np.float32(100.0)
        panel["mkt_search_heat"] = np.float32(0.0)
        panel["mkt_gmv_index"] = np.float32(100.0)
        panel["mkt_temp_c"] = np.float32(20.0)
        panel["mkt_is_holiday"] = np.float32(0.0)

    # Target quantity column
    qty_col = "net_qty" if config.target_metric == "net_qty" else "pay_qty"
    panel["target_qty"] = panel[qty_col].clip(lower=0.0).astype(np.float32)

    panel = panel.sort_values(["style_no", "dt"]).reset_index(drop=True)
    g = panel.groupby("style_no", sort=False)

    # Prior baseline for surge detection (strictly shifted by 1 day!)
    shifted_qty = g["target_qty"].shift(1)
    if config.baseline_method == "mean":
        baseline = (
            shifted_qty.groupby(panel["style_no"], sort=False)
            .rolling(config.lookback_days, min_periods=1)
            .mean()
            .reset_index(level=0, drop=True)
        )
    else:
        baseline = (
            shifted_qty.groupby(panel["style_no"], sort=False)
            .rolling(config.lookback_days, min_periods=1)
            .median()
            .reset_index(level=0, drop=True)
        )
    panel["baseline_7d"] = baseline.fillna(0.0).astype(np.float32)
    panel["surge_threshold"] = np.maximum(
        float(config.min_qty), panel["baseline_7d"] * float(config.multiplier)
    ).astype(np.float32)
    panel["is_surge"] = (panel["target_qty"] >= panel["surge_threshold"]).astype(np.int8)

    # Apply manual surge overrides
    if not ann_df.empty:
        ann_dedup = ann_df.drop_duplicates(subset=["style_no", "sale_date"], keep="last")
        panel = panel.merge(ann_dedup, on=["style_no", "sale_date"], how="left")
        override_mask = panel["surge_override"].notna()
        panel.loc[override_mask, "is_surge"] = panel.loc[override_mask, "surge_override"].astype(np.int8)
        panel = panel.drop(columns=["surge_override"])

    # Re-group after merge
    g = panel.groupby("style_no", sort=False)

    # Wave clustering: new wave starts when is_surge==1 and neither t-1 nor t-2 was surge
    prev_s1 = g["is_surge"].shift(1).fillna(0).astype(np.int8)
    prev_s2 = g["is_surge"].shift(2).fillna(0).astype(np.int8)
    wave_start = ((panel["is_surge"] == 1) & (prev_s1 == 0) & (prev_s2 == 0)).astype(np.int16)
    panel["wave_count_so_far"] = wave_start.groupby(panel["style_no"], sort=False).cumsum().astype(np.int16)
    panel["wave_id"] = np.where(panel["is_surge"] == 1, panel["wave_count_so_far"], 0).astype(np.int16)

    # Future targets: y_1d (surge on t+1) and y_7d (any surge in t+1..t+7)
    panel["y_1d"] = g["is_surge"].shift(-1)
    future_sum_7 = np.zeros(len(panel), dtype=np.float32)
    for h in range(1, 8):
        future_sum_7 += g["is_surge"].shift(-h).fillna(0).values
    panel["has_7d_horizon"] = g["is_surge"].shift(-7).notna().astype(np.int8)
    panel["y_7d"] = np.where(panel["has_7d_horizon"] == 1, (future_sum_7 > 0).astype(np.float32), np.nan)

    # Short-term & multi-scale lags and rolling stats (strictly <= t)
    q = panel["pay_qty"]
    panel["qty_lag1"] = g["pay_qty"].shift(1).fillna(0.0).astype(np.float32)
    panel["qty_lag2"] = g["pay_qty"].shift(2).fillna(0.0).astype(np.float32)
    panel["qty_lag3"] = g["pay_qty"].shift(3).fillna(0.0).astype(np.float32)

    panel["ma3"] = g["pay_qty"].rolling(3, min_periods=1).mean().reset_index(level=0, drop=True).astype(np.float32)
    panel["ma7"] = g["pay_qty"].rolling(7, min_periods=1).mean().reset_index(level=0, drop=True).astype(np.float32)
    panel["ma14"] = g["pay_qty"].rolling(14, min_periods=1).mean().reset_index(level=0, drop=True).astype(np.float32)
    panel["ma30"] = g["pay_qty"].rolling(30, min_periods=1).mean().reset_index(level=0, drop=True).astype(np.float32)
    panel["std7"] = (
        g["pay_qty"].rolling(7, min_periods=1).std().reset_index(level=0, drop=True).fillna(0.0).astype(np.float32)
    )

    panel["log1p_qty_t"] = np.log1p(q.clip(lower=0)).astype(np.float32)
    panel["log1p_net_qty_t"] = np.log1p(panel["net_qty"].clip(lower=0)).astype(np.float32)
    panel["log1p_qty_lag1"] = np.log1p(panel["qty_lag1"].clip(lower=0)).astype(np.float32)
    panel["log1p_qty_lag2"] = np.log1p(panel["qty_lag2"].clip(lower=0)).astype(np.float32)
    panel["log1p_qty_lag3"] = np.log1p(panel["qty_lag3"].clip(lower=0)).astype(np.float32)
    panel["log1p_ma3"] = np.log1p(panel["ma3"].clip(lower=0)).astype(np.float32)
    panel["log1p_ma7"] = np.log1p(panel["ma7"].clip(lower=0)).astype(np.float32)
    panel["log1p_ma14"] = np.log1p(panel["ma14"].clip(lower=0)).astype(np.float32)
    panel["log1p_ma30"] = np.log1p(panel["ma30"].clip(lower=0)).astype(np.float32)

    panel["ratio_t_vs_ma7"] = ((q + 1.0) / (panel["ma7"] + 1.0)).clip(0, 20).astype(np.float32)
    panel["momentum_3v7"] = ((panel["ma3"] + 1.0) / (panel["ma7"] + 1.0)).clip(0, 15).astype(np.float32)
    panel["momentum_7v30"] = ((panel["ma7"] + 1.0) / (panel["ma30"] + 1.0)).clip(0, 15).astype(np.float32)
    panel["trend_slope_3d"] = ((q - panel["qty_lag2"]) / (panel["ma7"] + 1.0)).clip(-15, 15).astype(np.float32)
    panel["cv7"] = (panel["std7"] / (panel["ma7"] + 1.0)).clip(0, 10).astype(np.float32)

    nz = (q > 0).astype(np.float32)
    panel["nonzero_days_7d"] = (
        nz.groupby(panel["style_no"], sort=False).rolling(7, min_periods=1).sum().reset_index(level=0, drop=True).astype(np.float32)
    )
    panel["nonzero_days_14d"] = (
        nz.groupby(panel["style_no"], sort=False).rolling(14, min_periods=1).sum().reset_index(level=0, drop=True).astype(np.float32)
    )

    # Lifecycle & wave memory
    panel["days_since_launch"] = (panel["dt"] - panel["launch_dt"]).dt.days.clip(lower=0, upper=1000).astype(np.float32)
    cum_qty = g["pay_qty"].cumsum()
    peak_qty = g["pay_qty"].cummax()
    panel["log1p_cum_qty"] = np.log1p(cum_qty.clip(lower=0)).astype(np.float32)
    panel["log1p_peak_qty"] = np.log1p(peak_qty.clip(lower=0)).astype(np.float32)
    panel["ratio_ma7_to_peak"] = ((panel["ma7"] + 1.0) / (peak_qty + 1.0)).clip(0, 2).astype(np.float32)

    panel["surge_days_30d"] = (
        g["is_surge"].rolling(30, min_periods=1).sum().reset_index(level=0, drop=True).astype(np.float32)
    )
    panel["is_surging_today"] = panel["is_surge"].astype(np.float32)
    panel["is_surging_yesterday"] = prev_s1.astype(np.float32)
    panel["has_ever_surged"] = (panel["wave_count_so_far"] > 0).astype(np.float32)

    # Vectorized days_since_last_surge
    day_idx = g.cumcount().values.astype(np.float32)
    surge_pos = np.where(panel["is_surge"].values == 1, day_idx, np.nan)
    last_surge_pos = pd.Series(surge_pos).groupby(panel["style_no"], sort=False).ffill().values
    dsls = day_idx - last_surge_pos
    panel["days_since_last_surge"] = np.where(np.isnan(dsls), 999.0, dsls).astype(np.float32)

    # Channel / shops / price / refund quality
    panel["active_shops_t"] = panel["active_shops"].astype(np.float32)
    shops_ma7 = g["active_shops"].rolling(7, min_periods=1).mean().reset_index(level=0, drop=True)
    panel["shops_delta_vs_ma7"] = (panel["active_shops"] - shops_ma7).astype(np.float32)
    panel["pay_sku_count_t"] = panel["pay_sku_count"].astype(np.float32)
    panel["douyin_share_t"] = np.where(q > 0, (panel["douyin_qty"] / q).clip(0, 1), 0.0).astype(np.float32)

    unit_price = np.where(q > 0, panel["pay_amount"] / q, np.nan)
    unit_price_filled = pd.Series(unit_price).groupby(panel["style_no"], sort=False).ffill().fillna(0.0)
    panel["unit_price_t"] = unit_price_filled.clip(0, 3000).astype(np.float32)
    price_ma14 = (
        panel["unit_price_t"]
        .groupby(panel["style_no"], sort=False)
        .rolling(14, min_periods=1)
        .mean()
        .reset_index(level=0, drop=True)
    )
    panel["price_ratio_vs_ma14"] = np.where(
        price_ma14 > 0, (panel["unit_price_t"] / price_ma14).clip(0.2, 2.0), 1.0
    ).astype(np.float32)

    panel["refund_rate_t"] = np.where(q > 0, (panel["refund_qty"] / q).clip(0, 1.5), 0.0).astype(np.float32)
    sum_pay_7 = g["pay_qty"].rolling(7, min_periods=1).sum().reset_index(level=0, drop=True)
    sum_ref_7 = g["refund_qty"].rolling(7, min_periods=1).sum().reset_index(level=0, drop=True)
    sum_net_7 = g["net_qty"].rolling(7, min_periods=1).sum().reset_index(level=0, drop=True)
    panel["refund_rate_7d"] = np.where(sum_pay_7 > 0, (sum_ref_7 / sum_pay_7).clip(0, 1.5), 0.0).astype(np.float32)
    panel["net_ratio_7d"] = np.where(sum_pay_7 > 0, (sum_net_7 / sum_pay_7).clip(0, 1.2), 0.0).astype(np.float32)

    # Restock features (strictly time-indexed historical receipts!)
    restock_3d = g["received_qty"].rolling(3, min_periods=1).sum().reset_index(level=0, drop=True)
    restock_7d = g["received_qty"].rolling(7, min_periods=1).sum().reset_index(level=0, drop=True)
    restock_14d = g["received_qty"].rolling(14, min_periods=1).sum().reset_index(level=0, drop=True)
    panel["restock_7d_raw"] = restock_7d.astype(np.float32)
    panel["log1p_restock_today"] = np.log1p(panel["received_qty"].clip(lower=0)).astype(np.float32)
    panel["log1p_restock_3d"] = np.log1p(restock_3d.clip(lower=0)).astype(np.float32)
    panel["log1p_restock_7d"] = np.log1p(restock_7d.clip(lower=0)).astype(np.float32)
    panel["log1p_restock_14d"] = np.log1p(restock_14d.clip(lower=0)).astype(np.float32)

    restock_pos = np.where(panel["received_qty"].values > 0, day_idx, np.nan)
    last_restock_pos = pd.Series(restock_pos).groupby(panel["style_no"], sort=False).ffill().values
    dslr = day_idx - last_restock_pos
    panel["days_since_last_restock"] = np.where(np.isnan(dslr), 999.0, dslr).astype(np.float32)

    # Calendar & warehouse macro
    panel["dow"] = panel["dt"].dt.dayofweek.astype(np.float32)
    panel["dom"] = panel["dt"].dt.day.astype(np.float32)
    panel["month"] = panel["dt"].dt.month.astype(np.float32)
    panel["is_weekend"] = (panel["dt"].dt.dayofweek >= 5).astype(np.float32)
    panel["log1p_wh_qty_t"] = np.log1p(panel["wh_qty_t"].clip(lower=0)).astype(np.float32)
    panel["style_share_of_wh_t"] = np.where(
        panel["wh_qty_t"] > 0, (q / panel["wh_qty_t"]).clip(0, 1), 0.0
    ).astype(np.float32)

    # External features
    active_features = list(BASE_FEATURES)
    if has_douyin:
        panel["log1p_dy_impressions"] = np.log1p(panel["dy_impressions"].clip(lower=0)).astype(np.float32)
        panel["log1p_dy_clicks"] = np.log1p(panel["dy_clicks"].clip(lower=0)).astype(np.float32)
        panel["log1p_dy_add_to_cart"] = np.log1p(panel["dy_add_to_cart"].clip(lower=0)).astype(np.float32)
        panel["log1p_dy_live_views"] = np.log1p(panel["dy_live_views"].clip(lower=0)).astype(np.float32)
        dy_c_ma3 = g["dy_clicks"].rolling(3, min_periods=1).mean().reset_index(level=0, drop=True)
        dy_c_ma7 = g["dy_clicks"].rolling(7, min_periods=1).mean().reset_index(level=0, drop=True)
        panel["dy_clicks_momentum"] = ((dy_c_ma3 + 1.0) / (dy_c_ma7 + 1.0)).clip(0, 15).astype(np.float32)
        active_features.extend(DOUYIN_FEATURES)

    if has_market:
        active_features.extend(MARKET_FEATURES)

    return panel, active_features, {"douyin": has_douyin, "market": has_market}
