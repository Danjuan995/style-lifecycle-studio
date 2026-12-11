import type {
  FusionStatusResponse,
  ModelLatestResponse,
  OverviewResponse,
  RadarItem,
  StyleDetailResponse,
  SurgeConfig,
} from "./types";
import {
  addLocalAnnotation,
  deleteLocalAnnotation,
  getLocalAnnotations,
  getStaticBundle,
  triggerDownloadText,
} from "./staticStore";

let runtimeMode: "backend" | "static" = "backend";

export function setRuntimeMode(mode: "backend" | "static") {
  runtimeMode = mode;
}

export function isStaticMode(): boolean {
  return runtimeMode === "static";
}

export async function detectRuntimeMode(): Promise<"backend" | "static"> {
  const host = window.location.hostname;
  const isLocal = host === "127.0.0.1" || host === "localhost";
  if (isLocal) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      const res = await fetch("/api/overview", { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        runtimeMode = "backend";
        return "backend";
      }
    } catch {
      // fall through to static mode
    }
  }
  runtimeMode = "static";
  return "static";
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      msg = body.detail || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getOverview: async (): Promise<OverviewResponse> => {
    if (runtimeMode === "static") {
      const b = getStaticBundle();
      if (!b) throw new Error("请先解锁加密快照");
      const localAnns = getLocalAnnotations();
      return {
        ...b.overview,
        data_summary: {
          ...b.overview.data_summary,
          total_annotations: b.overview.data_summary.total_annotations + localAnns.length,
          manual_annotations: b.overview.data_summary.manual_annotations + localAnns.length,
        },
      };
    }
    return req<OverviewResponse>("/api/overview");
  },

  getRadar: async (params: {
    search?: string;
    stage?: string;
    supplier?: string;
    only_recent_days?: number;
    min_stock?: number;
    sort_by?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ total: number; items: RadarItem[] }> => {
    if (runtimeMode === "static") {
      const b = getStaticBundle();
      if (!b) throw new Error("请先解锁加密快照");
      const localAnns = getLocalAnnotations();
      const localCountMap = new Map<string, number>();
      localAnns.forEach((a) =>
        localCountMap.set(a.style_no, (localCountMap.get(a.style_no) || 0) + 1)
      );

      let list = b.radar_items.map((it) => ({
        ...it,
        annotation_count: it.annotation_count + (localCountMap.get(it.style_no) || 0),
      }));

      if (params.search?.trim()) {
        const kw = params.search.trim().toLowerCase();
        list = list.filter(
          (i) =>
            i.style_no.toLowerCase().includes(kw) ||
            i.product_name.toLowerCase().includes(kw) ||
            i.supplier_name.toLowerCase().includes(kw)
        );
      }
      if (params.stage && params.stage !== "ALL") {
        list = list.filter((i) => i.lifecycle_stage === params.stage);
      }
      if (params.supplier && params.supplier !== "ALL") {
        list = list.filter((i) => i.supplier_name === params.supplier);
      }
      if (params.min_stock && params.min_stock > 0) {
        list = list.filter((i) => i.current_stock >= params.min_stock!);
      }

      const sortBy = params.sort_by || "prob_7d";
      list.sort((a, bItem) => {
        const av = Number((a as unknown as Record<string, unknown>)[sortBy] ?? 0);
        const bv = Number((bItem as unknown as Record<string, unknown>)[sortBy] ?? 0);
        return bv - av;
      });

      const offset = params.offset || 0;
      const limit = params.limit || 100;
      return { total: list.length, items: list.slice(offset, offset + limit) };
    }

    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    });
    return req<{ total: number; items: RadarItem[] }>(`/api/radar?${qs.toString()}`);
  },

  getStyleDetail: async (styleNo: string): Promise<StyleDetailResponse> => {
    if (runtimeMode === "static") {
      const b = getStaticBundle();
      if (!b) throw new Error("请先解锁加密快照");
      const detail = b.style_details[styleNo];
      if (!detail) {
        throw new Error(`轻量看板版仅内置 Top ${b.top_n} 款详情，款号 ${styleNo} 请在本地完整版查看。`);
      }
      const localAnns = getLocalAnnotations().filter((a) => a.style_no === styleNo);
      return {
        ...detail,
        annotations: [...localAnns, ...detail.annotations],
      };
    }
    return req<StyleDetailResponse>(`/api/styles/${encodeURIComponent(styleNo)}`);
  },

  createAnnotation: async (payload: {
    style_no: string;
    event_date: string;
    event_type: string;
    surge_override: number | null;
    note: string;
  }) => {
    if (runtimeMode === "static") {
      const ann = addLocalAnnotation(payload);
      return { status: "ok", annotation: ann };
    }
    return req("/api/annotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  deleteAnnotation: async (id: number) => {
    if (runtimeMode === "static") {
      deleteLocalAnnotation(id);
      return { status: "ok", deleted_id: id };
    }
    return req(`/api/annotations/${id}`, { method: "DELETE" });
  },

  getLatestModel: async (): Promise<ModelLatestResponse> => {
    if (runtimeMode === "static") {
      const b = getStaticBundle();
      if (!b) throw new Error("请先解锁加密快照");
      return b.latest_model;
    }
    return req<ModelLatestResponse>("/api/model/latest");
  },

  trainModel: async (config: SurgeConfig) => {
    if (runtimeMode === "static") {
      throw new Error("当前为外网静态看板模式，实时重训请在本地运行 start.ps1 启动 Python 引擎后执行。");
    }
    return req("/api/model/train", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
  },

  getFusionStatus: async (): Promise<FusionStatusResponse> => {
    if (runtimeMode === "static") {
      const b = getStaticBundle();
      if (!b) throw new Error("请先解锁加密快照");
      return b.fusion_status;
    }
    return req<FusionStatusResponse>("/api/fusion/status");
  },

  uploadFusionCsv: async (kind: "douyin" | "market", file: File) => {
    if (runtimeMode === "static") {
      throw new Error("当前为外网静态看板模式，导入 CSV 并参与重训请在本地完整版执行。");
    }
    const fd = new FormData();
    fd.append("file", file);
    return req<{ status: string; rows_imported: number }>(`/api/fusion/${kind}`, {
      method: "POST",
      body: fd,
    });
  },

  syncSupabase: async (payload: { email: string; password: string; since_date?: string }) => {
    if (runtimeMode === "static") {
      throw new Error("当前为外网静态看板模式，增量刷新本地特征仓请在本地完整版执行并重新发布加密快照。");
    }
    return req<{
      status: string;
      since_date: string;
      raw_rows_fetched: number;
      style_day_rows_upserted: number;
      days_updated: number;
      latest_date: string;
    }>("/api/sync/supabase", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  downloadTemplateOrDataset: (kind: "douyin" | "market" | "style" | "annotations", styleNo?: string) => {
    if (runtimeMode !== "static") {
      if (kind === "douyin" || kind === "market") {
        window.location.href = `/api/fusion/template/${kind}`;
      } else if (kind === "style" && styleNo) {
        window.location.href = `/api/export/dataset?style_no=${encodeURIComponent(styleNo)}`;
      }
      return;
    }

    if (kind === "douyin") {
      triggerDownloadText(
        "template_douyin_clicks.csv",
        "date,style_no,account_name,impressions,clicks,ctr,add_to_cart,live_views,gmv\n2026-12-10,STYLE001,官方旗舰店,185000,9200,0.0497,1450,42000,128500\n"
      );
    } else if (kind === "market") {
      triggerDownloadText(
        "template_market_macro.csv",
        "date,category,market_index,search_heat,category_gmv_index,temperature_c,is_holiday\n2026-12-10,外套,118.5,8420,125.0,9.5,0\n"
      );
    } else if (kind === "style" && styleNo) {
      const b = getStaticBundle();
      const d = b?.style_details[styleNo];
      if (!d) return;
      const header = "date,pay_qty,net_qty,refund_qty,active_shops,restock_qty,baseline_7d,surge_threshold,is_surge,wave_id,pred_prob_1d,pred_prob_7d";
      const rows = d.series.map((r) =>
        [
          r.date,
          r.pay_qty,
          r.net_qty,
          r.refund_qty,
          r.active_shops,
          r.restock_qty,
          r.baseline_7d,
          r.surge_threshold,
          r.is_surge,
          r.wave_id,
          r.pred_prob_1d,
          r.pred_prob_7d,
        ].join(",")
      );
      triggerDownloadText(`lifecycle_${styleNo}.csv`, [header, ...rows].join("\n"));
    } else if (kind === "annotations") {
      const anns = getLocalAnnotations();
      triggerDownloadText(
        "lifecycle_web_annotations.json",
        JSON.stringify(anns, null, 2),
        "application/json;charset=utf-8"
      );
    }
  },
};
