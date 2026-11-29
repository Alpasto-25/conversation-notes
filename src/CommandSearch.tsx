import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Download,
  FileText,
  MessageSquare,
  Plus,
  ScanText,
  Search,
  Settings2,
  SlidersHorizontal,
} from "lucide-react";
import { notebookStore } from "./storage";
import { RELATIONS } from "../shared/types";
import type { NotebookSummary } from "./notebooks";
import type { MessageHit, SearchFilter } from "./message-search";
import { visibleNotebooks } from "./folder-view";
import { ToggleSelect } from "./ToggleSelect";

export function CommandSearch({
  initialQuery,
  initialScope,
  activeNotebookId,
  notebooks,
  onSelectNotebook,
  onOpenMessageHit,
  onQuickAction,
}: {
  initialQuery: string;
  initialScope?: "all" | "current";
  activeNotebookId?: string;
  notebooks: NotebookSummary[];
  onSelectNotebook: (id: string) => void;
  onOpenMessageHit: (hit: MessageHit, hits: MessageHit[], query: string) => void;
  onQuickAction: (action: "new" | "ocr" | "example" | "settings" | "backup") => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<"all" | "current">(
    initialScope ?? (activeNotebookId ? "all" : "all"),
  );
  const [favorites, setFavorites] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sender, setSender] = useState<SearchFilter["sender"]>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hits, setHits] = useState<MessageHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);

  const notebookId = scope === "current" ? activeNotebookId : undefined;

  const matchedNotebooks = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed && !favorites) return notebooks.slice(0, 5);
    if (!trimmed) return [];
    return visibleNotebooks(notebooks, trimmed, "updated").slice(0, 8);
  }, [notebooks, query, favorites]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed && !favorites) {
      setHits([]);
      setBusy(false);
      setError("");
      return;
    }
    const current = ++revision.current;
    setBusy(true);
    setError("");
    const timer = window.setTimeout(() => {
      void notebookStore
        .searchMessages(query, { notebookId, sender, from, to, favorites })
        .then((found) => {
          if (current === revision.current) setHits(found);
        })
        .catch(() => {
          if (current === revision.current) setError("搜索读取失败，请重试。");
        })
        .finally(() => {
          if (current === revision.current) setBusy(false);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      revision.current++;
    };
  }, [query, notebookId, sender, from, to, favorites]);

  const quickActions = useMemo(() => {
    const all = [
      { id: "new" as const, label: "新建空白手记", keywords: "新建 创建 手记 new", icon: <Plus size={16} /> },
      { id: "ocr" as const, label: "识别聊天截图", keywords: "截图 识图 图片 ocr", icon: <ScanText size={16} /> },
      { id: "backup" as const, label: "备份与恢复全部数据", keywords: "备份 恢复 导出 迁移", icon: <Download size={16} /> },
      { id: "settings" as const, label: "打开设置与 API 配置", keywords: "设置 api 模型 外观 深色", icon: <Settings2 size={16} /> },
      { id: "example" as const, label: "导入一段示例对话", keywords: "示例 演示 试试", icon: <BookOpen size={16} /> },
    ];
    const q = query.trim().toLocaleLowerCase();
    if (!q) return all;
    return all.filter((item) => `${item.label} ${item.keywords}`.toLocaleLowerCase().includes(q));
  }, [query]);

  return (
    <section aria-label="全局搜索与快捷面板" className="command-search">
      <div className="command-search-box">
        <Search size={18} aria-hidden="true" />
        <input
          autoFocus
          aria-label="搜索手记与聊天原话"
          placeholder="搜索手记标题、对象、聊天原话或输入指令…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="text-button" onClick={() => setQuery("")}>
            清空
          </button>
        )}
      </div>

      <div className="command-scope-bar">
        <div className="scope-pills" role="group" aria-label="搜索范围">
          <button
            type="button"
            className={scope === "all" ? "is-active" : ""}
            aria-pressed={scope === "all"}
            onClick={() => setScope("all")}
          >
            全部手记
          </button>
          {activeNotebookId && (
            <button
              type="button"
              className={scope === "current" ? "is-active" : ""}
              aria-pressed={scope === "current"}
              onClick={() => setScope("current")}
            >
              仅当前手记
            </button>
          )}
          <button
            type="button"
            className={favorites ? "is-active" : ""}
            aria-pressed={favorites}
            onClick={() => setFavorites((v) => !v)}
          >
            <Bookmark size={12} aria-hidden="true" />
            <span>收藏原话</span>
          </button>
        </div>
        <button
          type="button"
          className={`text-button filter-toggle-btn${showFilters || sender || from || to ? " is-active" : ""}`}
          onClick={() => setShowFilters((v) => !v)}
        >
          <SlidersHorizontal size={13} />
          <span>筛选</span>
        </button>
      </div>

      {showFilters && (
        <div className="search-filters command-filters">
          <label className="field">
            发送人
            <ToggleSelect
              aria-label="搜索发送人"
              value={sender || ""}
              onChange={(v) => setSender(v as SearchFilter["sender"])}
            >
              <option value="">双方</option>
              <option value="self">我</option>
              <option value="other">对方</option>
            </ToggleSelect>
          </label>
          <label className="field">
            开始日期
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="field">
            结束日期
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>
      )}

      <div className="command-results-scroll">
        {scope === "all" && matchedNotebooks.length > 0 && (
          <div className="command-group">
            <div className="command-group-title">
              {query.trim() ? `匹配手记 (${matchedNotebooks.length})` : "最近手记"}
            </div>
            {matchedNotebooks.map((n) => (
              <button
                type="button"
                className="command-item"
                key={n.id}
                onClick={() => onSelectNotebook(n.id)}
              >
                <FileText size={16} aria-hidden="true" />
                <div className="command-item-main">
                  <strong>
                    {n.pinned ? "置顶 · " : ""}
                    {n.title}
                  </strong>
                  <small>
                    {n.contact} · {RELATIONS[n.relation]} · {n.count} 条消息
                  </small>
                </div>
              </button>
            ))}
          </div>
        )}

        {(query.trim() || favorites) && (
          <div className="command-group">
            <div className="command-group-title" role="status">
              {busy
                ? "正在检索聊天原话…"
                : error ||
                  `匹配的聊天原话 (${hits.length}${hits.length === 200 ? "，先显示前 200 条" : ""})`}
            </div>
            {!busy && !hits.length && !error && (
              <p className="command-empty">没有找到包含该关键词的聊天原话。</p>
            )}
            {!busy &&
              hits.map((hit) => (
                <button
                  type="button"
                  className="search-result command-hit"
                  key={`${hit.notebookId}:${hit.messageId}`}
                  onClick={() => onOpenMessageHit(hit, hits, query)}
                >
                  <div className="command-hit-head">
                    <MessageSquare size={14} aria-hidden="true" />
                    <strong>{hit.title}</strong>
                    <small>
                      {hit.contact} · {hit.message.sender === "self" ? "我" : "对方"}
                      {hit.message.timestamp ? ` · ${hit.message.timestamp}` : ""}
                    </small>
                  </div>
                  <span>{hit.snippet}</span>
                </button>
              ))}
          </div>
        )}

        {quickActions.length > 0 && !favorites && (
          <div className="command-group">
            <div className="command-group-title">快捷操作</div>
            {quickActions.map((act) => (
              <button
                type="button"
                className="command-item"
                key={act.id}
                onClick={() => onQuickAction(act.id)}
              >
                {act.icon}
                <div className="command-item-main">
                  <strong>{act.label}</strong>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <p className="folder-help command-shortcut-hint">
        快捷键：Ctrl/Cmd + K 全局搜索 · Ctrl + F 查当前手记 · F3 切换上/下一处命中
      </p>
    </section>
  );
}
