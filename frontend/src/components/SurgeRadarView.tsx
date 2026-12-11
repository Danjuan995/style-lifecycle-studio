import React, { useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Flame,
  Package,
  Search,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";
import { api } from "../api";
import type { OverviewResponse, RadarItem } from "../types";

export const STAGE_STYLES: Record<string, string> = {
  首发爆发: "bg-rose-50 text-rose-700 border-rose-200",
  多波起量: "bg-orange-50 text-orange-700 border-orange-200",
  二波蓄势: "bg-amber-50 text-amber-700 border-amber-200",
  新品测款: "bg-sky-50 text-sky-700 border-sky-200",
  稳态长尾: "bg-emerald-50 text-emerald-700 border-emerald-200",
  衰退清尾: "bg-slate-100 text-slate-600 border-slate-200",
};

interface Props {
  overview: OverviewResponse | null;
  onSelectStyle: (styleNo: string) => void;
}

export const SurgeRadarView: React.FC<Props> = ({ overview, onSelectStyle }) => {
  const [items, setItems] = useState<RadarItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [stage, setStage] = useState("ALL");
  const [supplier, setSupplier] = useState("ALL");
  const [onlyRecentDays, setOnlyRecentDays] = useState(30);
  const [minStock, setMinStock] = useState(0);
  const [sortBy, setSortBy] = useState("prob_7d");

  const fetchRadar = async () => {
    setLoading(true);
    try {
      const res = await api.getRadar({
        search,
        stage,
        supplier,
        only_recent_days: onlyRecentDays,
        min_stock: minStock,
        sort_by: sortBy,
        limit: 80,
      });
      setItems(res.items);
      setTotal(res.total);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchRadar, 180);
    return () => clearTimeout(t);
  }, [search, stage, supplier, onlyRecentDays, minStock, sortBy]);

  const ds = overview?.data_summary;
  const m1 = overview?.latest_model?.metrics?.task_1d;
  const m7 = overview?.latest_model?.metrics?.task_7d;

  const probColor = (p: number) => {
    if (p >= 0.65) return "bg-rose-600";
    if (p >= 0.4) return "bg-amber-500";
    if (p >= 0.2) return "bg-blue-500";
    return "bg-slate-300";
  };

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>本地仓建模款式规模</span>
            <Package className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {ds ? ds.total_styles.toLocaleString() : "—"}
            </span>
            <span className="text-xs text-slate-500">
              {ds ? `${(ds.total_daily_rows / 10000).toFixed(1)} 万条日销` : ""}
            </span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            覆盖区间：{ds ? `${ds.min_date} ~ ${ds.max_date}` : "加载中"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>明日高概率起量预警 (P₁d ≥ 30%)</span>
            <Flame className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-rose-600 tabular-nums">
              {ds ? ds.high_prob_1d_count : "—"}
            </span>
            <span className="text-xs text-slate-500">款重点关注</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            次日回测 ROC-AUC{" "}
            <span className="font-semibold text-slate-800 tabular-nums">
              {m1 ? m1.roc_auc.toFixed(4) : "—"}
            </span>{" "}
            · Top20 提升{" "}
            <span className="font-semibold text-emerald-700 tabular-nums">
              {m1 ? `${m1.lift_at_20}×` : "—"}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>未来 7 天起量蓄势池 (P₇d ≥ 50%)</span>
            <TrendingUp className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-amber-600 tabular-nums">
              {ds ? ds.high_prob_7d_count : "—"}
            </span>
            <span className="text-xs text-slate-500">款有望起量</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">
            7日回测 Top20 命中率{" "}
            <span className="font-semibold text-emerald-700 tabular-nums">
              {m7 ? `${(m7.precision_at_20 * 100).toFixed(1)}%` : "—"}
            </span>{" "}
            (AUC {m7 ? m7.roc_auc.toFixed(4) : "—"})
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>生命周期事件与外部特征槽</span>
            <Sparkles className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {ds ? ds.total_annotations : "—"}
            </span>
            <span className="text-xs text-slate-500">
              条标注（人工 {ds?.manual_annotations ?? 0}）
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 font-medium ${
                (ds?.douyin_signal_rows ?? 0) > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              抖音点击 {(ds?.douyin_signal_rows ?? 0) > 0 ? "已接入" : "待导入"}
            </span>
            <span
              className={`inline-flex items-center rounded px-1.5 py-0.5 font-medium ${
                (ds?.market_macro_rows ?? 0) > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              行业大盘 {(ds?.market_macro_rows ?? 0) > 0 ? "已接入" : "待导入"}
            </span>
          </div>
        </div>
      </div>

      {/* Stage Filter Strip */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          生命周期阶段
        </span>
        <button
          onClick={() => setStage("ALL")}
          className={`rounded-lg border px-3 py-1 text-xs font-medium transition ${
            stage === "ALL"
              ? "border-slate-900 bg-slate-900 text-white"
              : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
          }`}
        >
          全部阶段
        </button>
        {(overview?.stage_distribution ?? []).map((st) => (
          <button
            key={st.stage}
            onClick={() => setStage(st.stage === stage ? "ALL" : st.stage)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
              stage === st.stage
                ? "border-blue-600 bg-blue-600 text-white shadow-sm"
                : STAGE_STYLES[st.stage] || "border-slate-200 bg-slate-50 text-slate-700"
            }`}
          >
            <span>{st.stage}</span>
            <span className="opacity-75 tabular-nums">{st.count}</span>
          </button>
        ))}
      </div>

      {/* Search & Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索款号 / 品名 / 供应商..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-1.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={supplier}
            onChange={(e) => setSupplier(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="ALL">全部供应商</option>
            {(overview?.suppliers ?? []).map((s) => (
              <option key={s.supplier_name} value={s.supplier_name}>
                {s.supplier_name} ({s.cnt})
              </option>
            ))}
          </select>

          <select
            value={onlyRecentDays}
            onChange={(e) => setOnlyRecentDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value={14}>近 14 天有动销</option>
            <option value={30}>近 30 天有动销</option>
            <option value={90}>近 90 天有动销</option>
            <option value={0}>全部历史款式</option>
          </select>

          <select
            value={minStock}
            onChange={(e) => setMinStock(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value={0}>不限库存</option>
            <option value={50}>现货 ≥ 50 件</option>
            <option value={200}>现货 ≥ 200 件</option>
            <option value={500}>现货 ≥ 500 件</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">排序：</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
          >
            <option value="prob_7d">未来 7 天起量概率 P₇d</option>
            <option value="prob_1d">明日起量概率 P₁d</option>
            <option value="momentum_3v7">近 3v7 加速动量</option>
            <option value="restock_7d">近 7 天大货入库量</option>
            <option value="ma7_qty">近 7 天日均销量</option>
            <option value="total_pay_qty">累计总销量</option>
          </select>
          <span className="ml-1 text-xs text-slate-400 tabular-nums">共 {total} 款</span>
        </div>
      </div>

      {/* Leaderboard Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr className="whitespace-nowrap">
                <th className="px-4 py-3">款式信息</th>
                <th className="px-3 py-3">阶段 / 波次</th>
                <th className="px-3 py-3">明日起量 P₁d</th>
                <th className="px-3 py-3">未来7日 P₇d</th>
                <th className="px-3 py-3 text-right">昨日 / 7日均</th>
                <th className="px-3 py-3 text-right">3v7 势能 / 店铺</th>
                <th className="px-3 py-3 text-right">库存 / 7日到仓</th>
                <th className="px-3 py-3">AI 主要归因信号</th>
                <th className="px-3 py-3 text-right">采集诊断</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-400">
                    正在加载款式起量预测榜...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-400">
                    当前筛选条件下无匹配款式，请放宽过滤条件。
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.style_no}
                    onClick={() => onSelectStyle(item.style_no)}
                    className="group cursor-pointer transition hover:bg-blue-50/40"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.style_no}
                            loading="lazy"
                            className="h-11 w-11 flex-none rounded-lg border border-slate-200 object-cover bg-slate-100"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = "none";
                            }}
                          />
                        ) : (
                          <div className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-400">
                            款
                          </div>
                        )}
                        <div className="min-w-0 max-w-[240px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {item.style_no}
                            </span>
                            {item.annotation_count > 0 && (
                              <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                {item.annotation_count} 标注
                              </span>
                            )}
                          </div>
                          <div
                            className="truncate text-xs text-slate-600"
                            title={item.product_name}
                          >
                            {item.product_name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                            <span>{item.supplier_name}</span>
                            <span>·</span>
                            <span>款龄 {item.days_since_launch}天</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
                          STAGE_STYLES[item.lifecycle_stage] ||
                          "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        {item.lifecycle_stage}
                      </span>
                      <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                        {item.wave_count} 波起量
                        {item.days_since_last_surge !== null
                          ? ` · ${item.days_since_last_surge}d前`
                          : " · 尚未起量"}
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="w-24">
                        <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                          <span
                            className={
                              item.prob_1d >= 0.4
                                ? "text-rose-600"
                                : item.prob_1d >= 0.2
                                ? "text-amber-600"
                                : "text-slate-700"
                            }
                          >
                            {(item.prob_1d * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${probColor(item.prob_1d)}`}
                            style={{ width: `${Math.min(100, item.prob_1d * 100)}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <div className="w-24">
                        <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                          <span
                            className={
                              item.prob_7d >= 0.6
                                ? "text-rose-600"
                                : item.prob_7d >= 0.35
                                ? "text-amber-600"
                                : "text-slate-700"
                            }
                          >
                            {(item.prob_7d * 100).toFixed(1)}%
                          </span>
                          <span className="text-[10px] font-normal text-slate-400">
                            ~{item.expected_days_to_next_surge ?? "—"}d
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${probColor(item.prob_7d)}`}
                            style={{ width: `${Math.min(100, item.prob_7d * 100)}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <div className="text-xs font-bold text-slate-900">
                        {item.last_day_qty.toLocaleString()} 件
                      </div>
                      <div className="text-[11px] text-slate-400">
                        均 {item.ma7_qty.toFixed(1)} · 峰 {item.peak_day_qty.toLocaleString()}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <div
                        className={`inline-flex items-center gap-0.5 text-xs font-semibold ${
                          item.momentum_3v7 >= 1.25
                            ? "text-emerald-600"
                            : item.momentum_3v7 <= 0.75
                            ? "text-slate-400"
                            : "text-slate-700"
                        }`}
                      >
                        <Activity className="h-3 w-3" />
                        {item.momentum_3v7.toFixed(2)}×
                      </div>
                      <div className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-slate-400">
                        <Store className="h-3 w-3" />
                        {item.active_shops_last} 店 · 退{(item.refund_rate_7d * 100).toFixed(0)}%
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                      <div className="text-xs font-semibold text-slate-800">
                        {item.current_stock.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.restock_7d > 0 ? (
                          <span className="font-medium text-emerald-600">
                            +{item.restock_7d.toLocaleString()} 到仓
                          </span>
                        ) : (
                          `在途 ${item.on_order_qty.toLocaleString()}`
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex max-w-[230px] flex-wrap gap-1">
                        {item.top_drivers.slice(0, 3).map((d) => (
                          <span
                            key={d.feature}
                            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              d.impact >= 0
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {d.impact >= 0 ? "↑" : "↓"} {d.label}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectStyle(item.style_no);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition group-hover:border-blue-600 group-hover:bg-blue-600 group-hover:text-white"
                      >
                        采集诊断
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
