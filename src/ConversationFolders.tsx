import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCheck,
  ChevronsDownUp,
  ChevronsUpDown,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Square,
  Trash2,
  UserRound,
} from "lucide-react";
import { IconButton } from "./IconButton";
import { useNotebookDrag } from "./useNotebookDrag";
import { NotebookRow } from "./NotebookRow";
import { RELATIONS, type Relation } from "../shared/types";
import type { NotebookSummary } from "./notebooks";
import { useNotebookSelection } from "./useNotebookSelection";
import { ToggleSelect } from "./ToggleSelect";
import { FolderGroup } from "./FolderGroup";
import {
  FOLDER_VIEW_EVENT,
  FOLDER_VIEW_KEY,
  folderKey,
  parseFolderView,
  visibleNotebooks,
  type FolderSort,
  type FolderView,
} from "./folder-view";

function readView() {
  try {
    return parseFolderView(window.localStorage.getItem(FOLDER_VIEW_KEY));
  } catch {
    return parseFolderView(null);
  }
}

type SmartFilter = "all" | "pinned" | "followup";

export function ConversationFolders({
  items,
  activeId,
  disabled,
  select,
  create,
  edit,
  move,
  moveTo,
  recycle,
  recycleMany,
  trashCount,
  openTrash,
  manageDisabled = disabled,
  compact = false,
  searchMessages,
}: {
  items: NotebookSummary[];
  activeId?: string;
  disabled: boolean;
  select: (id: string) => void;
  create: () => void;
  edit: (id: string) => void;
  recycle: (note: NotebookSummary) => void;
  recycleMany: (notes: NotebookSummary[]) => void;
  move: (notes: NotebookSummary[]) => void;
  moveTo: (notes: NotebookSummary[], scene: Relation, contact: string) => void;
  trashCount: number;
  openTrash: () => void;
  manageDisabled?: boolean;
  compact?: boolean;
  searchMessages?: (query: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [smartFilter, setSmartFilter] = useState<SmartFilter>("all");
  const [view, setView] = useState(readView);
  const [searchCollapsed, setSearchCollapsed] = useState<string[]>([]);
  const [menuState, setMenuState] = useState<{ note: NotebookSummary; top: number; left: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const selection = useNotebookSelection(items);

  useEffect(() => {
    const sync = () => setView(readView());
    const storage = (e: StorageEvent) => {
      if (!e.key || e.key === FOLDER_VIEW_KEY) sync();
    };
    window.addEventListener(FOLDER_VIEW_EVENT, sync);
    window.addEventListener("storage", storage);
    return () => {
      window.removeEventListener(FOLDER_VIEW_EVENT, sync);
      window.removeEventListener("storage", storage);
    };
  }, []);

  useEffect(() => {
    if (!menuState) return;
    const close = (e: Event) => {
      if (e.type === "keydown" && (e as KeyboardEvent).key !== "Escape") return;
      if (e.type === "pointerdown" && (e.target as HTMLElement | null)?.closest(".notebook-row-menu")) return;
      setMenuState(null);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menuState]);

  function update(next: FolderView) {
    setView(next);
    try {
      window.localStorage.setItem(FOLDER_VIEW_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(FOLDER_VIEW_EVENT));
    } catch {
      /* Preferences still work for this session when local storage is unavailable. */
    }
  }

  const pinnedCount = items.filter((n) => n.pinned).length;
  const followupCount = items.filter((n) => (n.openFollowups ?? 0) > 0).length;

  const filteredSource = items.filter((n) => {
    if (smartFilter === "pinned") return !!n.pinned;
    if (smartFilter === "followup") return (n.openFollowups ?? 0) > 0;
    return true;
  });

  const searching = !!search.trim() || smartFilter !== "all";
  const visible = visibleNotebooks(filteredSource, search, view.sort);
  const isOpen = (key: string) =>
    searching ? !searchCollapsed.includes(key) : !view.collapsed.includes(key);

  function toggle(key: string) {
    if (searching) {
      setSearchCollapsed((old) => (old.includes(key) ? old.filter((k) => k !== key) : [...old, key]));
      return;
    }
    update({
      ...view,
      collapsed: view.collapsed.includes(key)
        ? view.collapsed.filter((k) => k !== key)
        : [...view.collapsed, key],
    });
  }

  const drag = useNotebookDrag(
    root,
    manageDisabled || selection.managing,
    moveTo,
    (scene, contact) => {
      const keys = [folderKey(scene), ...(contact === undefined ? [] : [folderKey(scene, contact)])];
      if (searching) setSearchCollapsed((old) => old.filter((key) => !keys.includes(key)));
      else update({ ...view, collapsed: view.collapsed.filter((key) => !keys.includes(key)) });
    },
  );

  function openRowMenu(note: NotebookSummary, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 188, rect.right - 168));
    const top =
      rect.bottom + 176 > window.innerHeight ? Math.max(12, rect.top - 164) : rect.bottom + 4;
    setMenuState((prev) => (prev?.note.id === note.id ? null : { note, top, left }));
  }

  return (
    <div
      ref={root}
      className={`conversation-folders ${compact ? "compact" : ""}${drag.drag ? " has-drag" : ""}`}
    >
      <div className="folder-toolbar">
        <strong>
          全部手记 <small>{items.length}</small>
        </strong>
        <IconButton label="新建手记" disabled={disabled} onClick={create}>
          <Plus size={18} strokeWidth={1.8} />
        </IconButton>
      </div>

      <div className="folder-search">
        <Search size={14} strokeWidth={1.8} aria-hidden="true" />
        <input
          aria-label="搜索手记"
          placeholder="筛选标题、对象或标签…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setSearchCollapsed([]);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && search.trim() && searchMessages) {
              searchMessages(search);
            }
          }}
        />
        {searchMessages && (
          <button
            type="button"
            className="folder-deep-search"
            disabled={disabled}
            title="搜索全部聊天原话与指令 (Ctrl+K)"
            onClick={() => searchMessages(search)}
          >
            {search.trim() ? "搜原话" : "全文 ⌘K"}
          </button>
        )}
      </div>

      <div className="folder-smart-pills" role="group" aria-label="手记智能筛选">
        <button
          type="button"
          className={smartFilter === "all" ? "is-active" : ""}
          aria-pressed={smartFilter === "all"}
          onClick={() => setSmartFilter("all")}
        >
          全部
        </button>
        <button
          type="button"
          className={smartFilter === "pinned" ? "is-active" : ""}
          aria-pressed={smartFilter === "pinned"}
          onClick={() => setSmartFilter(smartFilter === "pinned" ? "all" : "pinned")}
        >
          置顶 {pinnedCount > 0 ? pinnedCount : ""}
        </button>
        <button
          type="button"
          className={smartFilter === "followup" ? "is-active" : ""}
          aria-pressed={smartFilter === "followup"}
          onClick={() => setSmartFilter(smartFilter === "followup" ? "all" : "followup")}
        >
          待跟进 {followupCount > 0 ? followupCount : ""}
        </button>
      </div>

      <div className="folder-controls">
        <ToggleSelect
          aria-label="手记排序"
          value={view.sort}
          onChange={(value) => update({ ...view, sort: value as FolderSort })}
        >
          <option value="updated">最近修改</option>
          <option value="created">最近创建</option>
          <option value="title">名称排序</option>
        </ToggleSelect>
        <button
          type="button"
          className="icon"
          aria-label="展开全部文件夹"
          data-tooltip="展开全部"
          disabled={searching}
          onClick={() => update({ ...view, collapsed: [] })}
        >
          <ChevronsUpDown size={15} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="收起全部文件夹"
          data-tooltip="收起全部"
          disabled={searching}
          onClick={() =>
            update({
              ...view,
              collapsed: [
                ...new Set(items.flatMap((n) => [folderKey(n.relation), folderKey(n.relation, n.contact)])),
              ],
            })
          }
        >
          <ChevronsDownUp size={15} strokeWidth={1.8} />
        </button>
        <IconButton
          label={selection.managing ? "完成多选" : "批量管理"}
          aria-pressed={selection.managing}
          disabled={manageDisabled}
          onClick={selection.toggleMode}
        >
          {selection.managing ? <Check size={16} /> : <ListChecks size={16} />}
        </IconButton>
      </div>

      {selection.managing && (
        <div className="batch-toolbar">
          <span role="status">已选 {selection.selected.length} 份</span>
          <IconButton
            label={searching ? "全选筛选结果" : "全选"}
            disabled={manageDisabled || !visible.length}
            onClick={() => selection.selectAll(visible)}
          >
            <CheckCheck size={17} />
          </IconButton>
          <IconButton
            label="取消选择"
            disabled={manageDisabled || !selection.selected.length}
            onClick={selection.clear}
          >
            <Square size={16} />
          </IconButton>
          <IconButton
            label="批量移动"
            disabled={manageDisabled || !selection.selected.length}
            onClick={() => move(selection.selected)}
          >
            <FolderInput size={17} />
          </IconButton>
          <IconButton
            label="移入回收站"
            className="danger"
            disabled={manageDisabled || !selection.selected.length}
            onClick={() => recycleMany(selection.selected)}
          >
            <Trash2 size={17} />
          </IconButton>
        </div>
      )}

      <div className="folder-tree">
        {(Object.keys(RELATIONS) as Relation[]).map((scene) => {
          const notes = visible.filter((n) => n.relation === scene);
          if (!notes.length && !drag.drag) return null;
          const contacts = [...new Set(notes.map((n) => n.contact))].sort((a, b) =>
            a.localeCompare(b, "zh-CN"),
          );
          const sceneOpen = isOpen(folderKey(scene));
          return (
            <FolderGroup
              key={scene}
              className="scene-folder"
              label={RELATIONS[scene]}
              count={notes.length}
              open={sceneOpen}
              dropScene={scene}
              toggle={() => toggle(folderKey(scene))}
              icon={
                sceneOpen ? (
                  <FolderOpen size={15} strokeWidth={1.8} />
                ) : (
                  <Folder size={15} strokeWidth={1.8} />
                )
              }
            >
              {contacts.map((contact) => (
                <FolderGroup
                  key={contact}
                  className="contact-folder"
                  label={contact}
                  open={isOpen(folderKey(scene, contact))}
                  dropScene={scene}
                  dropContact={contact}
                  toggle={() => toggle(folderKey(scene, contact))}
                  icon={<UserRound size={15} strokeWidth={1.8} />}
                >
                  {notes
                    .filter((n) => n.contact === contact)
                    .map((n) => (
                      <NotebookRow
                        key={n.id}
                        title={n.title}
                        selected={n.id === activeId || selection.checked(n.id)}
                        canMove={!selection.managing && !manageDisabled}
                        move={() => move([n])}
                        hold={(event, activated) => drag.arm(n, event, activated)}
                        dragging={drag.isDragging}
                        cancelHold={drag.cancelPending}
                      >
                        {selection.managing && (
                          <label className="notebook-check">
                            <input
                              type="checkbox"
                              aria-label={`选择手记：${n.title}`}
                              checked={selection.checked(n.id)}
                              disabled={manageDisabled}
                              onChange={() => selection.toggle(n.id)}
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          className="notebook-entry"
                          data-tooltip={n.title}
                          aria-label={`${selection.managing ? "选择手记内容" : "打开手记"}：${n.title}`}
                          aria-pressed={selection.managing ? selection.checked(n.id) : undefined}
                          aria-current={!selection.managing && n.id === activeId ? "page" : undefined}
                          disabled={selection.managing ? manageDisabled : disabled}
                          onClick={() => (selection.managing ? selection.toggle(n.id) : select(n.id))}
                        >
                          {n.pinned ? (
                            <Pin size={14} strokeWidth={1.9} className="pinned-icon" />
                          ) : (
                            <FileText size={15} strokeWidth={1.8} />
                          )}
                          <span>
                            <strong>{n.title}</strong>
                            <small>
                              {n.count} 条 ·{" "}
                              {n.completed ? "已分析" : n.analyzed ? "部分分析" : "待分析"}
                              {(n.openFollowups ?? 0) > 0 ? ` · ${n.openFollowups} 项待跟进` : ""}
                            </small>
                          </span>
                        </button>
                        {!selection.managing && (
                          <div className="notebook-actions">
                            <button
                              type="button"
                              className="icon notebook-more-btn"
                              aria-label={`管理手记：${n.title}`}
                              aria-expanded={menuState?.note.id === n.id}
                              disabled={manageDisabled}
                              onClick={(e) => openRowMenu(n, e.currentTarget)}
                            >
                              <MoreHorizontal size={15} strokeWidth={1.8} />
                            </button>
                          </div>
                        )}
                      </NotebookRow>
                    ))}
                </FolderGroup>
              ))}
            </FolderGroup>
          );
        })}
        {!visible.length && <p className="folder-empty">没有匹配的手记</p>}
      </div>

      <button type="button" className="folder-trash" onClick={openTrash}>
        <Trash2 size={15} strokeWidth={1.8} />
        回收站 <small>{trashCount}</small>
      </button>

      {menuState &&
        createPortal(
          <div
            className="notebook-row-menu"
            role="menu"
            aria-label={`手记操作：${menuState.note.title}`}
            style={{ top: menuState.top, left: menuState.left }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = menuState.note.id;
                setMenuState(null);
                edit(target);
              }}
            >
              <Pencil size={15} />
              <span>重命名与分类</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = menuState.note;
                setMenuState(null);
                move([target]);
              }}
            >
              <FolderInput size={15} />
              <span>移动到文件夹</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="danger"
              onClick={() => {
                const target = menuState.note;
                setMenuState(null);
                recycle(target);
              }}
            >
              <Trash2 size={15} />
              <span>移入回收站</span>
            </button>
          </div>,
          document.body,
        )}

      {drag.drag &&
        createPortal(
          <div
            className="notebook-drag-ghost"
            role="status"
            style={{
              left: Math.max(8, Math.min(innerWidth - 228, drag.drag.x + 12)),
              top: Math.max(8, Math.min(innerHeight - 52, drag.drag.y + 12)),
            }}
          >
            <FolderInput size={18} />
            <span>{drag.drag.note.title}</span>
          </div>,
          document.body,
        )}
    </div>
  );
}
