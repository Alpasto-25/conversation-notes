import { useRef, type ReactNode } from "react";
import { Bookmark, Sparkles } from "lucide-react";
import type { LineResult, Message } from "../shared/types";
import { topEmotions } from "../shared/labels";
import { topIntents } from "../shared/intents";
import { replyRating } from "../shared/ratings";
import { expressionStrategies } from "../shared/semantic-display";
import { filterConfidentItems, meaningfulSubtext, type ReadingDensity } from "./reading-density";

// The reading view, share preview and image export use the same message layout.
// Defaulting `density` to "full" preserves full export cards and existing SSR contracts.
export function ChatMessage({
  message: m,
  result: r,
  self,
  other,
  showTime,
  busy = false,
  showSemantics = true,
  density = "full",
  favorited = false,
  selected = false,
  detail,
  analyze,
  onLongPress,
  trailing,
}: {
  message: Message;
  result?: LineResult;
  self: string;
  other: string;
  showTime: boolean;
  busy?: boolean;
  showSemantics?: boolean;
  density?: ReadingDensity;
  favorited?: boolean;
  selected?: boolean;
  detail?: () => void;
  analyze?: () => void;
  onLongPress?: () => void;
  trailing?: ReactNode;
}) {
  const strategies = expressionStrategies(r?.communicationStrategies);
  const holdTimer = useRef<number | null>(null);
  const startPoint = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);

  function clearHold() {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    startPoint.current = null;
  }

  function startHold(e: React.PointerEvent<HTMLDivElement>) {
    if (!onLongPress || e.pointerType === "mouse") return;
    clearHold();
    longPressed.current = false;
    startPoint.current = { x: e.clientX, y: e.clientY };
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      longPressed.current = true;
      onLongPress();
    }, 430);
  }

  function moveHold(e: React.PointerEvent<HTMLDivElement>) {
    if (!startPoint.current) return;
    if (Math.hypot(e.clientX - startPoint.current.x, e.clientY - startPoint.current.y) > 10) {
      clearHold();
    }
  }

  function tag(className: string, children: ReactNode, label: string, pending = false) {
    return detail || analyze ? (
      <button
        type="button"
        className={className}
        aria-label={label}
        disabled={pending && busy}
        onClick={pending ? analyze : detail}
      >
        {children}
      </button>
    ) : (
      <span className={className}>{children}</span>
    );
  }

  const emotions = r?.emotions ? filterConfidentItems(topEmotions(r.emotions), density === "focus" ? 0.15 : 0.08) : [];
  const intents = r?.intents ? filterConfidentItems(topIntents(r.intents), density === "focus" ? 0.15 : 0.08) : [];
  const subtext = showSemantics ? meaningfulSubtext(r?.subtext) : undefined;
  const primaryEmotion = emotions[0];
  const primaryIntent = intents[0];
  const primaryStrategy = showSemantics ? strategies[0] : undefined;

  return (
    <>
      {showTime && m.timestamp && <div className="timestamp">{m.timestamp.replace(/^\d{4}年/, "")}</div>}
      <div className={`message-row${selected ? " is-inspected" : ""}`}>
        <div className={`avatar ${m.sender === "self" ? "mine" : ""}`}>
          {(m.sender === "self" ? self : other).slice(0, 1)}
        </div>
        <div className="message-content">
          <div
            className={`bubble${favorited ? " is-favorited" : ""}`}
            onPointerDown={onLongPress ? startHold : undefined}
            onPointerMove={onLongPress ? moveHold : undefined}
            onPointerUp={onLongPress ? clearHold : undefined}
            onPointerCancel={onLongPress ? clearHold : undefined}
            onContextMenu={
              onLongPress
                ? (e) => {
                    if (longPressed.current) e.preventDefault();
                  }
                : undefined
            }
          >
            {m.text}
            {favorited && (
              <span className="bubble-favorite-mark" aria-label="已收藏原话" title="已收藏原话">
                <Bookmark size={12} />
              </span>
            )}
          </div>

          {m.kind === "text" && density !== "clean" && (
            <div className={`message-tags ${m.sender} density-${density}`}>
              {r?.skipped ? (
                <span className="pending-tag">{r.skipped}</span>
              ) : density === "focus" ? (
                m.sender === "other" ? (
                  primaryEmotion || primaryIntent ? (
                    <div className="focus-summary-row">
                      {tag(
                        `emotion-tag focus-summary-pill${primaryEmotion ? ` emotion-${primaryEmotion.key}` : ""}`,
                        <>
                          <span>
                            {[primaryEmotion?.label, primaryIntent?.label, primaryStrategy?.label]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {primaryEmotion && <b>{primaryEmotion.percent}</b>}
                        </>,
                        `查看本句解读：${m.text}`,
                      )}
                      {subtext &&
                        (detail ? (
                          <button
                            type="button"
                            className="focus-subtext-pill"
                            onClick={detail}
                            aria-label={`查看潜台词依据：${subtext}`}
                          >
                            <Sparkles size={12} aria-hidden="true" />
                            <span>{subtext}</span>
                          </button>
                        ) : (
                          <span className="focus-subtext-pill">
                            <Sparkles size={12} aria-hidden="true" />
                            <span>{subtext}</span>
                          </span>
                        ))}
                    </div>
                  ) : (
                    tag("pending-tag", busy ? "分析中" : "分析本句", "分析本句", true)
                  )
                ) : r ? (
                  tag(
                    "reply-tag",
                    <>
                      <span>回复评级</span>
                      <b>{replyRating(r.score.value)?.label ?? "待判断"}</b>
                    </>,
                    `查看回复评价：${m.text}`,
                  )
                ) : (
                  tag("pending-tag", busy ? "分析中" : "评价回复", "评价回复", true)
                )
              ) : m.sender === "other" ? (
                <>
                  <div className="analysis-row emotion-row">
                    <span className="analysis-row-label">情绪</span>
                    <div className="analysis-chips">
                      {emotions.length
                        ? emotions.map((emotion) => (
                            <span className="analysis-chip" key={emotion.key}>
                              {tag(
                                `emotion-tag emotion-${emotion.key}`,
                                <>
                                  <span>{emotion.label}</span>
                                  <b>{emotion.percent}</b>
                                </>,
                                `${emotion.label} ${emotion.percent}，查看情绪分析：${m.text}`,
                              )}
                            </span>
                          ))
                        : tag("pending-tag", busy ? "分析中" : "分析情绪", "分析情绪", true)}
                    </div>
                  </div>
                  <div className="analysis-row intent-row">
                    <span className="analysis-row-label">意图</span>
                    <div className="analysis-chips">
                      {intents.length
                        ? intents.map((intent) => (
                            <span className="analysis-chip" key={intent.key}>
                              {tag(
                                "intent-tag",
                                <>
                                  <span>{intent.label}</span>
                                  <b>{intent.percent}</b>
                                </>,
                                `${intent.label} ${intent.percent}，查看意图分析：${m.text}`,
                              )}
                            </span>
                          ))
                        : tag("pending-tag", busy ? "分析中" : "分析意图", "分析意图", true)}
                    </div>
                  </div>
                  {showSemantics && r?.communicationStrategies !== undefined && (
                    <div className="analysis-row strategy-row">
                      <span className="analysis-row-label">表达方式</span>
                      <div className="analysis-chips">
                        {strategies.map((strategy) => (
                          <span className="analysis-chip" key={strategy.key}>
                            {tag(
                              "strategy-tag",
                              <>
                                <span>{strategy.label}</span>
                                <b>{strategy.percent}</b>
                              </>,
                              `${strategy.label} ${strategy.percent}，查看对方的表达方式：${m.text}`,
                            )}
                          </span>
                        ))}
                        {!strategies.length && <span className="semantic-empty">表达方式不确定</span>}
                      </div>
                    </div>
                  )}
                  {showSemantics && subtext && (
                    <div className="analysis-row subtext-row">
                      <span className="analysis-row-label">潜台词</span>
                      {detail ? (
                        <button
                          type="button"
                          className="subtext-text"
                          onClick={detail}
                          aria-label={`查看潜台词依据：${subtext}`}
                        >
                          {subtext}
                        </button>
                      ) : (
                        <span className="subtext-text">{subtext}</span>
                      )}
                    </div>
                  )}
                </>
              ) : r ? (
                tag(
                  "reply-tag",
                  <>
                    <span>回复评级：</span>
                    <b>{replyRating(r.score.value)?.label ?? "待判断"}</b>
                  </>,
                  `查看回复评价：${m.text}`,
                )
              ) : (
                tag("pending-tag", busy ? "分析中" : "评价回复", "评价回复", true)
              )}
            </div>
          )}
        </div>
        {trailing}
      </div>
    </>
  );
}
