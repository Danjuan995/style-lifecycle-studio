import React, { lazy, Suspense, useEffect, useState } from "react";
import {
  Database,
  Flame,
  LineChart,
  Lock,
  Radar,
  Sliders,
} from "lucide-react";
import { api, detectRuntimeMode, isStaticMode } from "./api";
import { lockStaticBundle, unlockStaticSnapshot } from "./staticStore";
import type { OverviewResponse } from "./types";
import { SurgeRadarView } from "./components/SurgeRadarView";
import { UnlockGate } from "./components/UnlockGate";

// 雷达首页无需下载详情页和模型实验室的图表库。
const StyleCollectorView = lazy(() => import("./components/StyleCollectorView").then(m => ({ default: m.StyleCollectorView })));
const ModelLabView = lazy(() => import("./components/ModelLabView").then(m => ({ default: m.ModelLabView })));
const DataFusionView = lazy(() => import("./components/DataFusionView").then(m => ({ default: m.DataFusionView })));

type TabId = "radar" | "collector" | "model" | "fusion";

export default function App() {
  const [booting, setBooting] = useState(true);
  const [locked, setLocked] = useState(false);
  const [tab, setTab] = useState<TabId>("radar");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [selectedStyle, setSelectedStyle] = useState<string>("");

  const loadInitialData = async () => {
    try {
      const [ov, rd] = await Promise.all([
        api.getOverview(),
        api.getRadar({ only_recent_days: 60, sort_by: "prob_7d", limit: 1 }),
      ]);
      setOverview(ov);
      if (rd.items.length > 0 && !selectedStyle) {
        setSelectedStyle(rd.items[0].style_no);
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    (async () => {
      const mode = await detectRuntimeMode();
      if (mode === "backend") {
        setLocked(false);
        await loadInitialData();
        setBooting(false);
        return;
      }

      // Static mode: attempt auto-unlock if passcode cached in current tab's sessionStorage
      try {
        const cached = sessionStorage.getItem("sls_passcode_cache");
        if (cached) {
          await unlockStaticSnapshot(cached);
          setLocked(false);
          await loadInitialData();
          setBooting(false);
          return;
        }
      } catch {
        sessionStorage.removeItem("sls_passcode_cache");
      }
      setLocked(true);
      setBooting(false);
    })();
  }, []);

  const handleUnlocked = async () => {
    setLocked(false);
    await loadInitialData();
  };

  const handleLockOut = () => {
    try {
      sessionStorage.removeItem("sls_passcode_cache");
    } catch {
      // ignore
    }
    lockStaticBundle();
    setOverview(null);
    setSelectedStyle("");
    setLocked(true);
  };

  const handleOpenStyle = (styleNo: string) => {
    setSelectedStyle(styleNo);
    setTab("collector");
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8] text-sm text-slate-500">
        正在初始化款式生命周期预测工作台...
      </div>
    );
  }

  if (locked) {
    return <UnlockGate onUnlocked={handleUnlocked} />;
  }

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: "radar", label: "起量概率雷达", icon: <Radar className="h-4 w-4" /> },
    { id: "collector", label: "单款生命周期采集与标注", icon: <LineChart className="h-4 w-4" /> },
    { id: "model", label: "模型实验室与回测", icon: <Sliders className="h-4 w-4" /> },
    { id: "fusion", label: "多源融合与同步", icon: <Database className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#f5f6f8] text-slate-900">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
              <Flame className="h-5 w-5 text-rose-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
                  款式生命周期采集与起量预测工作台
                </h1>
                {isStaticMode() && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200">
                    加密轻量版 · Top100
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                本地仓销售特征引擎 · 数据截至{" "}
                <span className="font-mono font-semibold text-slate-700">
                  {overview?.data_summary?.max_date ?? "—"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    tab === item.id
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            {isStaticMode() && (
              <button
                onClick={handleLockOut}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                title="清空浏览器解密状态并锁定看板"
              >
                <Lock className="h-3.5 w-3.5" />
                锁定
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        <Suspense fallback={<p role="status" className="py-6 text-center text-sm text-slate-500">正在加载页面…</p>}>
          {tab === "radar" && (
            <SurgeRadarView overview={overview} onSelectStyle={handleOpenStyle} />
          )}
          {tab === "collector" && selectedStyle && (
            <StyleCollectorView
              styleNo={selectedStyle}
              onSelectStyle={setSelectedStyle}
              onBack={() => setTab("radar")}
              onAnnotationChanged={loadInitialData}
            />
          )}
          {tab === "model" && <ModelLabView onModelTrained={loadInitialData} />}
          {tab === "fusion" && (
            <DataFusionView overview={overview} onDataUpdated={loadInitialData} />
          )}
        </Suspense>
      </main>
    </div>
  );
}
