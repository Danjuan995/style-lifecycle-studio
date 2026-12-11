export interface DriverItem {
  feature: string;
  label: string;
  value: number;
  impact: number;
}

export interface SurgeConfig {
  target_metric: "pay_qty" | "net_qty";
  min_qty: number;
  multiplier: number;
  baseline_method: "median" | "mean";
  lookback_days: number;
  backtest_days: number;
  min_style_total_qty: number;
}

export interface CalibrationBin {
  bin: string;
  pred_mean: number;
  actual_rate: number;
  count: number;
}

export interface TaskMetrics {
  roc_auc: number;
  pr_auc: number;
  brier: number;
  base_rate: number;
  lift_at_20: number;
  precision_at_20: number;
  recall_at_20: number;
  precision_at_50: number;
  recall_at_50: number;
  baseline_lr_roc_auc?: number;
  baseline_lr_pr_auc?: number;
  calibration: CalibrationBin[];
}

export interface ModelMetrics {
  as_of_date: string;
  split_date: string;
  train_rows: number;
  test_rows: number;
  total_styles: number;
  total_surge_events: number;
  external_signals: { douyin: boolean; market: boolean };
  task_1d: TaskMetrics;
  task_7d: TaskMetrics;
}

export interface FeatureImportanceItem {
  feature: string;
  label: string;
  importance: number;
  std: number;
}

export interface BacktestPoint {
  date: string;
  actual_surges: number;
  top30_hits: number;
  precision_30: number;
  avg_top30_prob: number;
  active_styles: number;
}

export interface OverviewResponse {
  supabase_url: string;
  data_summary: {
    total_styles: number;
    total_daily_rows: number;
    total_restock_rows: number;
    total_annotations: number;
    manual_annotations: number;
    douyin_signal_rows: number;
    market_macro_rows: number;
    min_date: string;
    max_date: string;
    high_prob_1d_count: number;
    high_prob_7d_count: number;
  };
  stage_distribution: Array<{
    stage: string;
    count: number;
    avg_prob_1d: number;
    avg_prob_7d: number;
  }>;
  macro_recent: Array<{
    date: string;
    pay_qty: number;
    net_qty: number;
    refund_qty: number;
    pay_amount: number;
    active_styles: number;
    douyin_qty: number;
  }>;
  suppliers: Array<{ supplier_name: string; cnt: number }>;
  sync_logs: Array<{
    id: number;
    source: string;
    started_at: string;
    finished_at: string;
    rows_upserted: number;
    max_date: string;
    status: string;
    message: string;
  }>;
  latest_model: {
    run_id: string;
    created_at: string;
    config: SurgeConfig;
    metrics: ModelMetrics;
  } | null;
}

export interface RadarItem {
  style_no: string;
  as_of_date: string;
  prob_1d: number;
  prob_7d: number;
  expected_days_to_next_surge: number | null;
  lifecycle_stage: string;
  wave_count: number;
  days_since_launch: number;
  days_since_last_surge: number | null;
  last_day_qty: number;
  ma7_qty: number;
  momentum_3v7: number;
  refund_rate_7d: number;
  active_shops_last: number;
  restock_7d: number;
  top_drivers: DriverItem[];
  product_name: string;
  supplier_name: string;
  launch_at: string;
  first_sale_date: string;
  last_sale_date: string;
  total_pay_qty: number;
  total_net_qty: number;
  peak_day_qty: number;
  current_stock: number;
  on_order_qty: number;
  sale_price: number;
  image_url: string;
  annotation_count: number;
}

export interface StyleSeriesPoint {
  date: string;
  pay_qty: number;
  net_qty: number;
  refund_qty: number;
  pay_amount: number;
  active_shops: number;
  pay_sku_count: number;
  restock_qty: number;
  baseline_7d: number;
  surge_threshold: number;
  is_surge: number;
  wave_id: number;
  refund_rate: number;
  unit_price: number;
  pred_prob_1d: number;
  pred_prob_7d: number;
  dy_clicks: number;
  mkt_index: number;
}

export interface WaveItem {
  wave_id: number;
  start_date: string;
  end_date: string;
  duration_days: number;
  peak_qty: number;
  total_qty: number;
  avg_shops: number;
}

export interface AnnotationItem {
  id: number;
  style_no: string;
  event_date: string;
  event_type: string;
  surge_override: number | null;
  note: string;
  source: string;
  created_at: string;
}

export interface StyleDetailResponse {
  style: {
    style_no: string;
    product_name: string;
    supplier_name: string;
    category: string;
    launch_at: string;
    first_arrival_date: string | null;
    first_sale_date: string;
    last_sale_date: string;
    active_days: number;
    total_pay_qty: number;
    total_net_qty: number;
    total_refund_qty: number;
    total_pay_amount: number;
    peak_day_qty: number;
    sku_count: number;
    shipped_qty: number;
    preship_refund_qty: number;
    postship_refund_qty: number;
    purchased_qty: number;
    current_stock: number;
    on_order_qty: number;
    sale_price: number;
    cost_price: number;
    image_url: string;
  };
  prediction: {
    as_of_date: string;
    prob_1d: number;
    prob_7d: number;
    expected_days_to_next_surge: number | null;
    lifecycle_stage: string;
    wave_count: number;
    days_since_launch: number;
    days_since_last_surge: number | null;
    last_day_qty: number;
    ma7_qty: number;
    momentum_3v7: number;
    refund_rate_7d: number;
    active_shops_last: number;
    restock_7d: number;
    top_drivers: DriverItem[];
  } | null;
  annotations: AnnotationItem[];
  waves: WaveItem[];
  series: StyleSeriesPoint[];
  config: SurgeConfig;
}

export interface ModelLatestResponse {
  latest: {
    run_id: string;
    created_at: string;
    config: SurgeConfig;
    metrics: ModelMetrics;
    feature_importance: FeatureImportanceItem[];
    backtest_series: BacktestPoint[];
  } | null;
  history: Array<{
    run_id: string;
    created_at: string;
    config: SurgeConfig;
    metrics: {
      roc_auc_1d: number;
      pr_auc_1d: number;
      roc_auc_7d: number;
      pr_auc_7d: number;
      lift_20_1d: number;
    };
  }>;
}

export interface FusionStatusResponse {
  douyin: { rows: number; styles: number; min_date: string | null; max_date: string | null };
  market: { rows: number; categories: number; min_date: string | null; max_date: string | null };
  douyin_sample: Array<Record<string, unknown>>;
  market_sample: Array<Record<string, unknown>>;
}
