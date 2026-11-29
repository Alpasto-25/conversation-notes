import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CheckCircle2, Download, FolderOpen, PackageCheck, X } from "lucide-react";
import {
  QUARK_DOWNLOAD_URL,
  QUARK_EXTRACTION_CODE,
  RELEASES_URL,
  type UpdateResult,
} from "../shared/updates";
import {
  downloadUpdatePackage,
  openDownloadedUpdate,
  openQuarkDownloadPage,
  openReleasePage,
  revealDownloadedUpdate,
  type UpdateDownloadOutcome,
  type UpdateDownloadProgress,
} from "./platform";

function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateDownloads({ result }: { result?: UpdateResult | null }) {
  const [openError, setOpenError] = useState("");
  const [phase, setPhase] = useState<"idle" | "resolving" | "downloading">("idle");
  const [progress, setProgress] = useState<UpdateDownloadProgress>({ received: 0, total: 0 });
  const [outcome, setOutcome] = useState<UpdateDownloadOutcome | null>(null);
  const [permissionHint, setPermissionHint] = useState(false);
  const activeJob = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      activeJob.current?.abort();
      activeJob.current = null;
    },
    [],
  );

  const knownSpec = result?.download;
  const knownSize = knownSpec?.size && knownSpec.size > 0 ? formatBytes(knownSpec.size) : "";
  const totalBytes = progress.total > 0 ? progress.total : knownSpec?.size ?? 0;
  const percent =
    totalBytes > 0
      ? Math.min(100, Math.max(0, Math.round((progress.received / totalBytes) * 100)))
      : null;

  async function startDirectDownload() {
    if (activeJob.current) return;
    const controller = new AbortController();
    activeJob.current = controller;
    setOpenError("");
    setPermissionHint(false);
    setOutcome(null);
    setProgress({ received: 0, total: knownSpec?.size ?? 0 });
    setPhase(knownSpec ? "downloading" : "resolving");
    try {
      const finished = await downloadUpdatePackage(
        knownSpec,
        (next) => {
          setPhase("downloading");
          setProgress(next);
        },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setOutcome(finished);
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError") ||
        (error as { status?: number } | null)?.status === 499
      ) {
        return;
      }
      setOpenError(
        error instanceof Error && error.message
          ? error.message
          : "软件内直接下载暂不可用，请改用下方夸克网盘或 GitHub 发布页下载。",
      );
    } finally {
      if (activeJob.current === controller) activeJob.current = null;
      setPhase("idle");
    }
  }

  function cancelDownload() {
    activeJob.current?.abort();
    activeJob.current = null;
    setPhase("idle");
  }

  async function installNow() {
    setOpenError("");
    try {
      const res = await openDownloadedUpdate();
      setPermissionHint(Boolean(res.needsPermission));
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : "无法打开安装程序，请前往下载文件夹手动安装。");
    }
  }

  async function revealNow() {
    setOpenError("");
    try {
      await revealDownloadedUpdate();
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : "无法打开下载目录。");
    }
  }

  function openExternalChannel(quark: boolean) {
    setOpenError("");
    void (quark ? openQuarkDownloadPage() : openReleasePage()).catch(() =>
      setOpenError("无法打开浏览器，请复制下方下载链接自行访问。"),
    );
  }

  return (
    <div className="update-downloads">
      <div className="update-direct-card">
        {phase !== "idle" ? (
          <div className="update-progress-box" role="status" aria-live="polite">
            <div className="update-progress-meta">
              <strong>{phase === "resolving" ? "正在获取安装包信息…" : "正在软件内下载更新…"}</strong>
              <span>
                {formatBytes(progress.received)}
                {totalBytes > 0 ? ` / ${formatBytes(totalBytes)}${percent !== null ? ` · ${percent}%` : ""}` : ""}
              </span>
            </div>
            <div
              className="update-progress-track"
              role="progressbar"
              aria-label="更新安装包下载进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? undefined}
            >
              <div
                className={`update-progress-fill${percent === null ? " is-indeterminate" : ""}`}
                style={{ width: `${percent ?? 28}%` }}
              />
            </div>
            <div className="update-progress-actions">
              <button type="button" className="secondary update-cancel-btn" onClick={cancelDownload}>
                <X size={15} /> 取消下载
              </button>
            </div>
          </div>
        ) : outcome ? (
          <div className="update-done-box" role="status" aria-live="polite">
            <div className="update-done-head">
              <CheckCircle2 size={17} />
              <div>
                <strong>
                  {outcome.browserOpened
                    ? `已开始浏览器下载：${outcome.asset}`
                    : `下载并完成 SHA-256 校验：${outcome.asset}`}
                </strong>
                {outcome.location && <p>已保存至：{outcome.location}</p>}
              </div>
            </div>
            {permissionHint && (
              <p className="update-permission-hint">
                请在系统设置中允许「对话手记」安装未知应用，返回此处再点一次「立即安装更新」即可；也可直接从手机「下载」目录点击安装。
              </p>
            )}
            <div className="update-actions update-done-actions">
              {outcome.canInstall && (
                <button type="button" className="primary" onClick={() => void installNow()}>
                  <PackageCheck size={16} /> 立即安装更新
                </button>
              )}
              {outcome.canReveal && (
                <button type="button" className="secondary" onClick={() => void revealNow()}>
                  <FolderOpen size={16} /> 打开所在文件夹
                </button>
              )}
              <button type="button" className="secondary" onClick={() => void startDirectDownload()}>
                <Download size={15} /> 重新下载
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="primary update-direct-btn"
            onClick={() => void startDirectDownload()}
          >
            <Download size={16} />
            <span>
              {knownSpec && result?.status === "available"
                ? `软件内直接下载 v${knownSpec.version}`
                : "软件内直接下载安装包"}
              {knownSize ? ` · ${knownSize}` : ""}
            </span>
          </button>
        )}
      </div>

      <div className="update-actions update-channel-row">
        <button type="button" className="secondary" onClick={() => openExternalChannel(true)}>
          <ArrowUpRight size={16} /> 夸克网盘下载
        </button>
        <button type="button" className="secondary" onClick={() => openExternalChannel(false)}>
          <ArrowUpRight size={16} /> GitHub 发布页
        </button>
      </div>

      {openError && (
        <p className="error" role="alert">
          {openError}
        </p>
      )}

      <p className="update-channel-note">
        提取码：<strong className="download-code">{QUARK_EXTRACTION_CODE}</strong> · 覆盖更新保留现有记录，手机端勿先卸载。
      </p>
      <details open={!!openError}>
        <summary>复制下载链接</summary>
        <p className="release-address">夸克：{QUARK_DOWNLOAD_URL}</p>
        <p className="release-address">备用：{RELEASES_URL}</p>
      </details>
    </div>
  );
}
