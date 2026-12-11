import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  Download,
  Globe,
  RefreshCw,
  ShieldCheck,
  Upload,
  Video,
} from "lucide-react";
import { api } from "../api";
import type { FusionStatusResponse, OverviewResponse } from "../types";

interface Props {
  overview: OverviewResponse | null;
  onDataUpdated: () => void;
}

export const DataFusionView: React.FC<Props> = ({ overview, onDataUpdated }) => {
  const [fusion, setFusion] = useState<FusionStatusResponse | null>(null);
  const [uploading, setUploading] = useState<"douyin" | "market" | null>(null);
  const [uploadMsg, setUploadMsg] = useState("");

  // Supabase incremental sync form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sinceDate, setSinceDate] = useState(
    overview?.data_summary?.max_date || "2026-12-01"
  );
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState("");

  const loadFusion = async () => {
    try {
      const res = await api.getFusionStatus();
      setFusion(res);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadFusion();
  }, []);

  const handleUpload = async (kind: "douyin" | "market", file: File | null) => {
    if (!file) return;
    setUploading(kind);
    setUploadMsg("");
    try {
      const res = await api.uploadFusionCsv(kind, file);
      setUploadMsg(
        `${kind === "douyin" ? "抖音账号点击/曝光" : "行业大盘宏观"}数据已成功导入 ${
          res.rows_imported
        } 条！现在可前往「模型实验室」点击重训，自动融合新特征。`
      );
      await loadFusion();
      onDataUpdated();
    } catch (e) {
      setUploadMsg(`导入失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setUploading(null);
    }
  };

  const handleSupabaseSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSyncing(true);
    setSyncMsg("");
    try {
      const res = await api.syncSupabase({
        email,
        password,
        since_date: sinceDate || undefined,
      });
      setSyncMsg(
        `同步成功！自 ${res.since_date} 起拉取原始 ${res.raw_rows_fetched} 行，归并更新 ${res.style_day_rows_upserted} 条款式日销（最新至 ${res.latest_date}）。`
      );
      onDataUpdated();
    } catch (err) {
      setSyncMsg(`同步失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Section 1: External Multi-Source Feature Fusion Slots */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Douyin Account Click / Live Signal Slot */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Video className="h-4 w-4 text-rose-600" />
                特征融合槽 #1：抖音账号点击 / 曝光 / 直播间数据
              </div>
              <p className="mt-1 text-xs text-slate-500">
                按 <span className="font-mono text-slate-700">(date, style_no)</span> 自动与本地仓销量对齐，导入后自动解锁 6 维先行流量特征（曝光、点击、CTR、加购、直播间观看、点击 3v7 动量）。
              </p>
            </div>
            <span
              className={`flex-none whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                (fusion?.douyin?.rows ?? 0) > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {(fusion?.douyin?.rows ?? 0) > 0
                ? `已接入 ${fusion!.douyin.rows} 行`
                : "待导入 CSV"}
            </span>
          </div>

          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <div className="font-semibold text-slate-700">标准字段 Schema：</div>
            <div className="mt-1 font-mono text-[11px] text-slate-500">
              date, style_no, account_name, impressions, clicks, ctr, add_to_cart, live_views, gmv
            </div>
            {fusion && fusion.douyin.rows > 0 && (
              <div className="mt-2 text-emerald-700">
                已覆盖 {fusion.douyin.styles} 款 · {fusion.douyin.min_date} ~ {fusion.douyin.max_date}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => api.downloadTemplateOrDataset("douyin")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-blue-600" />
              下载抖音数据 CSV 模板
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              {uploading === "douyin" ? "导入中..." : "上传抖音点击 CSV"}
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleUpload("douyin", e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>

        {/* Market Macro Slot */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Globe className="h-4 w-4 text-indigo-600" />
                特征融合槽 #2：行业大盘整体数据 & 气温换季因子
              </div>
              <p className="mt-1 text-xs text-slate-500">
                按 <span className="font-mono text-slate-700">(date, category)</span> 对齐，导入后自动解锁 5 维宏观特征（行业大盘指数、类目搜索热度、GMV 指数、气温、大促节假日标记）。
              </p>
            </div>
            <span
              className={`flex-none whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                (fusion?.market?.rows ?? 0) > 0
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {(fusion?.market?.rows ?? 0) > 0
                ? `已接入 ${fusion!.market.rows} 行`
                : "待导入 CSV"}
            </span>
          </div>

          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <div className="font-semibold text-slate-700">标准字段 Schema：</div>
            <div className="mt-1 font-mono text-[11px] text-slate-500">
              date, category, market_index, search_heat, category_gmv_index, temperature_c, is_holiday
            </div>
            {fusion && fusion.market.rows > 0 && (
              <div className="mt-2 text-emerald-700">
                已覆盖 {fusion.market.categories} 个类目 · {fusion.market.min_date} ~ {fusion.market.max_date}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => api.downloadTemplateOrDataset("market")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-blue-600" />
              下载大盘数据 CSV 模板
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              {uploading === "market" ? "导入中..." : "上传大盘宏观 CSV"}
              <input
                type="file"
                accept=".csv"
                className="hidden"
                onChange={(e) => handleUpload("market", e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
        </div>
      </div>

      {uploadMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 flex-none text-emerald-600" />
          <span>{uploadMsg}</span>
        </div>
      )}

      {/* Section 2: Supabase Read-Only Incremental Refresh & Dataset Export */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Database className="h-4 w-4 text-emerald-600" />
              OpsPilots Supabase 只读增量同步
            </div>
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              RLS 鉴权只读 · 零写入生产库
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            数据源：<span className="font-mono text-slate-700">{overview?.supabase_url}</span> ·
            仅使用 Publishable Key 与您的 OpsPilot 内部账号登录态拉取最新日销增量至本地 SQLite 特征仓。
          </p>

          <form onSubmit={handleSupabaseSync} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                OpsPilot 邮箱账号
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                账号密码（仅本次会话使用）
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                增量拉取起始日期
              </label>
              <input
                type="date"
                value={sinceDate}
                onChange={(e) => setSinceDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="submit"
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "正在增量拉取..." : "执行只读增量刷新"}
              </button>

              <a
                href="/api/export/dataset?limit_rows=80000"
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Download className="h-3.5 w-3.5" />
                导出全量建模特征表 CSV（含 y_1d / y_7d）
              </a>
            </div>
          </form>

          {syncMsg && (
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 border border-slate-200">
              {syncMsg}
            </div>
          )}
        </div>

        {/* Sync History Logs */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-5">
          <div className="text-sm font-bold text-slate-900">本地特征仓同步记录</div>
          <div className="mt-3 space-y-2.5 max-h-60 overflow-y-auto">
            {(overview?.sync_logs ?? []).map((log) => (
              <div
                key={log.id}
                className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-800">{log.source}</span>
                  <span className="text-[11px] text-slate-400">{log.finished_at}</span>
                </div>
                <div className="mt-1 text-slate-600">{log.message}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
