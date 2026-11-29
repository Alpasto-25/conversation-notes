import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, EyeOff, Hash, Pin, RotateCcw, X } from "lucide-react";
import type { Notebook } from "./notebooks";
import { candidateFollowups, FOLLOWUP_LABELS, type Followup, type PersonalNotes } from "./personal-notes";

function parseTagTokens(raw: string, existing: string[]): string[] {
  const incoming = raw
    .split(/[,，\n]+/)
    .map((t) => t.replace(/^#+/, "").trim().slice(0, 30))
    .filter(Boolean);
  return [...new Set([...existing, ...incoming])].slice(0, 20);
}

export function NotebookInsights({
  note,
  save,
  locate,
  toggleFavorite,
}: {
  note: Notebook;
  save: (value: PersonalNotes) => Promise<unknown>;
  locate: (id: string) => void;
  toggleFavorite?: (id: string) => Promise<unknown>;
}) {
  const [annotation, setAnnotation] = useState(note.annotation || "");
  const [pinned, setPinned] = useState(!!note.pinned);
  const [tagList, setTagList] = useState<string[]>(() => (note.tags ?? []).filter(Boolean));
  const [tagInput, setTagInput] = useState("");
  const [followups, setFollowups] = useState<Record<string, Followup>>(note.followups ?? {});
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [notice, setNotice] = useState("");
  const latestPayload = useRef<PersonalNotes>({ annotation, pinned, tags: tagList, followups });
  const dirtyRef = useRef(false);

  // Sync state when switching to a different notebook.
  useEffect(() => {
    setAnnotation(note.annotation || "");
    setPinned(!!note.pinned);
    setTagList((note.tags ?? []).filter(Boolean));
    setTagInput("");
    setFollowups(note.followups ?? {});
    setDirty(false);
    dirtyRef.current = false;
    setSaveState("idle");
    setNotice("");
  }, [note.id]);

  latestPayload.current = { annotation, pinned, tags: tagList, followups };

  async function commitSave(payload: PersonalNotes, manual = false) {
    setBusy(true);
    setSaveState("saving");
    try {
      await save(payload);
      setDirty(false);
      dirtyRef.current = false;
      setSaveState("saved");
      if (manual) setNotice("备注、标签和人工处理状态已保存。");
    } catch (e) {
      setSaveState("error");
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Debounced auto-save whenever edits happen.
  useEffect(() => {
    if (!dirty) return;
    const timer = window.setTimeout(() => {
      void commitSave(latestPayload.current, false);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [annotation, pinned, tagList, followups, dirty]);

  // Flush pending auto-save if panel closes before debounce completes.
  useEffect(() => {
    return () => {
      if (dirtyRef.current) void save(latestPayload.current);
    };
  }, [save]);

  function markEdited() {
    setDirty(true);
    dirtyRef.current = true;
    setNotice("");
  }

  function addTagFromInput(raw = tagInput) {
    if (!raw.trim()) return;
    const next = parseTagTokens(raw, tagList);
    setTagList(next);
    setTagInput("");
    markEdited();
  }

  function removeTag(target: string) {
    setTagList((prev) => prev.filter((t) => t !== target));
    markEdited();
  }

  function updateFollowup(id: string, changes: Partial<Followup>) {
    const previous = followups[id] ?? { status: "open" as const, note: "", at: "" };
    setFollowups({ ...followups, [id]: { ...previous, ...changes, at: new Date().toISOString() } });
    markEdited();
  }

  const candidates = candidateFollowups(note);
  const favoriteMessages = note.conversation.messages.filter((m) => note.favorites?.includes(m.id));
  const selfName = note.conversation.self === "__self_absent__" ? "我" : note.conversation.self || "我";
  const otherName = note.conversation.other || "对方";

  return (
    <section className="notebook-insights" aria-label="我的手记与待跟进">
      <div className="insights-statusbar">
        <label className="insight-toggle">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => {
              setPinned(e.target.checked);
              markEdited();
            }}
          />
          <Pin size={14} aria-hidden="true" />
          <span>置顶这份手记</span>
        </label>
        <span className={`autosave-badge state-${saveState}`} role="status" aria-live="polite">
          {saveState === "saving"
            ? "正在保存…"
            : saveState === "saved" && !dirty
              ? "已自动保存"
              : dirty
                ? "待自动保存"
                : "实时保存"}
        </span>
      </div>

      <div className="field">
        <span>手记标签</span>
        <div className="tag-pill-box">
          {tagList.map((t) => (
            <span className="note-tag-pill" key={t}>
              <Hash size={12} aria-hidden="true" />
              <span>{t}</span>
              <button
                type="button"
                className="icon tag-remove"
                aria-label={`移除标签 ${t}`}
                onClick={() => removeTag(t)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
          <input
            aria-label="手记标签"
            className="tag-inline-input"
            value={tagInput}
            placeholder={tagList.length ? "继续添加标签…" : "输入标签按回车添加…"}
            onChange={(e) => {
              const v = e.target.value;
              if (/[,，]/.test(v)) {
                addTagFromInput(v);
              } else {
                setTagInput(v);
              }
            }}
            onBlur={() => addTagFromInput()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTagFromInput();
              } else if (e.key === "Backspace" && !tagInput && tagList.length) {
                removeTag(tagList[tagList.length - 1]);
              }
            }}
          />
        </div>
      </div>

      <label className="field">
        <span>我的复盘与实际结果</span>
        <textarea
          aria-label="我的手记备注"
          className="insight-note-editor"
          maxLength={20000}
          value={annotation}
          onChange={(e) => {
            setAnnotation(e.target.value);
            markEdited();
          }}
          placeholder="记录你的思考：这段沟通反映出什么、采用了哪条建议、后来实际发生了什么…"
        />
      </label>

      <div className="insight-section-head">
        <h3>收藏的原话</h3>
        <small>{favoriteMessages.length}</small>
      </div>
      <div className="insight-favorites">
        {!favoriteMessages.length && (
          <p className="insight-empty">在对话中收藏关键原话，会集中摘录到这里方便对照复盘。</p>
        )}
        {favoriteMessages.map((m) => (
          <div className="favorite-quote-card" key={m.id}>
            <button type="button" className="favorite-quote-jump" onClick={() => locate(m.id)}>
              <span className="favorite-quote-meta">
                <Bookmark size={12} aria-hidden="true" />
                <strong>{m.sender === "self" ? selfName : otherName}</strong>
                {m.timestamp && <small>{m.timestamp}</small>}
              </span>
              <span className="favorite-quote-text">{m.text}</span>
            </button>
            {toggleFavorite && (
              <button
                type="button"
                className="icon favorite-remove"
                aria-label="取消收藏这条原话"
                title="取消收藏"
                onClick={() => void toggleFavorite(m.id)}
              >
                <X size={14} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="insight-section-head">
        <h3>候选待跟进</h3>
        <small>{candidates.filter(({ event }) => (followups[event.id]?.status || "open") === "open").length}</small>
      </div>
      <p className="insight-note">来自模型提取，勾选或忽略仅保存在个人手记中，不改写模型事件与历史证据。</p>
      {!candidates.length && <p className="insight-empty">当前对话暂无模型提取的承诺、安排或待回应问题。</p>}
      <div className="insight-followups">
        {candidates.map(({ event, message }) => {
          const current = followups[event.id] ?? { status: "open" as const, note: "", at: "" };
          const isDone = current.status === "done";
          const isIgnored = current.status === "ignored";
          const showNote = expandedNotes[event.id] || !!current.note.trim();

          return (
            <div className="followup-item" data-status={current.status} key={event.id}>
              <div className="followup-head">
                <label className="followup-check-label">
                  <input
                    type="checkbox"
                    aria-label={`标记已处理：${message.text.slice(0, 24)}`}
                    checked={isDone}
                    onChange={(e) => updateFollowup(event.id, { status: e.target.checked ? "done" : "open" })}
                  />
                  <strong>{FOLLOWUP_LABELS[event.kind as keyof typeof FOLLOWUP_LABELS]}</strong>
                </label>
                <span className="followup-state">
                  模型状态：{event.status === "resolved" ? "已找到后续解决依据" : event.status === "uncertain" ? "不确定" : "尚待确认"}
                </span>
              </div>

              <blockquote className="followup-quote">{message.text}</blockquote>

              <div className="followup-toolbar">
                <button type="button" className="text-button followup-locate" onClick={() => locate(message.id)}>
                  定位原话
                </button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setExpandedNotes((prev) => ({ ...prev, [event.id]: !showNote }))}
                >
                  {showNote ? "收起记录" : "+ 处理记录"}
                </button>
                <button
                  type="button"
                  className={`text-button followup-ignore-btn${isIgnored ? " is-active" : ""}`}
                  onClick={() => updateFollowup(event.id, { status: isIgnored ? "open" : "ignored" })}
                >
                  {isIgnored ? (
                    <>
                      <RotateCcw size={13} /> 恢复待办
                    </>
                  ) : (
                    <>
                      <EyeOff size={13} /> 忽略
                    </>
                  )}
                </button>
              </div>

              {showNote && (
                <label className="field followup-note-field">
                  <input
                    aria-label={`处理记录：${message.id}`}
                    placeholder="补充实际处理结果…"
                    maxLength={2000}
                    value={current.note}
                    onChange={(e) => updateFollowup(event.id, { note: e.target.value })}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>

      <div className="insight-footer-actions">
        <button
          type="button"
          className="primary insight-save"
          data-dirty={dirty ? "true" : "false"}
          disabled={busy}
          onClick={() => {
            const mergedTags = tagInput.trim() ? parseTagTokens(tagInput, tagList) : tagList;
            if (tagInput.trim()) {
              setTagList(mergedTags);
              setTagInput("");
            }
            void commitSave({ annotation, pinned, tags: mergedTags, followups }, true);
          }}
        >
          <Check size={16} />
          <span>{dirty ? "立即保存手记" : "保存我的手记"}</span>
        </button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </section>
  );
}
