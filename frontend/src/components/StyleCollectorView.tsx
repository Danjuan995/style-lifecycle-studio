import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Download,
  Flame,
  Layers,
  Plus,
  Search,
  Tag,
  Trash2,
  Truck,
} from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import type { StyleDetailResponse } from "../types";
import { STAGE_STYLES } from "./SurgeRadarView";

const EVENT_TYPES = [
  "直播排品/专场",
  "达人/矩阵放量",
  "上新首发",
  "大货补货到仓",
  "价格促销/秒杀",
  "断码缺货",
  "换季降温/升温",
  "清仓降价",
  "刷单/异常剔除",
];

interface Props {
  styleNo: string;
  onSelectStyle: (styleNo: string) => void;
  onBack: () => void;
  onAnnotationChanged: () => void;
}

export const StyleCollectorView: React.FC<Props> = ({
  styleNo,
  onSelectStyle,
  onBack,
  onAnnotationChanged,
}) => {
  const [data, setData] = useState<StyleDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [jumpInput, setJumpInput] = useState(styleNo);

  const [showProbOverlay, setShowProbOverlay] = useState(true);
  const [showNetQty, setShowNetQty] = useState(true);
  const [windowDays, setWindowDays] = useState<number>(90);

  // Annotation form state
  const [eventDate, setEventDate] = useState("");
  const [eventType, setEventType] = useState(EVENT_TYPES[0]);
  const [surgeOverride, setSurgeOverride] = useState<string>("none");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const loadDetail = async (sn: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getStyleDetail(sn);
      setData(res);
      setJumpInput(sn);
      if (res.series.length > 0 && !eventDate) {
        setEventDate(res.series[res.series.length - 1].date);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setEventDate("");
    loadDetail(styleNo);
  }, [styleNo]);

  const handleSaveAnnotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate) return;
    setSaving(true);
    try {
      await api.createAnnotation({
        style_no: styleNo,
        event_date: eventDate,
        event_type: eventType,
        surge_override:
          surgeOverride === "force" ? 1 : surgeOverride === "exclude" ? 0 : null,
        note,
      });
      setNote("");
      setSurgeOverride("none");
      await loadDetail(styleNo);
      onAnnotationChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAnnotation = async (id: number) => {
    await api.deleteAnnotation(id);
    await loadDetail(styleNo);
    onAnnotationChanged();
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-16 text-center text-sm text-slate-400">
        正在加载款号 <span className="font-mono font-bold text-slate-700">{styleNo}</span> 的全生命周期轨迹...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">
        {error || "无法加载款式数据"}
        <button onClick={onBack} className="ml-4 underline">
          返回雷达排行
        </button>
      </div>
    );
  }

  const { style, prediction, waves, annotations, series } = data;
  const displayedSeries =
    windowDays > 0 && series.length > windowDays
      ? series.slice(series.length - windowDays)
      : series;

  const chartData = displayedSeries.map((pt) => ({
    ...pt,
    prob1dPct: Math.round(pt.pred_prob_1d * 1000) / 10,
    prob7dPct: Math.round(pt.pred_prob_7d * 1000) / 10,
    surgeBar: pt.is_surge ? pt.pay_qty : 0,
    normalBar: pt.is_surge ? 0 : pt.pay_qty,
  }));

  const maxImpact = Math.max(
    0.05,
    ...(prediction?.top_drivers ?? []).map((d) => Math.abs(d.impact))
  );

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回起量雷达
        </button>

        <div className="flex items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (jumpInput.trim()) onSelectStyle(jumpInput.trim());
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                placeholder="输入款号快速跳转"
                className="w-44 rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2.5 font-mono text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              跳转
            </button>
          </form>

          <button
            type="button"
            onClick={() => api.downloadTemplateOrDataset("style", style.style_no)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-blue-600" />
            导出本款特征 CSV
          </button>
        </div>
      </div>

      {/* Style Hero Card + Prediction Gauge */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex gap-4 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-7">
          {style.image_url ? (
            <img
              src={style.image_url}
              alt={style.style_no}
              className="h-28 w-28 flex-none rounded-xl border border-slate-200 object-cover bg-slate-100"
            />
          ) : (
            <div className="flex h-28 w-28 flex-none items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-lg font-bold text-slate-400">
              {style.style_no.slice(-4)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold text-slate-900">
                {style.style_no}
              </span>
              {prediction && (
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${
                    STAGE_STYLES[prediction.lifecycle_stage] ||
                    "border-slate-200 bg-slate-50 text-slate-700"
                  }`}
                >
                  {prediction.lifecycle_stage}
                </span>
              )}
              <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                {style.supplier_name}
              </span>
            </div>
            <h2 className="mt-1 line-clamp-2 text-sm font-medium text-slate-700">
              {style.product_name}
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4 tabular-nums">
              <div>
                <div className="text-slate-400">上新 / 首销</div>
                <div className="font-semibold text-slate-800">{style.launch_at || style.first_sale_date}</div>
              </div>
              <div>
                <div className="text-slate-400">累计支付 / 峰值</div>
                <div className="font-semibold text-slate-800">
                  {style.total_pay_qty.toLocaleString()} / {style.peak_day_qty.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">当前可用 / 在途</div>
                <div className="font-semibold text-slate-800">
                  {style.current_stock.toLocaleString()} / {style.on_order_qty.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">动销天数 / SKU</div>
                <div className="font-semibold text-slate-800">
                  {style.active_days} 天 / {style.sku_count} SKU
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-5">
          <div className="flex flex-col justify-between rounded-lg bg-rose-50/70 p-3 border border-rose-100">
            <span className="text-[11px] font-medium text-rose-700">明日起量概率 P₁d</span>
            <div className="my-1 text-2xl font-extrabold text-rose-600 tabular-nums">
              {prediction ? `${(prediction.prob_1d * 100).toFixed(1)}%` : "—"}
            </div>
            <span className="text-[11px] text-rose-600/80">
              基准日 {prediction?.as_of_date ?? "—"}
            </span>
          </div>

          <div className="flex flex-col justify-between rounded-lg bg-amber-50/70 p-3 border border-amber-100">
            <span className="text-[11px] font-medium text-amber-800">未来7日起量 P₇d</span>
            <div className="my-1 text-2xl font-extrabold text-amber-600 tabular-nums">
              {prediction ? `${(prediction.prob_7d * 100).toFixed(1)}%` : "—"}
            </div>
            <span className="text-[11px] text-amber-700/80">
              预计 ~{prediction?.expected_days_to_next_surge ?? "—"} 天内
            </span>
          </div>

          <div className="flex flex-col justify-between rounded-lg bg-slate-50 p-3 border border-slate-200/70">
            <span className="text-[11px] font-medium text-slate-500">历史起量波次</span>
            <div className="my-1 text-2xl font-extrabold text-slate-900 tabular-nums">
              {waves.length} <span className="text-xs font-normal text-slate-500">波</span>
            </div>
            <span className="text-[11px] text-slate-500">
              近7日到仓 {prediction?.restock_7d ?? 0} 件
            </span>
          </div>
        </div>
      </div>

      {/* Main Interactive Lifecycle Timeline Chart */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              款式生命周期日销曲线、起量波次与模型预测概率回溯
            </h3>
            <p className="text-xs text-slate-500">
              点击图表任意日期可快速填充下方「人工事件采集与起量标注」表单 · 红色柱 = 判定起量日，橙色虚线 = 动态起量阈值
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700">
              <input
                type="checkbox"
                checked={showProbOverlay}
                onChange={(e) => setShowProbOverlay(e.target.checked)}
                className="rounded text-blue-600"
              />
              叠加模型预测概率 (右轴%)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-slate-700">
              <input
                type="checkbox"
                checked={showNetQty}
                onChange={(e) => setShowNetQty(e.target.checked)}
                className="rounded text-emerald-600"
              />
              净销件数
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
              {[
                { label: "近60天", v: 60 },
                { label: "近90天", v: 90 },
                { label: "全部周期", v: 0 },
              ].map((opt) => (
                <button
                  key={opt.v}
                  onClick={() => setWindowDays(opt.v)}
                  className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${
                    windowDays === opt.v
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: 24, right: 16, left: 0, bottom: 0 }}
              onClick={(state) => {
                if (state && state.activeLabel) {
                  setEventDate(String(state.activeLabel));
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11, fill: "#64748b" }}
                tickFormatter={(v: string) => v.slice(5)}
                minTickGap={22}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: "#64748b" }}
                width={52}
              />
              {showProbOverlay && (
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fontSize: 11, fill: "#6366f1" }}
                  width={44}
                />
              )}
              <Tooltip
                contentStyle={{
                  backgroundColor: "rgba(15, 23, 42, 0.95)",
                  border: "none",
                  borderRadius: "10px",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
                labelStyle={{ fontWeight: 700, marginBottom: 4, color: "#cbd5e1" }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                yAxisId="left"
                dataKey="normalBar"
                name="日常支付件数"
                stackId="sales"
                fill="#93c5fd"
                radius={[2, 2, 0, 0]}
              />
              <Bar
                yAxisId="left"
                dataKey="surgeBar"
                name="起量日支付件数"
                stackId="sales"
                fill="#e11d48"
                radius={[3, 3, 0, 0]}
              />
              {showNetQty && (
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="net_qty"
                  name="净销件数"
                  stroke="#059669"
                  fill="#10b981"
                  fillOpacity={0.1}
                  strokeWidth={1.5}
                />
              )}
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="surge_threshold"
                name="动态起量阈值"
                stroke="#f59e0b"
                strokeDasharray="4 4"
                dot={false}
                strokeWidth={1.5}
              />
              <Bar
                yAxisId="left"
                dataKey="restock_qty"
                name="大货入库到仓"
                fill="#14b8a6"
                barSize={6}
                opacity={0.75}
              />
              {showProbOverlay && (
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="prob7dPct"
                  name="预测7日起量概率%"
                  stroke="#6366f1"
                  strokeWidth={2}
                  dot={false}
                />
              )}
              {annotations.map((ann) => (
                <ReferenceLine
                  key={ann.id}
                  yAxisId="left"
                  x={ann.event_date}
                  stroke={ann.source === "manual" ? "#7c3aed" : "#f97316"}
                  strokeDasharray="2 2"
                  label={{
                    value: ann.event_type.slice(0, 4),
                    position: "top",
                    fill: ann.source === "manual" ? "#7c3aed" : "#ea580c",
                    fontSize: 10,
                  }}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom 3-Column Workbench: Manual Collector + Waves + Feature Attribution */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Column 1: Manual Lifecycle Event Collector & Label Override */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Tag className="h-4 w-4 text-violet-600" />
            人工生命周期事件采集 & 起量标签修正
          </div>
          <p className="mt-1 text-xs text-slate-500">
            记录直播排品、达人放量、补货到仓或异常刷单；若修正「起量标签」，下次重训模型将自动采纳您的标注。
          </p>

          <form onSubmit={handleSaveAnnotation} className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  事件日期（可点击上图选中）
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 py-1.5 pl-8 pr-2 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  事件类型标签
                </label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-violet-500 focus:outline-none"
                >
                  {EVENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                起量训练标签修正（Ground Truth Override）
              </label>
              <div className="grid grid-cols-3 gap-1.5 text-xs">
                {[
                  { id: "none", label: "仅记录事件" },
                  { id: "force", label: "强制标为起量" },
                  { id: "exclude", label: "排除误判/非起量" },
                ].map((opt) => (
                  <button
                    type="button"
                    key={opt.id}
                    onClick={() => setSurgeOverride(opt.id)}
                    className={`rounded-lg border px-2 py-1.5 font-medium transition ${
                      surgeOverride === opt.id
                        ? "border-violet-600 bg-violet-50 text-violet-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                归因备注（主播 / 投流 / 达人 / 货品状态）
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="例如：主号晚场黄金坑位主推，或刚到仓 1200 件补齐大码"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-700 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? "保存中..." : "写入本地生命周期特征仓"}
            </button>
          </form>

          {/* Existing Annotations List */}
          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="mb-2 text-xs font-semibold text-slate-600">
              本款已采集标注（{annotations.length}）
            </div>
            {annotations.length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-400">
                暂无人工标注，点击上方曲线日期即可快速采集。
              </div>
            ) : (
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {annotations.map((ann) => (
                  <div
                    key={ann.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-800">
                          {ann.event_date}
                        </span>
                        <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                          {ann.event_type}
                        </span>
                        {ann.surge_override === 1 && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                            人工确认为起量
                          </span>
                        )}
                        {ann.surge_override === 0 && (
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                            人工排除起量
                          </span>
                        )}
                      </div>
                      {ann.note && <div className="mt-1 text-slate-600">{ann.note}</div>}
                    </div>
                    <button
                      onClick={() => handleDeleteAnnotation(ann.id)}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="删除标注"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Detected Surge Waves */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Layers className="h-4 w-4 text-rose-600" />
              自动识别起量波次（{waves.length} 波）
            </div>
            <span className="text-[11px] text-slate-400">相邻 ≤2 日自动归并</span>
          </div>
          <div className="mt-3 max-h-[370px] space-y-2.5 overflow-y-auto pr-1">
            {waves.length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-6 text-center text-xs text-slate-400">
                当前起量阈值下该款尚未触发起量波次，可在「模型实验室」调整阈值或左侧手动标注。
              </div>
            ) : (
              waves.map((w) => (
                <div
                  key={w.wave_id}
                  onClick={() => setEventDate(w.start_date)}
                  className="cursor-pointer rounded-lg border border-slate-200/70 bg-slate-50/50 p-3 transition hover:border-rose-300 hover:bg-rose-50/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
                      <Flame className="h-3.5 w-3.5" />第 {w.wave_id} 波起量
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {w.start_date === w.end_date
                        ? w.start_date
                        : `${w.start_date} ~ ${w.end_date.slice(5)}`}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-xs tabular-nums">
                    <div>
                      <div className="text-[10px] text-slate-400">波次总销</div>
                      <div className="font-bold text-slate-900">
                        {w.total_qty.toLocaleString()} 件
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">单日峰值</div>
                      <div className="font-semibold text-slate-800">
                        {w.peak_qty.toLocaleString()} 件
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">持续 / 动销店</div>
                      <div className="font-semibold text-slate-800">
                        {w.duration_days} 天 · {w.avg_shops} 店
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Column 3: Per-Style Feature Attribution */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:col-span-3">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Truck className="h-4 w-4 text-emerald-600" />
            模型打分归因拆解
          </div>
          <p className="mt-1 text-xs text-slate-500">
            各核心特征相对历史中位数对「未来7日起量概率」的边际贡献（精确扰动法）。
          </p>

          <div className="mt-4 space-y-3">
            {(prediction?.top_drivers ?? []).length === 0 ? (
              <div className="rounded-lg bg-slate-50 p-4 text-center text-xs text-slate-400">
                暂无显著偏离基线的驱动因子。
              </div>
            ) : (
              prediction!.top_drivers.map((d) => {
                const pct = Math.min(100, (Math.abs(d.impact) / maxImpact) * 100);
                const pos = d.impact >= 0;
                return (
                  <div key={d.feature} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">{d.label}</span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          pos ? "text-emerald-600" : "text-slate-500"
                        }`}
                      >
                        {pos ? "+" : ""}
                        {(d.impact * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          pos ? "bg-emerald-500" : "bg-slate-400"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
