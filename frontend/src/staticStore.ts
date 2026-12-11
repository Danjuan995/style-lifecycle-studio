import type {
  AnnotationItem,
  FusionStatusResponse,
  ModelLatestResponse,
  OverviewResponse,
  RadarItem,
  StyleDetailResponse,
} from "./types";

export interface EncryptedEnvelope {
  v: number;
  alg: string;
  kdf: string;
  iterations: number;
  compressed?: string;
  salt: string;
  iv: string;
  data: string;
  generated_at?: string;
}

export interface StaticSnapshotBundle {
  mode: string;
  top_n: number;
  overview: OverviewResponse;
  radar_items: RadarItem[];
  style_details: Record<string, StyleDetailResponse>;
  latest_model: ModelLatestResponse;
  fusion_status: FusionStatusResponse;
}

const LOCAL_ANN_KEY = "sls_static_annotations_v1";

let activeBundle: StaticSnapshotBundle | null = null;
let cachedEnvelope: EncryptedEnvelope | null = null;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function gunzipBytes(bytes: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器不支持 DecompressionStream，请升级至最新版 Chrome / Edge / Safari。");
  }
  const ds = new DecompressionStream("gzip");
  const writer = ds.writable.getWriter();
  writer.write(bytes as unknown as BufferSource);
  writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new TextDecoder("utf-8").decode(ab);
}

export async function fetchEncryptedEnvelope(): Promise<EncryptedEnvelope> {
  if (cachedEnvelope) return cachedEnvelope;
  const resp = await fetch("./snapshot.enc.json", { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`未找到加密数据快照 snapshot.enc.json (HTTP ${resp.status})`);
  }
  cachedEnvelope = (await resp.json()) as EncryptedEnvelope;
  return cachedEnvelope;
}

export async function unlockStaticSnapshot(passcode: string): Promise<StaticSnapshotBundle> {
  const env = await fetchEncryptedEnvelope();
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(passcode.trim()),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: b64ToBytes(env.salt) as unknown as BufferSource,
      iterations: env.iterations || 200000,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(env.iv) as unknown as BufferSource },
      aesKey,
      b64ToBytes(env.data) as unknown as BufferSource
    );
  } catch {
    throw new Error("访问口令不正确，无法解密数据快照。");
  }

  const plainBytes = new Uint8Array(decryptedBuf);
  const jsonText =
    env.compressed === "gzip"
      ? await gunzipBytes(plainBytes)
      : new TextDecoder("utf-8").decode(plainBytes);

  activeBundle = JSON.parse(jsonText) as StaticSnapshotBundle;
  return activeBundle;
}

export function getStaticBundle(): StaticSnapshotBundle | null {
  return activeBundle;
}

export function lockStaticBundle(): void {
  activeBundle = null;
}

export function getLocalAnnotations(): AnnotationItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_ANN_KEY);
    return raw ? (JSON.parse(raw) as AnnotationItem[]) : [];
  } catch {
    return [];
  }
}

export function addLocalAnnotation(payload: {
  style_no: string;
  event_date: string;
  event_type: string;
  surge_override: number | null;
  note: string;
}): AnnotationItem {
  const list = getLocalAnnotations();
  const item: AnnotationItem = {
    id: Date.now(),
    style_no: payload.style_no,
    event_date: payload.event_date,
    event_type: payload.event_type,
    surge_override: payload.surge_override,
    note: payload.note.trim(),
    source: "manual",
    created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
  };
  list.unshift(item);
  localStorage.setItem(LOCAL_ANN_KEY, JSON.stringify(list));
  return item;
}

export function deleteLocalAnnotation(id: number): void {
  const list = getLocalAnnotations().filter((a) => a.id !== id);
  localStorage.setItem(LOCAL_ANN_KEY, JSON.stringify(list));
}

export function triggerDownloadText(filename: string, content: string, mime = "text/csv;charset=utf-8") {
  const blob = new Blob(["\ufeff" + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
