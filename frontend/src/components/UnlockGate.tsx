import React, { useState } from "react";
import { Eye, EyeOff, Flame, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { unlockStaticSnapshot } from "../staticStore";

interface Props {
  onUnlocked: () => void;
}

export const UnlockGate: React.FC<Props> = ({ onUnlocked }) => {
  const [passcode, setPasscode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setLoading(true);
    setError("");
    try {
      await unlockStaticSnapshot(passcode);
      try {
        sessionStorage.setItem("sls_passcode_cache", passcode.trim());
      } catch {
        // ignore
      }
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "解密失败，请核对访问口令。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f6f8] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-7 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
            <Flame className="h-6 w-6 text-rose-400" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900">
              款式生命周期与起量预测看板
            </h1>
            <p className="text-xs text-slate-500">外网安全加密访问门禁 · Top 100 轻量版</p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
          <div className="flex items-center gap-1.5 font-semibold text-emerald-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            端到端 AES-256-GCM 静态加密保护
          </div>
          <p className="mt-1 leading-relaxed text-emerald-800/80">
            仓库内不包含任何明文数据库或销售明细；所有业务快照均经 PBKDF2-SHA256 + AES-256-GCM 加密，仅在您输入口令后于当前浏览器内存中实时解密。
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              请输入访问口令
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type={showCode ? "text" : "password"}
                required
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="输入团队访问口令..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2.5 pl-10 pr-10 font-mono text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCode((v) => !v)}
                className="absolute right-2.5 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-700"
                title={showCode ? "隐藏口令" : "显示口令"}
              >
                {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {loading ? "正在浏览器端解密快照..." : "解锁进入看板"}
          </button>
        </form>
      </div>
    </div>
  );
};
