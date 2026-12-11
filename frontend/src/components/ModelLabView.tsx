import React, { useEffect, useState } from "react";
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  Cpu,
  Play,
  Sliders,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import type { ModelLatestResponse, SurgeConfig } from "../types";

interface Props {
  onModelTrained: () => void;
}

export const ModelLabView: React.FC<Props> = ({ onModelTrained }) => {
  const [data, setData] = useState<ModelLatestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const [cfg, setCfg] = useState<SurgeConfig>({
    target_metric: "pay_qty",
    min_qty: 50,
    multiplier: 2.5,
    baseline_method: "median",
    lookback_days: 7,
    backtest_days: 45,
    min_style_total_qty: 100,
  });

  const loadLatest = async () => {
    setLoading(true);
    try {
      const res = await api.getLatestModel();
      setData(res);
      if (res.latest?.config) {
        setCfg(res.latest.config);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLatest();
  }, []);

  const handleTrain = async () => {
    setTraining(true);
    setStatusMsg("正在重算全量特征、执行严格时序切分回测并更新 3,000+ 款预测概率（约 20 秒）...");
    try {
      await api.trainModel(cfg);
      await loadLatest();
      onModelTrained();
      setStatusMsg("训练与时序回测已完成！雷达榜与单款诊断曲线已刷新至新口径。");
    } catch (e) {
      setStatusMsg(`训练失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setTraining(false);
    }
  };

  const latest = data?.latest;
  const m1 = latest?.metrics?.task_1d;
  const m7 = latest?.metrics?.task_7d;

  const calData = (m7?.calibration ?? []).map((b) => ({
    bin: b.bin,
    预测概率: Math.round(b.pred_mean * 1000) / 10,
    实际起量率: Math.round(b.actual_rate * 1000) / 10,
    样本数: b.count,
  }));

  return (
    <div className="space-y-5">
      {/* Surge Definition & Retrain Panel */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Sliders className="h-4 w-4 text-blue-600" />
              起量（Surge）口径定义 & 实时调参重训引擎
            </div>
            <p className="mt-1 text-xs text-slate-500">
              公式：当日销量 ≥ max(绝对门槛件数, 过去 N 日基线 × 倍数)，结合您手动修正的起量标签，采用{" "}
              <span className="font-semibold text-slate-700">HistGradientBoosting (GBDT)</span>{" "}
              执行严格时序留出回测（绝无未来信息泄漏）。
            </p>
          </div>
          <button
            onClick={handleTrain}
            disabled={training}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {training ? "模型训练回测中..." : "应用口径并重新训练回测"}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              目标销量口径
            </label>
            <select
              value={cfg.target_metric}
              onChange={(e) =>
                setCfg({ ...cfg, target_metric: e.target.value as "pay_qty" | "net_qty" })
              }
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="pay_qty">支付件数 (pay_qty)</option>
              <option value="net_qty">净销件数 (net_qty)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              起量绝对门槛 (件)
            </label>
            <input
              type="number"
              min={10}
              max={5000}
              step={10}
              value={cfg.min_qty}
              onChange={(e) => setCfg({ ...cfg, min_qty: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              相对基线倍数 (×)
            </label>
            <input
              type="number"
              min={1.2}
              max={10}
              step={0.1}
              value={cfg.multiplier}
              onChange={(e) => setCfg({ ...cfg, multiplier: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              基线算法 / 窗口
            </label>
            <select
              value={cfg.baseline_method}
              onChange={(e) =>
                setCfg({ ...cfg, baseline_method: e.target.value as "median" | "mean" })
              }
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-800"
            >
              <option value="median">近 7 日中位数 (抗异常)</option>
              <option value="mean">近 7 日均值</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              时序回测验证天数
            </label>
            <input
              type="number"
              min={14}
              max={120}
              value={cfg.backtest_days}
              onChange={(e) => setCfg({ ...cfg, backtest_days: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              入模最小累计销量
            </label>
            <input
              type="number"
              min={20}
              max={1000}
              step={20}
              value={cfg.min_style_total_qty}
              onChange={(e) => setCfg({ ...cfg, min_style_total_qty: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 tabular-nums"
            />
          </div>
        </div>

        {statusMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">
            <CheckCircle2 className="h-4 w-4 flex-none text-blue-600" />
            <span>{statusMsg}</span>
          </div>
        )}
      </div>

      {loading || !latest ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
          正在加载最新模型评估报告...
        </div>
      ) : (
        <>
          {/* Out-of-time Evaluation Metric Grid */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Cpu className="h-4 w-4 text-rose-600" />
                  任务 A：明日起量概率预测 P(t+1)
                </div>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                  测试集 ≥ {latest.metrics.split_date}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">ROC-AUC</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {m1!.roc_auc.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-emerald-700">
                    vs 逻辑回归 {m1!.baseline_lr_roc_auc?.toFixed(4)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">PR-AUC</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {m1!.pr_auc.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-emerald-700">
                    vs 基准 {(m1!.base_rate * 100).toFixed(2)}%
                  </div>
                </div>
                <div className="rounded-lg bg-rose-50/70 p-3">
                  <div className="text-[11px] text-rose-700">Top20 命中 / 提升</div>
                  <div className="mt-1 text-xl font-extrabold text-rose-600">
                    {(m1!.precision_at_20 * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] font-semibold text-rose-700">
                    Lift {m1!.lift_at_20}× 随机
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Top50 召回率</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {(m1!.recall_at_50 * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-500">Brier {m1!.brier.toFixed(4)}</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Award className="h-4 w-4 text-amber-600" />
                  任务 B：未来 7 天起量概率预测 P(t+1..t+7)
                </div>
                <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  备货与排品核心参考
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">ROC-AUC</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {m7!.roc_auc.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    训练 {latest.metrics.train_rows.toLocaleString()} 行
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">PR-AUC</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {m7!.pr_auc.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    自然发生率 {(m7!.base_rate * 100).toFixed(2)}%
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50/70 p-3">
                  <div className="text-[11px] text-amber-800">Top20 命中 / 提升</div>
                  <div className="mt-1 text-xl font-extrabold text-amber-600">
                    {(m7!.precision_at_20 * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] font-semibold text-amber-700">
                    Lift {m7!.lift_at_20}× 随机
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-[11px] text-slate-500">Top50 命中 / 召回</div>
                  <div className="mt-1 text-xl font-extrabold text-slate-900">
                    {(m7!.precision_at_50 * 100).toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-slate-500">
                    召回 {(m7!.recall_at_50 * 100).toFixed(1)}%
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Daily Backtest Hit Timeline */}
          <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Activity className="h-4 w-4 text-blue-600" />
                  留出测试期逐日回测：当日实际起量款数 vs 模型 Top30 预测命中数
                </h3>
                <p className="text-xs text-slate-500">
                  检验模型在未知未来日期的稳定捕获能力（测试窗口：{latest.metrics.split_date} ~{" "}
                  {latest.metrics.as_of_date}）
                </p>
              </div>
            </div>
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={latest.backtest_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} width={40} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(15,23,42,0.95)",
                      border: "none",
                      borderRadius: "8px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="actual_surges"
                    name="次日实际起量款数"
                    fill="#cbd5e1"
                    radius={[3, 3, 0, 0]}
                  />
                  <Bar
                    dataKey="top30_hits"
                    name="Top30 预测命中款数"
                    fill="#2563eb"
                    radius={[3, 3, 0, 0]}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Feature Importance + Probability Calibration */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-7">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <BarChart3 className="h-4 w-4 text-indigo-600" />
                特征置换重要性排行（Permutation Importance · Top 14）
              </div>
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={latest.feature_importance.slice(0, 14)}
                    layout="vertical"
                    margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: "#64748b" }} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={136}
                      interval={0}
                      tick={{ fontSize: 11, fill: "#334155" }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(15,23,42,0.95)",
                        border: "none",
                        borderRadius: "8px",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                    />
                    <Bar
                      dataKey="importance"
                      name="PR-AUC 贡献度"
                      fill="#4f46e5"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-5">
              <div className="mb-1 text-sm font-bold text-slate-900">
                7 日起量概率校准曲线（Calibration）
              </div>
              <p className="mb-3 text-xs text-slate-500">
                验证模型给出的「80% 起量概率」在真实回测里是否接近 80% 实际发生率。
              </p>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={calData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="bin" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v: number) => `${v}%`}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      width={42}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(15,23,42,0.95)",
                        border: "none",
                        borderRadius: "8px",
                        color: "#fff",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                    <Line
                      type="monotone"
                      dataKey="预测概率"
                      stroke="#94a3b8"
                      strokeDasharray="4 4"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="实际起量率"
                      stroke="#059669"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#059669" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
