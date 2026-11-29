import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Heart,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  ACTIONS,
  RELATIONS,
  STAGES,
  statusLabel,
  type LineResult,
  type Message,
  type Overview,
  type Relation,
} from "../shared/types";
import { EMOTIONS, topEmotions } from "../shared/labels";
import { INTENTS, topIntents } from "../shared/intents";
import { REPLY_RATINGS, replyRating } from "../shared/ratings";
import type { Notebook } from "./notebooks";
import type { PersonalNotes } from "./personal-notes";
import { NotebookInsights } from "./NotebookInsights";
import { SemanticDetail } from "./SemanticDetail";
import { ToggleSelect } from "./ToggleSelect";

gsap.registerPlugin(useGSAP);

export type InspectorTab = "overview" | "message" | "notes";
export type SheetDetent = "peek" | "full";

export function ContextInspector({
  open,
  tab,
  detent,
  onTabChange,
  onDetentChange,
  onClose,
  relation,
  onRelationChange,
  relationDisabled,
  modeControl,
  metric,
  value,
  delta,
  romantic,
  quality,
  overview: ov,
  overviewSource,
  overviewFresh,
  messages,
  lines,
  self,
  other,
  selectedMessage,
  selectedIndex,
  onSelectMessage,
  semanticEnabled,
  favorites,
  openFollowupCount,
  manageDisabled,
  onToggleFavorite,
  onEditMessage,
  onReanalyzeMessage,
  onDeleteMessage,
  onLocateMessage,
  onOpenRecords,
  activeNotebook,
  onSavePersonal,
}: {
  open: boolean;
  tab: InspectorTab;
  detent: SheetDetent;
  onTabChange: (tab: InspectorTab) => void;
  onDetentChange: (detent: SheetDetent) => void;
  onClose: () => void;
  relation: Relation;
  onRelationChange: (relation: Relation) => void;
  relationDisabled: boolean;
  modeControl?: ReactNode;
  metric: string;
  value?: number | null;
  delta: number | null;
  romantic: boolean;
  quality: number | null;
  overview: Overview | null;
  overviewSource?: { model: string; at: string; messageIds: string[]; provisional?: boolean };
  overviewFresh: boolean;
  messages: Message[];
  lines: Record<string, LineResult>;
  self: string;
  other: string;
  selectedMessage?: Message;
  selectedIndex: number;
  onSelectMessage: (id: string) => void;
  semanticEnabled: boolean;
  favorites: string[];
  openFollowupCount: number;
  manageDisabled: boolean;
  onToggleFavorite: (id: string) => void;
  onEditMessage: (m: Message) => void;
  onReanalyzeMessage: (id: string) => void;
  onDeleteMessage: (m: Message) => void;
  onLocateMessage: (id: string) => void;
  onOpenRecords: () => void;
  activeNotebook?: Notebook;
  onSavePersonal: (value: PersonalNotes) => Promise<unknown>;
}) {
  const [small, setSmall] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 800px)").matches : false,
  );
  const [reduce, setReduce] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false,
  );
  const [present, setPresent] = useState(false);
  const sheetRoot = useRef<HTMLDivElement>(null);
  const sheetPanel = useRef<HTMLDivElement>(null);
  const sheetShade = useRef<HTMLDivElement>(null);
  const dragStart = useRef<{ y: number; time: number } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 800px)");
    const rmq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onScreen = () => setSmall(mq.matches);
    const onMotion = () => setReduce(rmq.matches);
    mq.addEventListener("change", onScreen);
    rmq.addEventListener("change", onMotion);
    return () => {
      mq.removeEventListener("change", onScreen);
      rmq.removeEventListener("change", onMotion);
    };
  }, []);

  useLayoutEffect(() => {
    if (open && small) setPresent(true);
    if (!small) setPresent(false);
  }, [open, small]);

  useGSAP(
    () => {
      if (!small || !sheetPanel.current) return;
      if (!present) {
        gsap.set(sheetPanel.current, { yPercent: 100, force3D: true });
        if (sheetShade.current) gsap.set(sheetShade.current, { autoAlpha: 0 });
        return;
      }
      const duration = reduce
        ? 0
        : parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--motion-panel")) || 0.26;
      gsap.killTweensOf([sheetPanel.current, sheetShade.current]);
      gsap.to(sheetPanel.current, {
        yPercent: open ? 0 : 100,
        duration,
        ease: "power2.out",
        force3D: true,
        onComplete: () => {
          if (!open) setPresent(false);
        },
      });
      if (sheetShade.current) {
        gsap.to(sheetShade.current, {
          autoAlpha: open && detent === "full" ? 1 : 0,
          duration,
          ease: "power2.out",
        });
      }
    },
    { scope: sheetRoot, dependencies: [open, present, small, detent, reduce] },
  );

  // Auto-promote mobile sheet from 52dvh peek to 92dvh full when focusing a text input inside it.
  useEffect(() => {
    if (!small || !present || !open) return;
    const node = sheetPanel.current;
    if (!node) return;
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (
        detent === "peek" &&
        (tag === "TEXTAREA" ||
          (tag === "INPUT" && !["checkbox", "radio", "button"].includes((target as HTMLInputElement).type)))
      ) {
        onDetentChange("full");
      }
    };
    node.addEventListener("focusin", onFocusIn);
    return () => node.removeEventListener("focusin", onFocusIn);
  }, [small, present, open, detent, onDetentChange]);

  const effectiveMessage =
    selectedMessage ?? (messages.length ? messages[messages.length - 1] : undefined);
  const effectiveIndex = effectiveMessage
    ? selectedIndex >= 0
      ? selectedIndex
      : messages.findIndex((m) => m.id === effectiveMessage.id)
    : -1;
  const result = effectiveMessage ? lines[effectiveMessage.id] : undefined;
  const isFavorited = effectiveMessage ? favorites.includes(effectiveMessage.id) : false;
  const selfLabel = self === "__self_absent__" ? "我" : self || "我";
  const otherLabel = other || "对方";

  const tabsBar = (
    <div className="inspector-tabs" role="tablist" aria-label="对话检视分区">
      <button
        type="button"
        role="tab"
        aria-selected={tab === "overview"}
        className={tab === "overview" ? "is-active" : ""}
        onClick={() => onTabChange("overview")}
      >
        总览
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "message"}
        className={tab === "message" ? "is-active" : ""}
        onClick={() => onTabChange("message")}
      >
        单句剖析
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={tab === "notes"}
        className={tab === "notes" ? "is-active" : ""}
        onClick={() => onTabChange("notes")}
      >
        <span>手记</span>
        {openFollowupCount > 0 && <small className="tab-badge">{openFollowupCount}</small>}
      </button>
    </div>
  );

  const inspectorContent = (
    <div className="inspector-body">
      {tab === "overview" && (
        <div className="inspector-section" aria-label="总览与沟通状态">
          <div className="inspector-score-card">
            <div className="inspector-score-main">
              <span className="inspector-score-label">{metric}</span>
              <div className="inspector-score-value">
                <strong>{value ?? "—"}</strong>
                <span>/ 100</span>
                {value != null && romantic && (
                  <span className="affinity-hearts" aria-hidden="true">
                    <Heart className="affinity-heart heart-one" size={12} />
                    <Heart className="affinity-heart heart-two" size={9} />
                  </span>
                )}
                {delta != null && delta !== 0 && (
                  <small className="score-delta">
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </small>
                )}
              </div>
            </div>
            <div className="inspector-submetrics">
              <div>
                <span>我的表达</span>
                <strong>
                  {replyRating(quality)?.label ?? "—"}
                  {quality != null ? ` · ${quality}分` : ""}
                </strong>
              </div>
              <div>
                <span>下一步建议</span>
                <strong>{ov ? ACTIONS[ov.action]?.label : "等待导入聊天"}</strong>
              </div>
            </div>
          </div>

          <div className="inspector-inline-controls">
            <label className="field">
              <span>分析场景</span>
              <ToggleSelect
                aria-label="检视栏切换分析场景"
                value={relation}
                disabled={relationDisabled}
                onChange={(v) => onRelationChange(v as Relation)}
              >
                {Object.entries(RELATIONS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </ToggleSelect>
            </label>
            {modeControl}
          </div>

          {ov && (
            <div className="inspector-action-callout">
              <strong>下一步：{ACTIONS[ov.action]?.label}</strong>
              <p>{ACTIONS[ov.action]?.detail}</p>
              {ov.actionEvidenceId && messages.find((m) => m.id === ov.actionEvidenceId) && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => onLocateMessage(ov.actionEvidenceId!)}
                >
                  定位建议依据原话 →
                </button>
              )}
            </div>
          )}

          {ov && (
            <p className="inspector-stage-line">
              {relation !== "couple" && (
                <>
                  沟通进展：<strong>{STAGES[ov.stage] ?? "信息不足"}</strong>
                </>
              )}
              {ov.rapport && (
                <>
                  {relation !== "couple" && " · "}理解与协调{" "}
                  <strong>{ov.rapport.value ?? "—"}/100</strong>
                </>
              )}
            </p>
          )}

          {ov?.boundaryApplied && (
            <p className="inspector-warning">
              <strong>对方已明确表达拒绝，请尊重这一边界。</strong>
            </p>
          )}
          {ov && ov.affinity.status !== "clear" && (
            <p className="inspector-muted-note">
              <strong>{statusLabel(ov.affinity)}</strong>
            </p>
          )}

          {ov?.affinityDimensions && (
            <div className="affinity-breakdown inspector-breakdown">
              {ov.affinityDimensions.map((d) => (
                <div key={d.key}>
                  <span>{d.label}</span>
                  <meter
                    min="0"
                    max="100"
                    value={d.judgment.value ?? 0}
                    aria-label={`${d.label} ${d.judgment.value} 分`}
                  />
                  <strong>{d.judgment.value}</strong>
                  <small>{d.judgment.status !== "clear" && statusLabel(d.judgment)}</small>
                </div>
              ))}
            </div>
          )}

          {!!ov?.memoryEvidenceIds?.length && (
            <details className="inspector-details">
              <summary>
                <ChevronRight size={15} aria-hidden="true" />
                参考的历史原话 ({[...new Set(ov.memoryEvidenceIds)].length})
              </summary>
              {[...new Set(ov.memoryEvidenceIds)].map((id) => {
                const m = messages.find((item) => item.id === id);
                return m ? (
                  <blockquote key={id}>
                    {m.sender === "self" ? selfLabel : otherLabel}：{m.text}
                    <button type="button" className="text-button" onClick={() => onLocateMessage(m.id)}>
                      定位原话
                    </button>
                  </blockquote>
                ) : null;
              })}
            </details>
          )}

          <details className="inspector-details">
            <summary>
              <ChevronRight size={15} aria-hidden="true" />
              评分说明与我方评级标准
            </summary>
            <p className="inspector-muted-note">
              {romantic
                ? "0—100 是当前聊天的好感信号评分，不是对方喜欢你的概率。"
                : "0—100 表示当前沟通状态，不代表真实心理或合作成功率。"}
            </p>
            {overviewSource && (
              <p className="inspector-muted-note">
                {overviewSource.model} · {new Date(overviewSource.at).toLocaleString("zh-CN")} · 参考{" "}
                {overviewSource.messageIds.length}/{messages.length} 条原话（
                {overviewSource.provisional || !overviewFresh ? "暂定或待更新" : "已完成"}）。
              </p>
            )}
            <div className="reply-guide">
              {REPLY_RATINGS.map((v) => (
                <p key={v.label}>
                  <strong>
                    {v.label} · {v.range} 分
                  </strong>
                  ：{v.description}
                </p>
              ))}
            </div>
          </details>

          <button type="button" className="secondary inspector-records-btn" onClick={onOpenRecords}>
            <BarChart3 size={16} />
            <span>查看分析记录、用量与历史版本</span>
          </button>
        </div>
      )}

      {tab === "message" && (
        <div className="inspector-section" aria-label="单句剖析详情">
          {!effectiveMessage ? (
            <p className="insight-empty">导入对话后，点击任意消息气泡或分析标签即可在此对照查看逐句解读。</p>
          ) : (
            <>
              <div className="inspector-msg-nav">
                <span>
                  第 {effectiveIndex + 1} / {messages.length} 条 ·{" "}
                  <strong>{effectiveMessage.sender === "self" ? selfLabel : otherLabel}</strong>
                </span>
                <div className="inspector-step-btns">
                  <button
                    type="button"
                    className="icon"
                    aria-label="查看上一条消息"
                    disabled={effectiveIndex <= 0}
                    onClick={() => {
                      const prev = messages[effectiveIndex - 1];
                      if (prev) {
                        onSelectMessage(prev.id);
                        onLocateMessage(prev.id);
                      }
                    }}
                  >
                    <ArrowLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon"
                    aria-label="查看下一条消息"
                    disabled={effectiveIndex < 0 || effectiveIndex >= messages.length - 1}
                    onClick={() => {
                      const next = messages[effectiveIndex + 1];
                      if (next) {
                        onSelectMessage(next.id);
                        onLocateMessage(next.id);
                      }
                    }}
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              </div>

              <blockquote className="inspector-quote">{effectiveMessage.text}</blockquote>

              <div className="inspector-msg-actions">
                <button
                  type="button"
                  className={`secondary${isFavorited ? " is-favorited-btn" : ""}`}
                  disabled={manageDisabled}
                  onClick={() => onToggleFavorite(effectiveMessage.id)}
                >
                  <Bookmark size={14} />
                  <span>{isFavorited ? "已收藏" : "收藏原话"}</span>
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={manageDisabled}
                  onClick={() => onEditMessage(effectiveMessage)}
                >
                  <Pencil size={14} />
                  <span>编辑</span>
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={manageDisabled}
                  onClick={() => onReanalyzeMessage(effectiveMessage.id)}
                >
                  <RotateCcw size={14} />
                  <span>重算</span>
                </button>
                <button
                  type="button"
                  className="secondary danger"
                  disabled={manageDisabled}
                  onClick={() => onDeleteMessage(effectiveMessage)}
                >
                  <Trash2 size={14} />
                  <span>删除</span>
                </button>
              </div>

              {effectiveMessage.sender === "other" ? (
                <>
                  <h3>情绪分布</h3>
                  <div>
                    {topEmotions(result?.emotions)
                      .filter((item, index) => index === 0 || item.probability >= 0.1)
                      .map((emotion) => (
                        <div key={emotion.key} className="intent-detail-item">
                          <div>
                            <strong>
                              {emotion.label} · {emotion.percent}
                            </strong>
                          </div>
                          <p>{EMOTIONS[emotion.key as keyof typeof EMOTIONS].criteria}</p>
                        </div>
                      ))}
                    {!result?.emotions && <p className="insight-empty">这条消息尚未完成情绪分析。</p>}
                  </div>

                  <h3 className="intent-detail-heading">{result?.intentVersion ? "表层意图" : "意图"}</h3>
                  <div className="intent-distribution">
                    {topIntents(result?.intents)
                      .filter((item, index) => index === 0 || item.probability >= 0.1)
                      .map((intent) => (
                        <div key={intent.key} className="intent-detail-item">
                          <div>
                            <strong>
                              {intent.label} · {intent.percent}
                            </strong>
                          </div>
                          <p>{INTENTS[intent.key as keyof typeof INTENTS].criteria}</p>
                        </div>
                      ))}
                    {!result?.intents && <p className="insight-empty">这条消息尚未完成意图分析。</p>}
                  </div>

                  {semanticEnabled && (
                    <SemanticDetail result={result} messages={messages} locate={onLocateMessage} />
                  )}
                </>
              ) : (
                <div className="inspector-self-score">
                  <h3 className="reply-verdict">
                    回复评级：{replyRating(result?.score.value)?.label ?? "待判断"}
                  </h3>
                  <p>
                    {replyRating(result?.score.value)?.description ?? "当前语境不足以判断表达质量。"}
                  </p>
                  <p>
                    回复评分 <strong>{result?.score.value ?? "—"} / 100</strong>
                    {result ? ` · ${statusLabel(result.score)}` : ""}
                  </p>
                </div>
              )}

              {result?.analysisContext && (
                <details className="result-source inspector-details">
                  <summary>
                    <ChevronRight size={15} aria-hidden="true" />
                    分析来源与参考范围
                  </summary>
                  <p>
                    {result.analysisContext.model} · {RELATIONS[relation]}
                    {result.analysisContext.at
                      ? ` · ${new Date(result.analysisContext.at).toLocaleString("zh-CN")}`
                      : ""}
                  </p>
                  <p>
                    规则 {result.analysisContext.rubric}，参考{" "}
                    {result.analysisContext.messageIds?.length ?? "未记录"} 条原话。
                    {effectiveMessage.sender === "self" ? "评价只使用发出当时已有的前文信息。" : ""}
                  </p>
                  {result.analysisContext.messageIds
                    ?.map((id) => messages.find((m) => m.id === id))
                    .filter((m): m is Message => !!m)
                    .map((m) => (
                      <button
                        type="button"
                        className="text-button context-source-link"
                        key={m.id}
                        onClick={() => onLocateMessage(m.id)}
                      >
                        {m.sender === "self" ? "我" : "对方"}：{m.text.slice(0, 60)}
                      </button>
                    ))}
                </details>
              )}

              <p className="inspector-muted-note">结合当前已导入上下文推断，不代表对方真实心理。</p>
            </>
          )}
        </div>
      )}

      {tab === "notes" &&
        (activeNotebook ? (
          <NotebookInsights
            note={activeNotebook}
            save={onSavePersonal}
            locate={onLocateMessage}
            toggleFavorite={(id) => Promise.resolve(onToggleFavorite(id))}
          />
        ) : (
          <p className="insight-empty">新建或打开一份手记后，即可在这里记录个人复盘与待跟进事项。</p>
        ))}
    </div>
  );

  // Desktop (>800px): Docked right-hand column
  if (!small) {
    if (!open) return null;
    return (
      <aside className="context-inspector desktop-inspector" aria-label="对话检视与个人手记">
        <header className="inspector-head">
          {tabsBar}
          <button type="button" className="icon" aria-label="收起右侧检视栏" data-tooltip="收起检视栏" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {inspectorContent}
      </aside>
    );
  }

  // Mobile (<=800px): GSAP Two-Detent Bottom Sheet (52dvh peek / 92dvh full)
  if (!present) return null;
  return createPortal(
    <div
      ref={sheetRoot}
      className={`inspector-sheet-layer is-${detent}`}
      role="dialog"
      aria-modal={detent === "full" ? "true" : undefined}
      aria-label="对话解读与手记抽屉"
    >
      <div
        ref={sheetShade}
        className="inspector-sheet-backdrop"
        aria-hidden="true"
        onClick={() => (detent === "full" ? onDetentChange("peek") : onClose())}
      />
      <section
        ref={sheetPanel}
        className={`mobile-inspector-sheet detent-${detent}`}
        inert={!open}
      >
        <div
          className="sheet-drag-zone"
          onPointerDown={(e) => {
            dragStart.current = { y: e.clientY, time: Date.now() };
          }}
          onPointerUp={(e) => {
            if (!dragStart.current) return;
            const dy = e.clientY - dragStart.current.y;
            dragStart.current = null;
            if (dy < -42 && detent === "peek") onDetentChange("full");
            else if (dy > 48 && detent === "full") onDetentChange("peek");
            else if (dy > 64 && detent === "peek") onClose();
          }}
          onPointerCancel={() => {
            dragStart.current = null;
          }}
        >
          <span className="sheet-grabber" aria-hidden="true" />
          <div className="sheet-head-row">
            {tabsBar}
            <div className="sheet-head-actions">
              <button
                type="button"
                className="icon"
                aria-label={detent === "peek" ? "全屏展开抽屉" : "恢复半屏对照"}
                onClick={() => onDetentChange(detent === "peek" ? "full" : "peek")}
              >
                {detent === "peek" ? <ChevronUp size={19} /> : <ChevronDown size={19} />}
              </button>
              <button type="button" className="icon" aria-label="关闭解读抽屉" onClick={onClose}>
                <X size={19} />
              </button>
            </div>
          </div>
        </div>
        {inspectorContent}
      </section>
    </div>,
    document.body,
  );
}
