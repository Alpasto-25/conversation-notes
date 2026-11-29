import type { AnalysisRequest } from "../shared/types";
import { ProviderError, analysisFailureDetails } from "../shared/provider-contract";
import { evaluateWithDeepseekRepair, evaluateCausalDeepseek, nativeDeepseekPayload, type DeepseekRequest } from "../shared/deepseek";
import { isOfficialProviderUrl } from "../shared/provider-guides";
import { providerName } from "../shared/models";
import { normalizeOpenRouterResult, screenshotInputSchema, SCREENSHOT_PROVIDERS, parseScreenshotText, type ScreenshotProvider } from '../shared/openrouter';
import { validateReturnedUsage } from '../shared/provider-contract';
import type { AnalysisUsage } from '../shared/usage';
import {
  RELEASES_URL,
  QUARK_DOWNLOAD_URL,
  isAllowedUpdateAssetUrl,
  resolveReleaseDownload,
  type BuildInfo,
  type UpdateDownloadSpec,
} from "../shared/updates";
import { analyzeSemantics, semanticFailureDetails, semanticGuidanceSchema, type SemanticRequest } from '../shared/semantics';
import { analyzeJevSemantics } from '../shared/semantic-judgment';
import type { AnalysisConfiguration } from '../shared/analysis-mode';
export { semanticConfiguration } from '../shared/analysis-mode';

declare const __APP_BUILD_INFO__: BuildInfo;
// Vite injects the real build info; only unit tests that import this module see the stub.
export const APP_BUILD: BuildInfo = typeof __APP_BUILD_INFO__ === "undefined"
  ? { schema: 1, platform: "web", version: "0.0.0", buildId: "test-build-00000000", builtAt: "2026-01-01T00:00:00.000Z" }
  : __APP_BUILD_INFO__;

// Vite injects import.meta.env; outside a Vite build (unit tests) it is absent.
export const isMobile = import.meta.env?.MODE === "mobile";
export const isDesktop = import.meta.env?.MODE === "desktop";
export const isNative = isMobile || isDesktop;
export type ApiStatus = AnalysisConfiguration;
type NativeBridge = {
  call(id: string, method: string, payload: string): void;
  cancel(id: string): void;
};
export type UpdateDownloadProgress = { received: number; total: number };
type DesktopMessage = { id: string; ok?: boolean; value?: unknown; progress?: UpdateDownloadProgress };
type DesktopWebView = {
  postMessage(value: unknown): void;
  addEventListener(name: "message", callback: (event: { data: DesktopMessage }) => void): void;
};
declare global {
  interface Window {
    chrome?: { webview?: DesktopWebView };
    DialogueNative?: NativeBridge;
    __dialogueNativeResolve?: (id: string, ok: boolean, value: unknown) => void;
    __dialogueNativeProgress?: (id: string, progress: UpdateDownloadProgress) => void;
    __notebookBack?: () => boolean;
  }
}
if (isDesktop && window.chrome?.webview) {
  const webview = window.chrome.webview;
  window.DialogueNative = {
    call: (id, method, payload) => webview.postMessage({ id, method, payload: JSON.parse(payload) }),
    cancel: (id) => webview.postMessage({ id, method: "cancel" }),
  };
  webview.addEventListener("message", ({ data }) => {
    if (data.progress) window.__dialogueNativeProgress?.(data.id, data.progress);
    else window.__dialogueNativeResolve?.(data.id, Boolean(data.ok), data.value);
  });
}
const pending = new Map<
  string,
  {
    resolve: (value: unknown) => void;
    reject: (error: unknown) => void;
    onProgress?: (progress: UpdateDownloadProgress) => void;
  }
>();
if (isNative) {
  window.__dialogueNativeProgress = (id, progress) => {
    pending.get(id)?.onProgress?.(progress);
  };
  window.__dialogueNativeResolve = (id, ok, value) => {
    const request = pending.get(id);
    if (!request) return;
    if (ok) request.resolve(value);
    else {
      const error = value as { status?: number; error?: string; code?: unknown };
      request.reject(
        new ProviderError(
          error.status || 502,
          error.error || "请求失败，请重试。",
          error.code === 'max_tokens_exceeded' || error.code === 'openrouter_decision_refused' ? error.code : undefined,
        ),
      );
    }
  };
}
function nativeCall<T>(
  method: string,
  payload: unknown = {},
  signal?: AbortSignal,
  timeout = 90000,
  onProgress?: (progress: UpdateDownloadProgress) => void,
): Promise<T> {
  const bridge = window.DialogueNative;
  if (!bridge)
    return Promise.reject(new Error("请在已安装的对话手记应用中使用此功能。"));
  const id = crypto.randomUUID();
  return new Promise<T>((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      pending.delete(id);
    };
    const abort = () => {
      bridge.cancel(id);
      finish();
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      bridge.cancel(id);
      finish();
      const request = payload as { provider?: string; purpose?: string } | null;
      const platform = method === "evaluate" ? providerName(request?.purpose === "semantics" ? "deepseek" : request?.provider) : "";
      reject(new Error(method === "exportNotes" ? "保存等待超时，请重新导出。" : `${platform ? `${platform}：` : ""}连接超时，请检查网络后重试。`));
    }, timeout);
    pending.set(id, {
      onProgress,
      resolve: (value) => {
        finish();
        resolve((method === 'evaluate' ? normalizeOpenRouterResult(value) : value) as T);
      },
      reject: (error) => {
        finish();
        reject(error);
      },
    });
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    try {
      bridge.call(id, method, JSON.stringify(payload));
    } catch {
      finish();
      reject(new Error("应用服务未响应，请重新打开应用。"));
    }
  });
}
export async function getApiStatus(): Promise<ApiStatus> {
  if (isNative) return nativeCall<ApiStatus>("status");
  const response = await fetch("/api/health");
  if (!response.ok) throw new Error("本机服务未响应");
  return response.json();
}
export async function recognizeScreenshot(image: string, selfSide: 'right' | 'left', signal: AbortSignal, provider: ScreenshotProvider = 'openrouter'): Promise<{
  usage: AnalysisUsage; messages?: { sender: 'self' | 'other'; text: string }[]; warnings?: string[]; error?: string;
}> {
  const payload = screenshotInputSchema.parse({ image, selfSide, provider });
  const started = performance.now(), started_at = new Date().toISOString();
  const base = { purpose: 'screenshot' as const, provider, model: SCREENSHOT_PROVIDERS[provider].model,
    run_id: crypto.randomUUID(), started_at, local_targets: 0 };
  let usage: AnalysisUsage;
  let raw: any;
  try {
    if (isNative) raw = await nativeCall('recognizeScreenshot', payload, signal, 90000);
    else {
      const response = await fetch('/api/screenshot', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal });
      if (!response.ok) throw new ProviderError(response.status, (await response.json()).error || '截图识别失败。');
      raw = await response.json();
    }
    const normalized = (provider === 'openrouter' ? normalizeOpenRouterResult(raw) : raw) as any;
    const tokens = validateReturnedUsage({ ...normalized?.usage, input_tokens: raw?.usage?.prompt_tokens,
      output_tokens: raw?.usage?.completion_tokens });
    usage = { ...base, ...tokens, ...(typeof raw?.model === 'string' && raw.model.length <= 80 ? { model: raw.model } : {}),
      requests: tokens.requests ?? 1, status: 'complete', elapsed_ms: Math.round(performance.now() - started), finished_at: new Date().toISOString() };
  } catch (error) {
    usage = { ...base, status: signal.aborted ? 'paused' : 'partial', input_tokens: 0, output_tokens: 0, requests: 0, unreported_batches: 1,
      elapsed_ms: Math.round(performance.now() - started), finished_at: new Date().toISOString() };
    return { usage, error: signal.aborted ? '已停止识别；未返回的用量请以平台账单为准。' : error instanceof Error ? error.message : '截图识别失败。' };
  }
  try {
    if (raw?.choices?.[0]?.finish_reason !== 'stop') throw new Error('截图内容过长或识别被中断；未导入不完整记录，请分段截图后重试。');
    const result = parseScreenshotText(raw.choices[0].message.content);
    return { usage, ...result };
  } catch (error) { return { usage: { ...usage, status: 'partial' }, error: error instanceof Error ? error.message : '截图识别返回不完整。' }; }
}
export function saveMobileConfig(provider: string, apiKey: string, model?: string, activate = true) {
  return nativeCall<ApiStatus>("configure", { provider, apiKey, model, activate });
}
export async function semanticsFetch(input: SemanticRequest, signal: AbortSignal) {
  if (!isNative) return fetch('/api/semantics', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input), signal });
  try {
    const { requestSchema } = await import('../shared/analysis-core');
    const valid = requestSchema.safeParse(input);
    if (!valid.success) throw new ProviderError(400, '补充分析的聊天结构或长度不符合要求。');
    if (input.jevJudgments !== undefined && !semanticGuidanceSchema.safeParse(input.jevJudgments).success) throw new ProviderError(400, 'Jev 判断格式不符合要求。');
    return Response.json(await analyzeSemantics({ ...valid.data, ...(input.jevJudgments !== undefined ? { jevJudgments: input.jevJudgments } : {}) }, (payload, requestSignal) => nativeCall('evaluate', payload, requestSignal), signal));
  } catch (error) {
    if (signal.aborted) throw error;
    return Response.json({ error: error instanceof Error ? error.message : '补充分析失败，请重试。', ...semanticFailureDetails(error) },
      { status: error instanceof ProviderError ? error.status : 502 });
  }
}
export async function jevJudgmentFetch(input: AnalysisRequest, provider: string, signal: AbortSignal) {
  if (!isNative) return fetch('/api/semantic-judgment', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, judgeProvider: provider }), signal });
  try {
    const { requestSchema } = await import('../shared/analysis-core');
    const valid = requestSchema.safeParse(input);
    if (!valid.success) throw new ProviderError(400, '策略判断的聊天结构不符合要求。');
    return Response.json(await analyzeJevSemantics(valid.data, provider, (payload, requestSignal) => nativeCall('evaluate', payload, requestSignal), signal));
  } catch (error) {
    if (signal.aborted) throw error;
    return Response.json({ error: error instanceof Error ? error.message : 'Jev 策略判断失败。',
      ...(error instanceof ProviderError && error.providerCode ? { code: error.providerCode } : {}) }, { status: error instanceof ProviderError ? error.status : 502 });
  }
}
export function setNativeAppearance(theme: "system" | "light" | "dark") {
  return nativeCall("setAppearance", { theme });
}
export function importDesktopConfig() {
  return nativeCall<ApiStatus | null>("importConfig");
}
export async function exportNotes(format: "png" | "txt", data: string, page = 1, share = false) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0,15).replace("T", "-");
  const name = `conversation-notes-${stamp}${format === "png" ? `-p${page}` : ""}.${format}`;
  const encoded = format === "png" ? data.replace(/^data:image\/png;base64,/, "") : (() => {
    const bytes = new TextEncoder().encode(data); let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i+8192));
    return btoa(binary);
  })();
  if (encoded.length > 1866668) throw new Error("内容较多，请减少所选消息后导出。");
  if (isNative) return nativeCall<{ saved?: boolean; opened?: boolean; cancelled?: boolean }>("exportNotes", { action:share ? "share" : "save", format, name, data:encoded }, undefined, 300000);
  const blob = format === "png" ? await (await fetch(data)).blob() : new Blob([data], {type:"text/plain;charset=utf-8"});
  const link = document.createElement("a"), url = URL.createObjectURL(blob);
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { saved:true };
}
export async function exportBackup(data: string) {
  return exportDocument(new TextEncoder().encode(data), 'backup', 'json', 'application/json');
}
export function exportReport(data: string) { return exportDocument(new TextEncoder().encode(data), 'report', 'md', 'text/markdown'); }
export function exportImageArchive(bytes: Uint8Array) { return exportDocument(bytes, 'images', 'zip', 'application/zip'); }
async function exportDocument(bytes: Uint8Array, kind: 'backup' | 'report' | 'images', extension: string, mime: string) {
  if (!bytes.length || bytes.length > 64 * 1024 * 1024) throw new Error('导出文件需小于 64 MB。');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15).replace('T', '-');
  const name = `conversation-notes-${kind}-${stamp}.${extension}`;
  if (!isNative) {
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    const link = document.createElement('a'); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); return { saved: true };
  }
  const { token } = await nativeCall<{ token: string }>('backupBegin', { name, size: bytes.length });
  try {
    for (let offset = 0, index = 0; offset < bytes.length; offset += 196608, index++) {
      let binary = ''; const chunk = bytes.subarray(offset, offset + 196608);
      for (let at = 0; at < chunk.length; at += 8192) binary += String.fromCharCode(...chunk.subarray(at, at + 8192));
      await nativeCall('backupChunk', { token, index, data: btoa(binary) });
    }
    return await nativeCall<{ saved?: boolean; cancelled?: boolean }>('backupSave', { token }, undefined, 300000);
  } finally { await nativeCall('backupCancel', { token }).catch(() => {}); }
}
export function openOfficialProviderPage(url: string) {
  if (!isOfficialProviderUrl(url)) return Promise.reject(new Error("只允许打开已核对的供应商官方入口。"));
  return nativeCall<{ opened: boolean }>("openExternal", { url });
}
export async function checkUpdates(signal?: AbortSignal, fresh = false): Promise<unknown> {
  if (isNative) return nativeCall("checkUpdates", fresh ? { fresh: true } : {}, signal);
  const response = await fetch(`/api/updates${fresh ? "?fresh=1" : ""}`, { signal, credentials: "omit", cache: "no-store" });
  if (!response.ok) throw new Error("更新检查暂不可用，请检查网络后重试，也可直接前往夸克网盘下载。");
  return response.json();
}
export type UpdateDownloadOutcome = {
  saved: boolean;
  asset: string;
  location?: string;
  bytes?: number;
  sha256?: string;
  canInstall?: boolean;
  canReveal?: boolean;
  browserOpened?: boolean;
};
export async function downloadUpdatePackage(
  knownSpec?: UpdateDownloadSpec,
  onProgress?: (progress: UpdateDownloadProgress) => void,
  signal?: AbortSignal,
): Promise<UpdateDownloadOutcome> {
  const targetPlatform: "windows" | "android" =
    APP_BUILD.platform === "android" ||
    (APP_BUILD.platform === "web" && typeof navigator !== "undefined" && /android/i.test(navigator.userAgent))
      ? "android"
      : "windows";
  const spec =
    knownSpec && isAllowedUpdateAssetUrl(knownSpec.url, targetPlatform, knownSpec.version)
      ? knownSpec
      : resolveReleaseDownload(await checkUpdates(signal, false), targetPlatform);
  if (isNative) {
    return nativeCall<UpdateDownloadOutcome>(
      "downloadUpdate",
      { asset: spec.asset, url: spec.url, ...(spec.sha256 ? { sha256: spec.sha256 } : {}) },
      signal,
      600000,
      onProgress,
    );
  }
  const link = document.createElement("a");
  link.href = spec.url;
  link.download = spec.asset;
  link.rel = "noopener noreferrer";
  link.click();
  return { saved: true, asset: spec.asset, location: "浏览器下载列表", browserOpened: true };
}
export function openDownloadedUpdate(): Promise<{ opened: boolean; needsPermission?: boolean }> {
  return nativeCall("openDownloadedUpdate");
}
export function revealDownloadedUpdate(): Promise<{ opened: boolean }> {
  return nativeCall("revealDownloadedUpdate");
}
export function openReleasePage(): Promise<unknown> {
  if (isNative) return nativeCall("openRelease");
  window.open(RELEASES_URL, "_blank", "noopener,noreferrer");
  return Promise.resolve();
}
export function openQuarkDownloadPage(): Promise<unknown> {
  if (isNative) return nativeCall("openQuark");
  window.open(QUARK_DOWNLOAD_URL, "_blank", "noopener,noreferrer");
  return Promise.resolve();
}
export async function checkMobileConnection(provider?: string) {
  const questions = {
    color: {
      type: "choice" as const,
      instructions: "What color is the sky in the text?",
      criteria: { blue: null, red: null },
    },
    clarity: {
      type: "score" as const,
      instructions: "How explicit is the sky color?",
      criteria: ["Not mentioned", "Implied", "Explicitly stated"] as [
        string,
        string,
        string,
      ],
    },
    mentioned: {
      type: "noul" as const,
      instructions: "Does the text mention the sky?",
    },
  };
  // The test must hit the platform picked in the settings, not whatever is
  // currently active; without a purpose the native layer falls back to the active one.
  const result = await evaluateWithDeepseekRepair({
      state: "This is a connection test. The sky is blue.",
      questions,
    }, (payload, signal) => nativeCall("evaluate", { ...nativeDeepseekPayload(payload), purpose: "primary", ...(provider ? { provider } : {}) }, signal));
  return { provider: provider || '', name: providerName(provider), model: result.model };
}
export async function analysisFetch(job: AnalysisRequest, signal: AbortSignal, provider?: string) {
  if (!isNative)
    return fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(provider ? { ...job, analysisProvider: provider } : job),
      signal,
    });
  try {
    const { analyzeWithEvaluator, requestSchema } =
      await import("../shared/analysis-core");
    const valid = requestSchema.safeParse(job);
    if (!valid.success)
      return Response.json(
        { error: "聊天结构或长度不符合要求，请校正后重试" },
        { status: 400 },
      );
    const result = await analyzeWithEvaluator(
      valid.data,
      async (payload, requestSignal) => {
        const status = await getApiStatus();
        const selected = provider ?? status.provider;
        const routed = (request: object) => provider ? { ...request, purpose: 'primary', provider } : request;
        const evaluateOnce = (request: DeepseekRequest, signal?: AbortSignal) => nativeCall("evaluate", routed(nativeDeepseekPayload(request)), signal);
        return selected === "deepseek" ? evaluateCausalDeepseek(payload, evaluateOnce, requestSignal)
          : evaluateWithDeepseekRepair(payload, (request, signal) => nativeCall("evaluate", routed(request), signal), requestSignal);
      },
      signal,
    );
    return Response.json(result);
  } catch (error) {
    if (signal.aborted) throw error;
    return Response.json(
      {
        error: error instanceof Error ? error.message : "分析失败，请重试。",
        ...analysisFailureDetails(error),
      },
      { status: error instanceof ProviderError ? error.status : 502 },
    );
  }
}
