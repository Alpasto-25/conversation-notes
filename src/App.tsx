import { useVirtualizer } from "@tanstack/react-virtual";
import { useNotebooks } from "./useNotebooks";
import { AnalysisPlan } from "./AnalysisPlan";
import { AnalysisHistory } from "./AnalysisHistory";
import { UsageHistory } from "./UsageHistory";
import { ImportReview } from "./ImportReview";
import { ScreenshotImport } from "./ScreenshotImport";
import { AnalysisTimeline } from "./AnalysisTimeline";
import { parseChatAsync } from "./parse-chat";
import {
  MAX_IMPORT_BYTES,
  MAX_IMPORT_CHARS,
  selectedImport,
  type ImportSelection,
} from "./import-review";
import type { MessageHit } from "./message-search";
import { ConversationFolders } from "./ConversationFolders";
import { NotebookTrash } from "./NotebookTrash";
import { MoveNotebook } from "./MoveNotebook";
import { ShareDialog, type ShareDialogHandle } from "./ShareDialog";
import { ChatMessage } from "./ChatMessage";
import { analysisMode, judgmentSelection, type SemanticMode } from "../shared/analysis-mode";
import { IconButton } from "./IconButton";
import { dismissNotebookDrag } from "./useNotebookDrag";
import type { ShareSource } from "./share-content";
import { SidebarResize } from "./SidebarResize";
import { ToggleSelect, dismissSelect } from "./ToggleSelect";
import { useDismissMotion } from "./useDismissMotion";
import { MobileDrawer, type MobileDrawerHandle } from "./MobileDrawer";
import { ModelSelector, type ModelSelection } from "./ModelSelector";
import { TooltipLayer } from "./TooltipLayer";
import { lockOverlayBackground } from "./overlay-lock";
import { emptyConversation, summarizeNotebook, type NotebookSummary } from "./notebooks";
import { ContextInspector, type InspectorTab, type SheetDetent } from "./ContextInspector";
import { CommandSearch } from "./CommandSearch";
import { SettingsHub, type SettingsTab } from "./SettingsHub";
import {
  READING_DENSITY_LABELS,
  useReadingDensity,
  type ReadingDensity,
} from "./reading-density";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import {
  MoreHorizontal,
  X,
  ArrowUpRight,
  RotateCcw,
  MessageCircle,
  Settings2,
  Plus,
  ArrowRight,
  Check,
  NotebookPen,
  FileText,
  Upload,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Sparkles,
  Pencil,
  Trash2,
  Menu,
  Share2,
  BarChart3,
  CircleAlert,
  Square,
  ArrowLeft,
  Search,
  ListChecks,
  ScanText,
  PanelRight,
  Bookmark,
  Copy,
  ClipboardPaste,
} from "lucide-react";
import { toMessages, mergeMessages } from "../shared/parser";
import {
  RELATIONS,
  isRomantic,
  metricLabel,
  meanQuality,
  type Message,
  type Relation,
  type Parsed,
} from "../shared/types";
import { exampleForRelation } from "../shared/fixtures";
import { useAnalysis } from "./useAnalysis";
import {
  isMobile,
  isDesktop,
  isNative,
  getApiStatus,
  saveMobileConfig,
  APP_BUILD,
  type ApiStatus,
} from "./platform";
import { FirstRunGuide } from "./FirstRunGuide";
import { markOnboardingSeen, shouldShowOnboarding } from "../shared/provider-guides";
import { useUpdates } from "./useUpdates";
import { UpdateDownloads } from "./UpdateDownloads";
import { UpdateChanges } from "./UpdateChanges";
import { useAppearance } from "./useAppearance";

if (isMobile && typeof document !== "undefined") {
  document.documentElement.dataset.mobileApp = "true";
}

function Modal({
  title,
  children,
  close,
  suspended = false,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  suspended?: boolean;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { closing, dismiss } = useDismissMotion(close);
  useLayoutEffect(() => {
    if (suspended) return;
    const old = document.activeElement as HTMLElement;
    ref.current?.focus();
    const unlock = lockOverlayBackground(document.querySelector<HTMLElement>(".workspace"));
    const onKey = (e: KeyboardEvent) => {
      if (
        Array.from(document.querySelectorAll(".overlay:not([inert]) .modal")).at(-1) !== ref.current
      )
        return;
      if (e.key === "Escape") {
        if (CSS.supports("selector(select:open)") && ref.current?.querySelector("select:open"))
          return;
        dismiss();
      }
      if (e.key === "Tab") {
        const nodes = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),select:not(:disabled),textarea:not(:disabled),input:not(:disabled),a[href],summary",
          ) || [],
        ).filter((node) => !node.closest("[inert]") && node.getClientRects().length > 0);
        if (e.shiftKey && document.activeElement === nodes[0]) {
          e.preventDefault();
          nodes.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
          e.preventDefault();
          nodes[0]?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      unlock();
      if (old?.isConnected && old.getClientRects().length && !old.closest("[inert]")) old.focus();
      else document.querySelector<HTMLButtonElement>(".mobile-menu-toggle")?.focus();
    };
  }, [suspended]);
  return (
    <div
      className={`overlay${closing ? " is-closing" : ""}`}
      inert={suspended}
      aria-hidden={suspended || undefined}
      onMouseDown={(e) => !suspended && e.target === e.currentTarget && dismiss()}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal${wide ? " modal-wide" : ""}`}
        inert={closing}
      >
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="关闭" onClick={dismiss}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function AnalysisModeSelector({
  mode,
  change,
  disabled,
  field = false,
  label,
}: {
  mode: SemanticMode;
  change: (mode: SemanticMode) => void;
  disabled: boolean;
  field?: boolean;
  label?: string;
}) {
  const name = label || (field ? "分析组合" : "分析方式");
  const jev = "Jev 判断 + DeepSeek 文字解读";
  return (
    <label className={field ? "field analysis-mode-control" : "scene-control model-control"}>
      <span>{name}</span>
      <ToggleSelect
        className={field ? "" : "scene-select model-select"}
        aria-label={name}
        title={
          mode === "deepseek"
            ? "DeepSeek 判断与文字解读"
            : mode === "openai-deepseek"
              ? "OpenAI 判断 + DeepSeek 文字解读"
              : jev
        }
        value={mode}
        disabled={disabled}
        onChange={(value) => change(value as SemanticMode)}
      >
        <option value="deepseek">{field ? "DeepSeek 判断 + 文字解读" : "仅 DeepSeek"}</option>
        <option value="jev-deepseek">{field ? jev : "Jev + DS"}</option>
        <option value="openai-deepseek">
          {field ? "OpenAI 判断 + DeepSeek 文字解读" : "OpenAI + DS"}
        </option>
      </ToggleSelect>
    </label>
  );
}

export default function App() {
  const a = useAnalysis();
  const notebooks = useNotebooks(a);
  const {
    messages,
    setMessages,
    input,
    setInput,
    self,
    setSelf,
    other,
    setOther,
    relation,
    ready,
    storageError,
    switching,
    changeRelation,
  } = notebooks;
  const updates = useUpdates();
  const appearance = useAppearance();
  const { density, setDensity } = useReadingDensity();

  // Unified Settings & Data Hub state
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupScope, setBackupScope] = useState("all");
  const [settingsSelection, setSettingsSelection] = useState<ModelSelection>();
  useEffect(() => {
    if (!settingsTab) setSettingsSelection(undefined);
  }, [settingsTab]);

  // Dual-platform Context Inspector state (Desktop right column / Mobile two-detent bottom sheet)
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1140 : false,
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("overview");
  const [inspectorDetent, setInspectorDetent] = useState<SheetDetent>("peek");
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);

  // Progressive composer & mobile overlays
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [mobileComposerOpen, setMobileComposerOpen] = useState(false);
  const [mobileMessageAction, setMobileMessageAction] = useState<Message | null>(null);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const headerMoreRef = useRef<HTMLDivElement>(null);

  const [usageOpen, setUsageOpen] = useState(false);
  const [screenshotFiles, setScreenshotFiles] = useState<File[] | null>(null);
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false);
  const [analysisConfirm, setAnalysisConfirm] = useState(false);
  const [recordTab, setRecordTab] = useState<"usage" | "results">("usage");
  const [recordVersion, setRecordVersion] = useState<string>();
  const [pendingNavigation, setPendingNavigation] = useState<{
    notebookId: string;
    messageId?: string;
  } | null>(null);
  const [analysisTargets, setAnalysisTargets] = useState<string[]>([]);
  const [analysisSupplement, setAnalysisSupplement] = useState(false);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [messageText, setMessageText] = useState("");
  const [messageSender, setMessageSender] = useState<Message["sender"]>("self");
  const [rangeOpen, setRangeOpen] = useState(false);
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(1);
  const [rangeDeleting, setRangeDeleting] = useState(false);
  const [searchOpen, setSearchOpen] = useState<{
    query: string;
    scope?: "all" | "current";
  } | null>(null);
  const [searchSession, setSearchSession] = useState<{
    hits: MessageHit[];
    query: string;
    index: number;
  } | null>(null);
  const [pendingJump, setPendingJump] = useState<{
    notebookId: string;
    messageId: string;
    offset?: number;
    highlight?: boolean;
  } | null>(null);
  const [highlightedId, setHighlightedId] = useState("");
  const [pendingImportAnalysis, setPendingImportAnalysis] = useState<{
    notebookId: string;
    messages: Message[];
    relation: Relation;
    fresh?: boolean;
    supplement?: boolean;
  } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<MobileDrawerHandle>(null);
  const closeMenu = useCallback(() => drawer.current?.close(), []);
  const workspace = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const notebookFrame = useRef<HTMLElement>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [editingNotebook, setEditingNotebook] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editScene, setEditScene] = useState<Relation>("general");
  const [trashOpen, setTrashOpen] = useState(false);
  const [notebookDelete, setNotebookDelete] = useState<{
    notes: NotebookSummary[];
    permanent: boolean;
    empty: boolean;
  } | null>(null);
  const [messageDelete, setMessageDelete] = useState<Message | null>(null);
  const [movingNotes, setMovingNotes] = useState<NotebookSummary[] | null>(null);
  const sharePreview = useRef<ShareDialogHandle>(null);
  const [shareSource, setShareSource] = useState<ShareSource | null>(null);
  const [importScene, setImportScene] = useState<Relation>("general");
  const [importTarget, setImportTarget] = useState<"current" | "new" | "append">("new");
  const [importTitle, setImportTitle] = useState("");
  const [importDraft, setImportDraft] = useState("");
  const [importModelSaving, setImportModelSaving] = useState(false);
  const [raw, setRaw] = useState("");
  const [parsed, setParsed] = useState<Parsed[]>([]);
  const [role, setRole] = useState("");
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [overlap, setOverlap] = useState<Message[] | null>(null);
  const [importParsing, setImportParsing] = useState(false);
  const [importDirty, setImportDirty] = useState(false);
  const parsingController = useRef<AbortController | null>(null);
  const [importSelection, setImportSelection] = useState<ImportSelection>({
    start: 1,
    end: Number.MAX_SAFE_INTEGER,
    from: "",
    to: "",
  });
  const importParsed = useMemo(
    () => selectedImport(parsed, importSelection),
    [parsed, importSelection],
  );
  const importMessages = useMemo(() => toMessages(importParsed, role), [importParsed, role]);
  const [apiInfo, setApiInfo] = useState<ApiStatus | null>(null);
  const [modeSaving, setModeSaving] = useState(false);

  const [onboarding, setOnboarding] = useState(() => {
    try {
      return shouldShowOnboarding(window.localStorage);
    } catch {
      return true;
    }
  });
  const finishGuide = () => {
    try {
      markOnboardingSeen(window.localStorage);
    } catch {
      /* Keep the guide dismissible. */
    }
    setOnboarding(false);
  };

  const openSettings = useCallback((tab: SettingsTab = "api", selection?: ModelSelection) => {
    if (selection) setSettingsSelection(selection);
    setHeaderMoreOpen(false);
    setSettingsTab(tab);
  }, []);

  const canShowUpdatePrompt =
    ready &&
    a.status !== "loading" &&
    !switching &&
    !menuOpen &&
    !onboarding &&
    !settingsTab &&
    !reanalyzeOpen &&
    !analysisConfirm &&
    !pendingImportAnalysis &&
    !importing &&
    !mobileComposerOpen &&
    !mobileMessageAction &&
    !editingNotebook &&
    !editingMessage &&
    !rangeOpen &&
    !pendingNavigation &&
    !trashOpen &&
    !notebookDelete &&
    !messageDelete &&
    !movingNotes &&
    !shareSource &&
    !searchOpen &&
    !overlap &&
    !usageOpen;
  const installedUpdatePrompt = updates.showInstalledChanges && canShowUpdatePrompt;
  const updatePrompt =
    updates.showReminder && !updates.showInstalledChanges && canShowUpdatePrompt;

  useEffect(() => {
    let live = true;
    const refresh = () => {
      void getApiStatus()
        .then((status) => {
          if (live) setApiInfo(status);
        })
        .catch(() => {
          if (live) setApiInfo({ configured: false });
        });
    };
    refresh();
    window.addEventListener("notebook-config-changed", refresh);
    return () => {
      live = false;
      window.removeEventListener("notebook-config-changed", refresh);
    };
  }, []);

  useEffect(() => {
    if (!headerMoreOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!headerMoreRef.current?.contains(e.target as Node)) setHeaderMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHeaderMoreOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [headerMoreOpen]);

  useEffect(() => {
    if (!pendingImportAnalysis || !ready || switching) return;
    setPendingImportAnalysis(null);
    if (
      !storageError &&
      notebooks.active?.id === pendingImportAnalysis.notebookId &&
      messages === pendingImportAnalysis.messages &&
      relation === pendingImportAnalysis.relation
    ) {
      if (pendingImportAnalysis.supplement) void a.supplementOnly(messages, relation);
      else void a.run(messages, relation, pendingImportAnalysis.fresh);
    }
  }, [
    pendingImportAnalysis,
    ready,
    switching,
    storageError,
    notebooks.active?.id,
    messages,
    relation,
  ]);

  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const virtual = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 118,
    getItemKey: useCallback((i: number) => messages[i].id, [messages]),
    overscan: 8,
    anchorTo: "end",
    followOnAppend: true,
    scrollEndThreshold: 100,
  });

  const stay = useRef(true);
  useEffect(() => {
    if (messages.length && stay.current)
      virtual.scrollToIndex(messages.length - 1, { align: "end" });
  }, [messages.length]);

  useEffect(() => {
    setSelectedMessageId(null);
    const anchor = notebooks.active?.reading;
    if (pendingJump?.notebookId === notebooks.active?.id) return;
    if (anchor && notebooks.active)
      setPendingJump({
        notebookId: notebooks.active.id,
        messageId: anchor.messageId,
        offset: anchor.offset,
      });
  }, [notebooks.active?.id]);

  useEffect(() => {
    if (!pendingJump || pendingJump.notebookId !== notebooks.active?.id || switching) return;
    const index = messages.findIndex((m) => m.id === pendingJump.messageId);
    if (index < 0) {
      setPendingJump(null);
      return;
    }
    stay.current = false;
    let frame = 0,
      passes = 0;
    const locate = () => {
      virtual.scrollToIndex(index, {
        align: pendingJump.offset === undefined ? "start" : "start",
        behavior: "auto",
      });
      const node = document.getElementById(`message-${pendingJump.messageId}`);
      if (node && pendingJump.offset !== undefined && scroller.current) {
        scroller.current.scrollTop +=
          node.getBoundingClientRect().top -
          scroller.current.getBoundingClientRect().top +
          pendingJump.offset;
      }
      if (++passes < 8) frame = requestAnimationFrame(locate);
      else {
        if (pendingJump.highlight) setHighlightedId(pendingJump.messageId);
        setPendingJump(null);
      }
    };
    frame = requestAnimationFrame(locate);
    return () => cancelAnimationFrame(frame);
  }, [pendingJump, notebooks.active?.id, messages, switching]);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(""), 3000);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  const openInspector = useCallback(
    (tab: InspectorTab, messageId?: string, detent: SheetDetent = "peek") => {
      setInspectorTab(tab);
      setInspectorDetent(detent);
      setInspectorOpen(true);
      if (messageId) {
        setSelectedMessageId(messageId);
        if (typeof window !== "undefined" && window.innerWidth <= 800 && notebooks.active) {
          setPendingJump({ notebookId: notebooks.active.id, messageId, offset: -16 });
        }
      }
    },
    [notebooks.active],
  );

  async function navigateMessage(hit: MessageHit) {
    if (notebooks.active?.id !== hit.notebookId && a.status === "loading") {
      setPendingNavigation({ notebookId: hit.notebookId, messageId: hit.messageId });
      return;
    }
    if (notebooks.active?.id !== hit.notebookId && !(await notebooks.select(hit.notebookId)))
      return;
    setPendingJump({ notebookId: hit.notebookId, messageId: hit.messageId, highlight: true });
  }

  function cycleSearch(delta: number) {
    if (!searchSession?.hits.length) return;
    const index =
      (searchSession.index + delta + searchSession.hits.length) % searchSession.hits.length;
    setSearchSession({ ...searchSession, index });
    void navigateMessage(searchSession.hits[index]);
  }

  // Global keyboard shortcuts (Cmd/Ctrl+K, Cmd/Ctrl+F, F3) & quick desktop paste
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "k" && !document.querySelector(".overlay")) {
        event.preventDefault();
        setSearchOpen({ query: "", scope: "all" });
        return;
      }
      if (mod && event.key.toLowerCase() === "f" && !document.querySelector(".overlay")) {
        event.preventDefault();
        setSearchOpen({ query: "", scope: event.shiftKey ? "all" : "current" });
        return;
      }
      if (event.key === "F3" && searchSession && !document.querySelector(".overlay")) {
        event.preventDefault();
        cycleSearch(event.shiftKey ? -1 : 1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [notebooks.active?.id, searchSession]);

  const busy = a.status === "loading" || switching || importParsing || modeSaving;

  useEffect(() => {
    const onGlobalPaste = (e: ClipboardEvent) => {
      if (document.querySelector(".overlay") || busy || storageError || !ready) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      const files = [...(e.clipboardData?.files ?? [])].filter((f) =>
        f.type.startsWith("image/"),
      );
      if (files.length) {
        e.preventDefault();
        setScreenshotFiles(files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text.trim()) {
        e.preventDefault();
        setInput((prev) => (prev ? `${prev}\n${text}` : text));
        if (window.innerWidth <= 800) setMobileComposerOpen(true);
        else {
          setComposerExpanded(true);
          requestAnimationFrame(() => composerTextareaRef.current?.focus());
        }
      }
    };
    window.addEventListener("paste", onGlobalPaste);
    return () => window.removeEventListener("paste", onGlobalPaste);
  }, [busy, storageError, ready, setInput]);

  useEffect(() => {
    window.__notebookBack = () => {
      if (dismissNotebookDrag()) return true;
      if (dismissSelect()) return true;
      if (headerMoreOpen) {
        setHeaderMoreOpen(false);
        return true;
      }
      if (installedUpdatePrompt) {
        updates.acknowledgeInstalledChanges();
        return true;
      }
      if (updatePrompt) {
        updates.snooze();
        return true;
      }
      if (mobileMessageAction) {
        setMobileMessageAction(null);
        return true;
      }
      if (mobileComposerOpen) {
        setMobileComposerOpen(false);
        return true;
      }
      if (usageOpen) {
        setUsageOpen(false);
        return true;
      }
      if (pendingNavigation) {
        setPendingNavigation(null);
        return true;
      }
      if (searchOpen) {
        setSearchOpen(null);
        return true;
      }
      if (reanalyzeOpen) {
        setReanalyzeOpen(false);
        return true;
      }
      if (analysisConfirm) {
        setAnalysisConfirm(false);
        return true;
      }
      if (messageDelete) {
        setMessageDelete(null);
        return true;
      }
      if (editingMessage) {
        setEditingMessage(null);
        return true;
      }
      if (rangeOpen) {
        setRangeOpen(false);
        return true;
      }
      if (notebookDelete) {
        setNotebookDelete(null);
        return true;
      }
      if (movingNotes) {
        setMovingNotes(null);
        return true;
      }
      if (shareSource) {
        return sharePreview.current?.back() ?? true;
      }
      if (trashOpen) {
        setTrashOpen(false);
        return true;
      }
      if (editingNotebook) {
        setEditingNotebook(false);
        return true;
      }
      if (onboarding) {
        finishGuide();
        return true;
      }
      if (overlap) {
        setOverlap(null);
        return true;
      }
      if (settingsTab) {
        if (settingsTab === "backup" && backupBusy) return true;
        setSettingsTab(null);
        return true;
      }
      if (screenshotFiles) {
        setScreenshotFiles(null);
        return true;
      }
      if (importing) {
        setImporting(false);
        return true;
      }
      if (typeof window !== "undefined" && window.innerWidth <= 800 && inspectorOpen) {
        if (inspectorDetent === "full") setInspectorDetent("peek");
        else setInspectorOpen(false);
        return true;
      }
      if (drawer.current?.isOpen()) {
        closeMenu();
        return true;
      }
      return false;
    };
    return () => {
      delete window.__notebookBack;
    };
  }, [
    headerMoreOpen,
    mobileMessageAction,
    mobileComposerOpen,
    overlap,
    importing,
    screenshotFiles,
    settingsTab,
    backupBusy,
    onboarding,
    usageOpen,
    pendingNavigation,
    searchOpen,
    reanalyzeOpen,
    analysisConfirm,
    updatePrompt,
    installedUpdatePrompt,
    updates.snooze,
    updates.acknowledgeInstalledChanges,
    editingNotebook,
    editingMessage,
    rangeOpen,
    trashOpen,
    notebookDelete,
    messageDelete,
    movingNotes,
    shareSource,
    inspectorOpen,
    inspectorDetent,
    closeMenu,
  ]);

  const ov = a.overview;
  const value = ov?.affinity.value;
  const quality = meanQuality(messages, a.lines);
  const romantic = isRomantic(relation);
  const metric = metricLabel(relation);
  const last = a.trend.at(-1);
  const previous = a.trend.at(-2);
  const delta =
    a.status === "complete" && last?.value != null && previous?.value != null
      ? last.value - previous.value
      : null;

  async function start(ms: Message[]) {
    const note = await notebooks.checkpointAnalysis("追加分析前");
    if (!note) return;
    setMessages(ms);
    setInput("");
    setComposerExpanded(false);
    setMobileComposerOpen(false);
    setPendingImportAnalysis({ notebookId: note.id, messages: ms, relation });
  }

  async function beginCurrentAnalysis(fresh = false, supplement = false) {
    const note = await notebooks.checkpointAnalysis(
      fresh ? "重新分析前" : supplement ? "补充分析前" : "继续分析前",
    );
    if (note)
      setPendingImportAnalysis({
        notebookId: note.id,
        messages: note.conversation.messages,
        relation: note.conversation.relation,
        fresh,
        supplement,
      });
  }

  function requestAnalysis(ids: string[] = [], supplement = false) {
    setAnalysisTargets(ids);
    setAnalysisSupplement(supplement);
    setAnalysisConfirm(true);
  }

  function locateCurrentMessage(messageId: string) {
    if (typeof window !== "undefined" && window.innerWidth <= 800 && inspectorDetent === "full") {
      setInspectorDetent("peek");
    }
    if (notebooks.active)
      setPendingJump({ notebookId: notebooks.active.id, messageId, highlight: true });
  }

  function openMessageEdit(message: Message) {
    setMobileMessageAction(null);
    setEditingMessage(message);
    setMessageText(message.text);
    setMessageSender(message.sender);
  }

  const validRange =
    Number.isInteger(rangeStart) &&
    Number.isInteger(rangeEnd) &&
    rangeStart >= 1 &&
    rangeEnd >= rangeStart &&
    rangeEnd <= messages.length;
  const rangeIds = validRange ? messages.slice(rangeStart - 1, rangeEnd).map((m) => m.id) : [];

  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) {
      setNotice("文本文件超过 8 MB，请按日期分文件导入。");
      return;
    }
    try {
      const text = await file.text();
      if (text.includes("\uFFFD")) {
        setNotice("文件编码无法完整读取，请另存为 UTF-8 文本后再导入。");
        return;
      }
      if (!text.trim()) {
        setNotice("这个文件没有可读取的文字。");
        return;
      }
      void prepare(text, true, file.name.replace(/\.(txt|md|log)$/i, ""));
    } catch {
      setNotice("文本文件读取失败，请重试或直接粘贴内容。");
    }
  }

  function add(ms: Message[], mode: "auto" | "append" | "skip" = "auto") {
    const m = mergeMessages(messages, ms, mode);
    if (m.messages.length > 100_000) {
      setNotice("单份手记最多 10 万条消息，请缩小导入范围或另建手记。");
      return;
    }
    if (m.ambiguous) {
      setOverlap(ms);
      return;
    }
    if (!m.added) {
      setNotice("没有新增消息，这段已经分析过了。");
      setInput("");
      return;
    }
    setNotice("");
    void start(m.messages);
  }

  async function prepare(text: string, separate = false, title = "") {
    if (!ready || busy || storageError) return;
    if (!text.trim()) return;
    if (text.length > MAX_IMPORT_CHARS) {
      setNotice("这次文字超过 800 万字符，请按日期分段导入。");
      return;
    }
    parsingController.current?.abort();
    const controller = new AbortController();
    parsingController.current = controller;
    setImportParsing(true);
    let p: Awaited<ReturnType<typeof parseChatAsync>>;
    try {
      p = await parseChatAsync(text, controller.signal);
    } catch (e) {
      setNotice(
        controller.signal.aborted ? "已取消识别，现有手记未修改。" : (e as Error).message,
      );
      return;
    } finally {
      if (parsingController.current === controller) {
        parsingController.current = null;
        setImportParsing(false);
      }
    }
    const names = [...new Set(p.messages.map((x) => x.speaker))];
    setRaw(text);
    setParsed(p.messages);
    setImportDirty(false);
    setImportSelection({ start: 1, end: p.messages.length, from: "", to: "" });
    setRole(names.includes(self) ? self : names.includes("我") ? "我" : "");
    setImportScene(relation);
    const fillCurrent = notebooks.canFill(text);
    setImportTarget(
      fillCurrent
        ? "current"
        : !separate && messages.length && names.every((n) => n === self || n === other)
          ? "append"
          : "new",
    );
    setImportTitle(
      fillCurrent && notebooks.active?.title !== "新手记" ? notebooks.active?.title || title : title,
    );
    setImportDraft(text);
    setMobileComposerOpen(false);
    setImporting(true);
  }

  async function confirmImport(analyze = true) {
    if (importTooMany) return;
    const names = [...new Set(importParsed.map((x) => x.speaker))];
    const nextOther = names.find((n) => n !== role) || "对方";
    const imported = importMessages;
    if (importTarget === "append" && canAppend) {
      setImporting(false);
      if (analyze) add(imported);
      else {
        const merged = mergeMessages(messages, imported);
        if (merged.ambiguous) {
          setNotice(
            "存在可能重复的记录。请用开始分析的导入流程确认合并方式，或保存为新手记。",
          );
          return;
        }
        const saved = { ...notebooks.snapshot(), messages: merged.messages, completed: false };
        setMessages(merged.messages);
        setInput("");
        setComposerExpanded(false);
        a.restore(saved);
      }
      return;
    }
    const conversation = {
      ...emptyConversation(importScene),
      messages: imported,
      self: role,
      other: nextOther,
    };
    const note =
      importTarget === "current" && canFillCurrent
        ? await notebooks.fill(
            conversation,
            importTitle || `${nextOther}的对话手记`,
            nextOther,
            importDraft,
          )
        : await notebooks.create(conversation, importTitle || `${nextOther}的对话手记`, nextOther);
    if (!note) return;
    setImporting(false);
    setComposerExpanded(false);
    setNotice("");
    setOverlap(null);
    if (analyze)
      setPendingImportAnalysis({
        notebookId: note.id,
        messages: note.conversation.messages,
        relation: note.conversation.relation,
      });
  }

  function resetViews() {
    setNotice("");
    setSettingsTab(null);
    setOverlap(null);
    setImporting(false);
    setMobileComposerOpen(false);
    setMobileMessageAction(null);
    setHeaderMoreOpen(false);
    setReanalyzeOpen(false);
    setPendingImportAnalysis(null);
    stay.current = true;
  }

  async function createNotebook() {
    closeMenu();
    if (a.status === "loading") {
      setPendingNavigation({ notebookId: "__new__" });
      return;
    }
    if (await notebooks.create()) resetViews();
  }

  async function selectNotebook(id: string) {
    closeMenu();
    if (id === notebooks.active?.id) return;
    if (a.status === "loading") {
      setPendingNavigation({ notebookId: id });
      return;
    }
    if (await notebooks.select(id)) resetViews();
  }

  async function editNotebook(id = notebooks.active?.id) {
    if (!id) return;
    closeMenu();
    setHeaderMoreOpen(false);
    const note = id === notebooks.active?.id ? notebooks.active : await notebooks.select(id);
    if (!note) return;
    setNotice("");
    setEditTitle(note.title);
    setEditContact(note.contact);
    setEditScene(id === notebooks.active?.id ? relation : note.conversation.relation);
    setEditingNotebook(true);
  }

  function requestNotebookDelete(
    note: NotebookSummary | NotebookSummary[],
    permanent = false,
    empty = false,
  ) {
    const notes = Array.isArray(note) ? note : [note];
    if (!notes.length) return;
    setSettingsTab(null);
    setNotebookDelete({ notes, permanent, empty });
  }

  async function confirmNotebookDelete() {
    if (!notebookDelete) return;
    const ids = notebookDelete.notes.map((note) => note.id);
    const result = notebookDelete.permanent
      ? await notebooks.purgeMany(ids)
      : await notebooks.recycleMany(ids);
    if (!result) return;
    setNotice(
      notebookDelete.permanent
        ? `已彻底删除 ${ids.length} 份手记，其他记录不受影响。`
        : `已将 ${ids.length} 份手记移入回收站，可随时恢复。`,
    );
    setNotebookDelete(null);
  }

  async function confirmMessageDelete() {
    if (!messageDelete || !(await notebooks.deleteMessages([messageDelete.id]))) return;
    if (selectedMessageId === messageDelete.id) setSelectedMessageId(null);
    setMessageDelete(null);
    setNotice("消息已删除，可撤销最近一次修改。依赖变化的结果已清除，需要时继续分析。");
  }

  const openTrash = () => {
    closeMenu();
    setTrashOpen(true);
  };

  async function recoverNotebooks(notes: NotebookSummary[]) {
    if (notes.length && (await notebooks.recoverMany(notes.map((note) => note.id))))
      setNotice(`已恢复 ${notes.length} 份手记，原文、分析和草稿保留。`);
  }

  async function saveNotebookEdit() {
    if (!(await notebooks.rename(editTitle, editContact, editScene))) return;
    setEditingNotebook(false);
    setNotice("已保存；新场景可按需分析。");
  }

  async function moveNotebooks(scene: Relation, contact: string) {
    if (!movingNotes || !(await notebooks.move(movingNotes.map((note) => note.id), scene, contact)))
      return;
    setMovingNotes(null);
    setNotice("手记已移动，分析和草稿保留。");
  }

  async function moveNotebookTo(notes: NotebookSummary[], scene: Relation, contact: string) {
    if (await notebooks.move(notes.map((note) => note.id), scene, contact)) setNotice("手记已移动");
  }

  const names = [...new Set(importParsed.map((x) => x.speaker))];
  const canAppend =
    !!messages.length &&
    role === self &&
    names.every((name) => name === self || name === other) &&
    importScene === relation;
  const canFillCurrent = notebooks.canFill(importDraft);
  const effectiveImportTarget =
    importTarget === "current" && canFillCurrent
      ? "current"
      : importTarget === "append" && canAppend
        ? "append"
        : "new";
  const libraryDisabled = !ready || switching || !!storageError;
  const manageDisabled = libraryDisabled || busy;

  const folderActions = {
    moveTo: (notes: NotebookSummary[], scene: Relation, contact: string) =>
      void moveNotebookTo(notes, scene, contact),
    edit: (id: string) => void editNotebook(id),
    move: (notes: NotebookSummary[]) => setMovingNotes(notes),
    recycle: (note: NotebookSummary) => requestNotebookDelete(note),
    searchMessages: (query: string) => {
      closeMenu();
      setSearchOpen({ query, scope: "all" });
    },
    recycleMany: (notes: NotebookSummary[]) => requestNotebookDelete(notes),
    trashCount: notebooks.trashItems.length,
    openTrash,
    manageDisabled,
  };

  const importTooMany =
    (effectiveImportTarget === "append"
      ? mergeMessages(messages, importMessages).messages.length
      : importMessages.length) > 100_000;
  const importInvalid =
    importTooMany ||
    busy ||
    importDirty ||
    importModelSaving ||
    !!storageError ||
    !role ||
    !importParsed.length ||
    importParsed.some((row) => !row.text.trim()) ||
    names.length > 2 ||
    names.includes("未分配") ||
    (!names.includes(role) && role !== "__self_absent__");

  const selectedIndex = selectedMessageId
    ? messages.findIndex((m) => m.id === selectedMessageId)
    : -1;
  const selectedMessage = selectedIndex >= 0 ? messages[selectedIndex] : undefined;

  const analysisSelection = apiInfo
    ? analysisMode(apiInfo, a.semanticEnabled, a.semanticMode)
    : null;
  const primaryAnalysis = analysisSelection?.primary;
  const selectedMode = analysisSelection?.selectedMode ?? a.semanticMode ?? "deepseek";

  async function changeWorkflow(mode: SemanticMode) {
    if (busy || !apiInfo) return;
    const selection = judgmentSelection(apiInfo, mode);
    const configured =
      apiInfo.profiles?.some((p) => p.provider === selection.provider && p.configured) ||
      (apiInfo.configured && apiInfo.provider === selection.provider);
    if (!configured) {
      a.changeSemanticMode(mode);
      openSettings("api", selection);
      return;
    }
    setModeSaving(true);
    try {
      if (isNative) setApiInfo(await saveMobileConfig(selection.provider, "", selection.model));
      a.changeSemanticMode(mode);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "模型切换失败，请重试。");
    } finally {
      setModeSaving(false);
    }
  }

  const activeNotebookSnapshot = useMemo(
    () =>
      notebooks.active
        ? { ...notebooks.active, conversation: notebooks.snapshot() }
        : undefined,
    [notebooks.active, messages, a.lines, a.overview, a.trend, relation, self, other],
  );
  const openFollowupCount = useMemo(
    () => (activeNotebookSnapshot ? summarizeNotebook(activeNotebookSnapshot).openFollowups ?? 0 : 0),
    [activeNotebookSnapshot],
  );

  const showDesktopExpandedComposer = !messages.length || composerExpanded || !!input.trim();
  const activeTitle = notebooks.active?.title || (messages.length ? `${other}的对话手记` : "新建对话手记");
  const hasSettingsAttention = updates.hasUpdate || (apiInfo != null && !apiInfo.configured);

  const inlineModeControl = a.semanticEnabled ? (
    <AnalysisModeSelector
      mode={selectedMode}
      change={(mode) => void changeWorkflow(mode)}
      disabled={busy || !ready || !apiInfo}
    />
  ) : (
    isNative && (
      <ModelSelector
        status={apiInfo}
        disabled={busy || !ready}
        changed={setApiInfo}
        notice={setNotice}
        configure={(selection) => openSettings("api", selection)}
      />
    )
  );

  const fieldModeControl = a.semanticEnabled ? (
    <AnalysisModeSelector
      field
      label="分析方式"
      mode={selectedMode}
      change={(mode) => void changeWorkflow(mode)}
      disabled={busy || !ready || !apiInfo}
    />
  ) : (
    isNative && (
      <ModelSelector
        field
        status={apiInfo}
        disabled={busy || !ready}
        changed={setApiInfo}
        notice={setNotice}
        configure={(selection) => openSettings("api", selection)}
      />
    )
  );

  const hasRecords =
    !!(
      a.analysisUsage ||
      a.semanticUsage ||
      a.failedAnalysisUsage ||
      notebooks.runHistory.length > 0 ||
      notebooks.versions.length > 0
    );

  return (
    <main className={`app${isDesktop ? " desktop-app" : ""}${isMobile ? " mobile-app" : ""}`}>
      <div ref={workspace} className="workspace">
        <section
          ref={notebookFrame}
          className={`notebook${messages.length ? "" : " is-empty"}${inspectorOpen ? " has-inspector" : ""}`}
          aria-label="对话分析工作台"
        >
          {isDesktop && <SidebarResize container={notebookFrame} />}

          {/* Hidden shared file input */}
          <input
            ref={fileInput}
            type="file"
            accept=".txt,.md,.log,text/plain"
            aria-label="选择对话文本文件"
            hidden
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void importFile(file);
            }}
          />

          {/* LEFT SIDEBAR (Desktop > 800px) */}
          <nav className="chat-rail" aria-label="工作空间导航">
            <div className="brand">
              <span className="brand-mark">
                <NotebookPen size={22} strokeWidth={1.8} />
              </span>
              <div className="brand-title">
                <strong>对话手记</strong>
                <span>本机保存 · 随时复盘</span>
              </div>
            </div>

            <div className="rail-folders-scroll">
              <ConversationFolders
                compact
                items={notebooks.items}
                activeId={notebooks.active?.id}
                disabled={libraryDisabled}
                {...folderActions}
                select={(id) => void selectNotebook(id)}
                create={() => void createNotebook()}
              />
            </div>

            <div className="rail-bottom-bar">
              <div className="rail-quick-imports">
                <button
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => fileInput.current?.click()}
                >
                  <Upload size={15} />
                  <span>导入文本</span>
                </button>
                <button
                  type="button"
                  disabled={!ready || busy || switching || !!storageError}
                  onClick={() => setScreenshotFiles([])}
                >
                  <ScanText size={15} />
                  <span>识图</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void prepare(exampleForRelation(relation))}
                >
                  <BookOpen size={15} />
                  <span>示例</span>
                </button>
              </div>
              <button
                type="button"
                className="rail-settings-entry"
                onClick={() => openSettings(apiInfo && !apiInfo.configured ? "api" : "appearance")}
              >
                <Settings2 size={17} />
                <span>设置与数据</span>
                {hasSettingsAttention && (
                  <small className="rail-attention-pill">
                    {updates.hasUpdate ? "新版本" : "待配置"}
                  </small>
                )}
              </button>
            </div>
          </nav>

          {/* COMPACT UNIFIED TOP HEADER (Desktop + Mobile) */}
          <header className={`chat-head${messages.length ? " has-messages" : ""}`}>
            <button
              ref={menuButton}
              type="button"
              className="icon mobile-menu-toggle"
              aria-label="打开手记列表与菜单"
              aria-expanded="false"
              aria-controls="mobile-workspace-menu"
              onClick={() => drawer.current?.toggle()}
            >
              <Menu size={22} />
              {hasSettingsAttention && <span className="update-dot" aria-hidden="true" />}
            </button>

            {/* Desktop inline title + compact scene/model controls */}
            <div className="header-primary">
              <button
                type="button"
                className="notebook-title-btn"
                disabled={manageDisabled}
                onClick={() => void editNotebook()}
                title="点击重命名或整理分类"
              >
                <strong>{activeTitle}</strong>
                <Pencil size={13} className="title-edit-icon" aria-hidden="true" />
              </button>
              {messages.length > 0 && (
                <span className="header-msg-count">{messages.length.toLocaleString()} 条</span>
              )}
              <div className="header-desktop-controls">
                <ToggleSelect
                  className="scene-select compact-scene-select"
                  aria-label="分析场景"
                  value={relation}
                  disabled={!ready || busy || !!storageError}
                  onChange={(v) => {
                    setNotice("");
                    void changeRelation(v as Relation);
                  }}
                >
                  {Object.entries(RELATIONS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </ToggleSelect>
                {!inspectorOpen && inlineModeControl}
              </div>
            </div>

            {/* Mobile compact centered title + one-tap overview/scene pill */}
            <div className="mobile-header-center">
              <button
                type="button"
                className="mobile-title-trigger"
                onClick={() => openInspector("overview", undefined, "peek")}
              >
                <strong className="mobile-title-text">{activeTitle}</strong>
                <span className="mobile-subtitle-line">
                  {RELATIONS[relation]}
                  {messages.length ? ` · ${messages.length}条` : ""}
                  {value != null ? ` · ${metric} ${value}` : " · 查看总览"}
                  <ArrowUpRight size={11} aria-hidden="true" />
                </span>
              </button>
            </div>

            {/* Right Header Tools */}
            <div className="header-tools">
              {messages.length > 0 && (
                <div className="density-segmented desktop-only" role="group" aria-label="阅读标注密度">
                  {(["clean", "focus", "full"] as ReadingDensity[]).map((mode) => (
                    <button
                      type="button"
                      key={mode}
                      aria-pressed={density === mode}
                      className={density === mode ? "is-active" : ""}
                      onClick={() => setDensity(mode)}
                    >
                      {READING_DENSITY_LABELS[mode]}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                className={`score-pill desktop-only${inspectorOpen && inspectorTab === "overview" ? " is-active" : ""}`}
                onClick={() => {
                  if (inspectorOpen && inspectorTab === "overview") setInspectorOpen(false);
                  else openInspector("overview");
                }}
                aria-label={`查看${metric}与总览`}
              >
                <span>{metric}</span>
                <strong>{value ?? "—"}</strong>
                {delta != null && delta !== 0 && (
                  <small>
                    {delta > 0 ? "+" : ""}
                    {delta}
                  </small>
                )}
              </button>

              {apiInfo && !apiInfo.configured && (
                <button
                  type="button"
                  className="api-badge desktop-only"
                  onClick={() => openSettings("api")}
                >
                  <span />
                  配置 API
                </button>
              )}

              <IconButton
                label="全局搜索 (Ctrl+K)"
                className="search-entry"
                disabled={libraryDisabled}
                onClick={() => setSearchOpen({ query: "", scope: "all" })}
              >
                <Search size={18} />
              </IconButton>

              {!!messages.length && (
                <IconButton
                  label="分享对话片段"
                  className="share-entry desktop-only"
                  disabled={busy || !ready}
                  onClick={() =>
                    setShareSource({
                      title: notebooks.active?.title || "对话片段",
                      conversation: notebooks.snapshot(),
                    })
                  }
                >
                  <Share2 size={18} />
                </IconButton>
              )}

              <div className="header-more-wrap" ref={headerMoreRef}>
                <button
                  type="button"
                  className="icon"
                  aria-label="更多操作与阅读密度"
                  aria-expanded={headerMoreOpen}
                  onClick={() => setHeaderMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={20} />
                </button>
                {headerMoreOpen && (
                  <div className="header-more-popover" role="menu" aria-label="手记更多操作">
                    <div className="popover-density-section">
                      <span>阅读标注密度</span>
                      <div className="density-segmented">
                        {(["clean", "focus", "full"] as ReadingDensity[]).map((mode) => (
                          <button
                            type="button"
                            key={mode}
                            aria-pressed={density === mode}
                            className={density === mode ? "is-active" : ""}
                            onClick={() => setDensity(mode)}
                          >
                            {READING_DENSITY_LABELS[mode]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={manageDisabled}
                      onClick={() => void editNotebook()}
                    >
                      <Pencil size={15} />
                      <span>重命名与分类</span>
                    </button>
                    {!!messages.length && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busy || !ready}
                        onClick={() => {
                          setHeaderMoreOpen(false);
                          setShareSource({
                            title: notebooks.active?.title || "对话片段",
                            conversation: notebooks.snapshot(),
                          });
                        }}
                      >
                        <Share2 size={15} />
                        <span>分享或导出片段</span>
                      </button>
                    )}
                    {!!messages.length && (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={manageDisabled}
                        onClick={() => {
                          setHeaderMoreOpen(false);
                          setRangeStart(1);
                          setRangeEnd(messages.length);
                          setRangeDeleting(false);
                          setRangeOpen(true);
                        }}
                      >
                        <ListChecks size={15} />
                        <span>批量管理消息范围</span>
                      </button>
                    )}
                    {hasRecords && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setHeaderMoreOpen(false);
                          setRecordTab("usage");
                          setRecordVersion(undefined);
                          setUsageOpen(true);
                        }}
                      >
                        <BarChart3 size={15} />
                        <span>分析记录与历史版本</span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={libraryDisabled}
                      onClick={() => {
                        setHeaderMoreOpen(false);
                        void createNotebook();
                      }}
                    >
                      <Plus size={15} />
                      <span>新建空白手记</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openSettings("notebook")}
                    >
                      <Settings2 size={15} />
                      <span>设置与数据中心</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className={`icon inspector-toggle-btn desktop-only${inspectorOpen ? " is-active" : ""}`}
                aria-label={inspectorOpen ? "收起右侧检视与手记栏" : "展开右侧检视与手记栏"}
                aria-pressed={inspectorOpen}
                data-tooltip={inspectorOpen ? "收起检视栏" : "展开检视与我的手记"}
                onClick={() => setInspectorOpen((v) => !v)}
              >
                <PanelRight size={19} />
                {openFollowupCount > 0 && !inspectorOpen && (
                  <span className="inspector-badge-dot" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          {/* MAIN READING STREAM */}
          <div className={`chat-reading${searchSession ? " has-search" : ""}`}>
            {searchSession && (
              <div className="chat-search-nav">
                <span>
                  “{searchSession.query}” · {searchSession.index + 1}/{searchSession.hits.length}
                </span>
                <IconButton label="查找上一条" onClick={() => cycleSearch(-1)}>
                  <ArrowLeft size={16} />
                </IconButton>
                <IconButton label="查找下一条" onClick={() => cycleSearch(1)}>
                  <ArrowRight size={16} />
                </IconButton>
                <IconButton label="结束查找" onClick={() => setSearchSession(null)}>
                  <X size={16} />
                </IconButton>
              </div>
            )}

            <div
              ref={scroller}
              id="chat-records"
              className="chat-scroll"
              role="region"
              aria-label="聊天记录"
              onScroll={(e) => {
                const el = e.currentTarget;
                stay.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
                const top = el.getBoundingClientRect().top;
                const node = Array.from(el.querySelectorAll<HTMLElement>(".message[data-index]")).find(
                  (n) => n.getBoundingClientRect().bottom > top,
                );
                const message = node && messages[Number(node.dataset.index)];
                if (node && message && !pendingJump) {
                  notebooks.rememberReading({
                    messageId: message.id,
                    offset: Math.max(0, top - node.getBoundingClientRect().top),
                  });
                }
              }}
            >
              {!messages.length ? (
                <div className="empty">
                  <div className="empty-illustration" aria-hidden="true">
                    <span className="sketch-note">
                      <FileText size={38} strokeWidth={1.5} />
                      <i />
                    </span>
                    <span className="sketch-chat">
                      <MessageCircle size={28} strokeWidth={1.6} />
                    </span>
                    <span className="sketch-spark">
                      <Sparkles size={23} strokeWidth={1.8} />
                    </span>
                  </div>
                  <h2>从一段双人对话开始</h2>
                  <p>
                    选好当前沟通场景，粘贴文字或上传聊天截图。
                    <br />
                    系统会逐句梳理情绪、表层意图与潜在待办，留给你安静复盘的空间。
                  </p>
                  <div className="getting-started">
                    <span>
                      <b>1</b>选择场景
                    </span>
                    <ChevronRight size={13} />
                    <span>
                      <b>2</b>粘贴或识图
                    </span>
                    <ChevronRight size={13} />
                    <span>
                      <b>3</b>对照记手记
                    </span>
                  </div>
                  <div className="empty-quick-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => void prepare(exampleForRelation(relation))}
                    >
                      <BookOpen size={16} />
                      <span>试试一段示例对话</span>
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={!ready || busy || switching || !!storageError}
                      onClick={() => setScreenshotFiles([])}
                    >
                      <ScanText size={16} />
                      <span>识别聊天截图</span>
                    </button>
                  </div>
                  <p className="source-hint">支持微信 · QQ · WhatsApp 文本与多张聊天截图拼接</p>
                </div>
              ) : (
                <div
                  style={{
                    height: virtual.getTotalSize(),
                    position: "relative",
                    width: "100%",
                  }}
                >
                  {virtual.getVirtualItems().map((row) => {
                    const i = row.index;
                    const m = messages[i];
                    const r = a.lines[m.id];
                    const isFav = !!notebooks.active?.favorites?.includes(m.id);

                    return (
                      <div
                        key={m.id}
                        data-index={row.index}
                        ref={virtual.measureElement}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: `translateY(${row.start}px)`,
                        }}
                        id={`message-${m.id}`}
                        className={`message ${m.sender}${highlightedId === m.id ? " is-highlighted" : ""}`}
                      >
                        <ChatMessage
                          message={m}
                          result={r}
                          self={self}
                          other={other}
                          showTime={i === 0 || m.timestamp !== messages[i - 1].timestamp}
                          busy={busy}
                          showSemantics={a.semanticEnabled}
                          density={density}
                          favorited={isFav}
                          selected={inspectorOpen && inspectorTab === "message" && selectedMessageId === m.id}
                          detail={() => openInspector("message", m.id, "peek")}
                          analyze={() => requestAnalysis()}
                          onLongPress={() => setMobileMessageAction(m)}
                          trailing={
                            <div className="message-hover-tools">
                              <button
                                type="button"
                                className="icon message-action-icon"
                                aria-label={`收藏第 ${i + 1} 条消息`}
                                data-tooltip={isFav ? "取消收藏" : "收藏原话"}
                                disabled={manageDisabled}
                                onClick={() => void notebooks.toggleFavorite(m.id)}
                              >
                                <Bookmark size={15} strokeWidth={1.8} />
                              </button>
                              <button
                                type="button"
                                className="icon message-action-icon message-actions-toggle"
                                aria-label={`剖析与管理第 ${i + 1} 条消息`}
                                data-tooltip="单句解读、编辑或删除"
                                onClick={() => openInspector("message", m.id, "peek")}
                              >
                                <MoreHorizontal size={16} strokeWidth={1.8} />
                              </button>
                            </div>
                          }
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* INLINE NOTICE / STATUS BANNER (only when active notice/error/undo exists while collapsed) */}
          {(storageError || notice || notebooks.workspaceNotice || a.error || a.semanticNotice || notebooks.active?.undo) && (
            <div className="status-strip" role="status" aria-live="polite">
              <span className={a.error || storageError ? "error-inline" : ""}>
                {storageError || a.error || notice || notebooks.workspaceNotice || a.semanticNotice}
              </span>
              <div className="status-strip-actions">
                {storageError && notebooks.active && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => void notebooks.retrySave()}
                  >
                    重试保存
                  </button>
                )}
                {notebooks.active?.undo && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={manageDisabled}
                    onClick={() =>
                      void notebooks.undoMessages().then((note) => {
                        if (note) setNotice("已撤销最近一次消息修改，原文和各场景结果已恢复。");
                      })
                    }
                  >
                    <ArrowLeft size={13} /> 撤销{notebooks.active.undo.label}
                  </button>
                )}
                {notice && !storageError && !a.error && (
                  <button type="button" className="icon" aria-label="关闭提示" onClick={() => setNotice("")}>
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* BOTTOM BAR: Desktop Progressive Capsule/Composer + Mobile Thumb Bar */}
          <div className="bottom-dock">
            {/* Desktop (> 800px) */}
            <div className="desktop-composer-shell">
              {!showDesktopExpandedComposer ? (
                <div className="composer-capsule">
                  <button
                    type="button"
                    className="capsule-expand-trigger"
                    disabled={!ready || switching || !!storageError}
                    onClick={() => {
                      setComposerExpanded(true);
                      requestAnimationFrame(() => composerTextareaRef.current?.focus());
                    }}
                  >
                    <Plus size={16} />
                    <span>追加新对话（点击输入，或直接按 Ctrl+V 粘贴文字/截图）…</span>
                  </button>

                  <div className="capsule-status-tools">
                    {busy ? (
                      <span className="capsule-progress" aria-live="polite">
                        <span className="working" />
                        <span>
                          分析中 {a.progress.done}/{a.progress.total}
                        </span>
                        <button type="button" className="text-button" onClick={a.cancel}>
                          停止
                        </button>
                      </span>
                    ) : a.status === "error" ? (
                      <button
                        type="button"
                        className="text-button error-inline"
                        onClick={() => requestAnalysis()}
                      >
                        <CircleAlert size={14} /> 重试分析
                      </button>
                    ) : a.status !== "complete" && messages.length ? (
                      <button
                        type="button"
                        className="capsule-analyze-btn"
                        onClick={() => requestAnalysis()}
                      >
                        <Sparkles size={14} /> 继续分析
                      </button>
                    ) : a.status === "complete" ? (
                      <span className="capsule-done">
                        <Check size={13} />
                        {a.semanticEnabled && a.semanticStatus === "error"
                          ? "基础已完成"
                          : "已分析"}
                      </span>
                    ) : null}

                    <IconButton
                      label="导入文本文件"
                      disabled={!ready || busy}
                      onClick={() => fileInput.current?.click()}
                    >
                      <Upload size={17} />
                    </IconButton>
                    <IconButton
                      label="识别聊天截图"
                      disabled={!ready || busy || switching || !!storageError}
                      onClick={() => setScreenshotFiles([])}
                    >
                      <ScanText size={17} />
                    </IconButton>
                    {a.status === "complete" &&
                      !busy &&
                      !storageError &&
                      !!messages.length &&
                      (a.overview || Object.keys(a.lines).length > 0) &&
                      primaryAnalysis?.configured && (
                        <IconButton
                          label="重新分析"
                          disabled={busy || !!storageError || !ready}
                          onClick={() => setReanalyzeOpen(true)}
                        >
                          <RotateCcw size={17} />
                        </IconButton>
                      )}
                    {!storageError &&
                      a.semanticEnabled &&
                      messages.some((m) => m.sender === "other" && a.lines[m.id]?.emotions) && (
                        <IconButton
                          label="补充表达方式与潜台词"
                          disabled={busy}
                          onClick={() => requestAnalysis([], true)}
                        >
                          <MessageCircle size={17} />
                        </IconButton>
                      )}
                    {hasRecords && (
                      <IconButton
                        label="分析记录与用量"
                        onClick={() => {
                          setRecordTab("usage");
                          setRecordVersion(undefined);
                          setUsageOpen(true);
                        }}
                      >
                        <BarChart3 size={17} />
                      </IconButton>
                    )}
                  </div>
                </div>
              ) : (
                <div className="composer">
                  <div className="import-toolbar">
                    <IconButton
                      label="导入文本文件"
                      disabled={!ready || busy}
                      onClick={() => fileInput.current?.click()}
                    >
                      <Upload size={18} />
                    </IconButton>
                    <IconButton
                      label="识别聊天截图"
                      disabled={!ready || busy || switching || !!storageError}
                      onClick={() => setScreenshotFiles([])}
                    >
                      <ScanText size={18} />
                    </IconButton>
                    <IconButton label="查看支持格式" onClick={() => openSettings("about")}>
                      <FileText size={18} />
                    </IconButton>
                    {messages.length > 0 && !input.trim() && (
                      <button
                        type="button"
                        className="text-button composer-collapse-btn"
                        onClick={() => setComposerExpanded(false)}
                      >
                        <ChevronDown size={15} /> 收起输入栏
                      </button>
                    )}
                  </div>
                  <textarea
                    ref={composerTextareaRef}
                    aria-label="粘贴聊天记录"
                    disabled={!ready || switching || !!storageError}
                    placeholder={
                      messages.length
                        ? "粘贴新的聊天记录（Ctrl+Enter 预览校对，自动识别重合消息）…"
                        : "粘贴两人的对话，例如：我：内容 / 对方：内容…"
                    }
                    value={input}
                    onPaste={(e) => {
                      const files = [...e.clipboardData.files].filter((file) =>
                        file.type.startsWith("image/"),
                      );
                      if (files.length && !busy && !storageError && ready) {
                        e.preventDefault();
                        setScreenshotFiles(files);
                      }
                    }}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void prepare(input);
                      if (e.key === "Escape" && messages.length > 0 && !input.trim()) {
                        setComposerExpanded(false);
                      }
                    }}
                  />
                  {importParsing && (
                    <div className="composer-feedback">
                      <p role="status">
                        正在独立识别聊天…
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => parsingController.current?.abort()}
                        >
                          取消识别
                        </button>
                      </p>
                    </div>
                  )}
                  <div className="composer-bottom">
                    <div className="composer-actions">
                      {busy ? (
                        <IconButton label="停止分析" onClick={a.cancel}>
                          <Square size={17} />
                        </IconButton>
                      ) : !storageError && a.status !== "complete" && messages.length ? (
                        <IconButton label="继续分析" onClick={() => requestAnalysis()}>
                          <Sparkles size={18} />
                        </IconButton>
                      ) : null}
                      {hasRecords && (
                        <IconButton
                          label="分析记录与用量"
                          onClick={() => {
                            setRecordTab("usage");
                            setRecordVersion(undefined);
                            setUsageOpen(true);
                          }}
                        >
                          <BarChart3 size={18} />
                        </IconButton>
                      )}
                      {!!input.trim() && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setInput("")}
                        >
                          清空输入
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      className="send"
                      disabled={!input.trim() || busy || !!storageError || !ready}
                      onClick={() => void prepare(input)}
                    >
                      <Sparkles size={18} />
                      <span>预览导入</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile (<= 800px) Thumb-Zone Bar: constant height, never jumps virtual list on soft keyboard */}
            <div className="mobile-thumb-bar" role="toolbar" aria-label="手机底部快捷操作">
              {busy ? (
                <>
                  <div className="mobile-progress-pill" aria-live="polite">
                    <span className="working" />
                    <span>
                      分析中 {a.progress.done}/{a.progress.total}
                    </span>
                  </div>
                  <button type="button" className="secondary" onClick={a.cancel}>
                    <Square size={15} />
                    <span>停止</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="thumb-btn thumb-primary"
                    disabled={!ready || switching || !!storageError}
                    onClick={() => setMobileComposerOpen(true)}
                  >
                    <ClipboardPaste size={17} />
                    <span>{input.trim() ? "继续编辑草稿" : "粘贴 / 追加"}</span>
                  </button>
                  <button
                    type="button"
                    className="thumb-btn"
                    disabled={!ready || busy || switching || !!storageError}
                    onClick={() => setScreenshotFiles([])}
                  >
                    <ScanText size={17} />
                    <span>识图</span>
                  </button>
                  {!storageError && a.status !== "complete" && messages.length > 0 && (
                    <button
                      type="button"
                      className="thumb-btn thumb-accent"
                      onClick={() => requestAnalysis()}
                    >
                      <Sparkles size={17} />
                      <span>分析</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`thumb-btn${inspectorOpen && inspectorTab === "notes" ? " is-active" : ""}`}
                    disabled={manageDisabled && !notebooks.active}
                    onClick={() => openInspector("notes", undefined, "peek")}
                  >
                    <NotebookPen size={17} />
                    <span>手记{openFollowupCount > 0 ? `(${openFollowupCount})` : ""}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* RIGHT CONTEXT INSPECTOR (Desktop Docked Column / Mobile Two-Detent Bottom Sheet) */}
          <ContextInspector
            open={inspectorOpen}
            tab={inspectorTab}
            detent={inspectorDetent}
            onTabChange={setInspectorTab}
            onDetentChange={setInspectorDetent}
            onClose={() => setInspectorOpen(false)}
            relation={relation}
            onRelationChange={(next) => {
              setNotice("");
              void changeRelation(next);
            }}
            relationDisabled={!ready || busy || !!storageError}
            modeControl={fieldModeControl}
            metric={metric}
            value={value}
            delta={delta}
            romantic={romantic}
            quality={quality}
            overview={ov}
            overviewSource={a.overviewSource}
            overviewFresh={a.overviewFresh}
            messages={messages}
            lines={a.lines}
            self={self}
            other={other}
            selectedMessage={selectedMessage}
            selectedIndex={selectedIndex}
            onSelectMessage={(id) => setSelectedMessageId(id)}
            semanticEnabled={a.semanticEnabled}
            favorites={notebooks.active?.favorites ?? []}
            openFollowupCount={openFollowupCount}
            manageDisabled={manageDisabled}
            onToggleFavorite={(id) => void notebooks.toggleFavorite(id)}
            onEditMessage={openMessageEdit}
            onReanalyzeMessage={(id) => requestAnalysis([id])}
            onDeleteMessage={(m) => setMessageDelete(m)}
            onLocateMessage={locateCurrentMessage}
            onOpenRecords={() => {
              setRecordTab("usage");
              setRecordVersion(undefined);
              setUsageOpen(true);
            }}
            activeNotebook={activeNotebookSnapshot}
            onSavePersonal={notebooks.savePersonal}
          />
        </section>
      </div>

      <TooltipLayer />

      {/* MOBILE LEFT DRAWER: 1-tap notebook switching + unified search + single settings entry */}
      <MobileDrawer
        ref={drawer}
        background={workspace}
        trigger={menuButton}
        onOpenChange={setMenuOpen}
      >
        <div className="mobile-drawer-folders">
          <ConversationFolders
            items={notebooks.items}
            activeId={notebooks.active?.id}
            disabled={libraryDisabled}
            {...folderActions}
            select={(id) => void selectNotebook(id)}
            create={() => void createNotebook()}
          />
        </div>
        <div className="mobile-drawer-bottom-actions">
          <button
            type="button"
            disabled={!ready || busy}
            onClick={() => {
              closeMenu();
              fileInput.current?.click();
            }}
          >
            <Upload size={18} /> 导入文本文件
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              closeMenu();
              void prepare(exampleForRelation(relation));
            }}
          >
            <BookOpen size={18} /> 试试示例对话
          </button>
          <button
            type="button"
            onClick={() => {
              closeMenu();
              openSettings(apiInfo && !apiInfo.configured ? "api" : "appearance");
            }}
          >
            <Settings2 size={18} /> 设置与数据备份
            {hasSettingsAttention && (
              <small className="menu-api-status">
                {updates.hasUpdate ? "有新版本" : "待配置 API"}
              </small>
            )}
          </button>
        </div>
      </MobileDrawer>

      {/* MOBILE DEDICATED COMPOSER SHEET: isolates Android soft keyboard from virtual list */}
      {mobileComposerOpen && (
        <Modal
          title={messages.length ? "粘贴或追加新对话" : "粘贴对话记录"}
          close={() => setMobileComposerOpen(false)}
        >
          <div className="mobile-composer-sheet">
            <div className="mobile-composer-tools">
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  try {
                    const clip = await navigator.clipboard.readText();
                    if (clip.trim()) {
                      setInput((prev) => (prev ? `${prev}\n${clip}` : clip));
                    } else {
                      setNotice("剪贴板暂无文字，请在下方输入框长按粘贴。");
                    }
                  } catch {
                    /* WebView clipboard permission may require long-press paste */
                  }
                }}
              >
                <ClipboardPaste size={16} />
                <span>读取剪贴板</span>
              </button>
              <button
                type="button"
                className="secondary"
                disabled={!ready || busy}
                onClick={() => {
                  setMobileComposerOpen(false);
                  fileInput.current?.click();
                }}
              >
                <Upload size={16} />
                <span>选择文本文件</span>
              </button>
            </div>
            <label className="field">
              <span>对话内容</span>
              <textarea
                autoFocus
                aria-label="手机粘贴聊天记录"
                placeholder={
                  messages.length
                    ? "长按粘贴微信/QQ复制的新聊天，下一步可校对并自动去重…"
                    : "长按粘贴两人的对话，例如：我：内容 / 对方：内容…"
                }
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
            </label>
            <div className="mobile-composer-footer">
              {!!input.trim() && (
                <button type="button" className="secondary" onClick={() => setInput("")}>
                  清空
                </button>
              )}
              <button
                type="button"
                className="primary"
                disabled={!input.trim() || busy || !!storageError || !ready}
                onClick={() => void prepare(input)}
              >
                <Sparkles size={17} />
                <span>预览并校对</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* MOBILE MESSAGE LONG-PRESS ACTION MENU */}
      {mobileMessageAction && (
        <Modal title="消息操作" close={() => setMobileMessageAction(null)}>
          <blockquote className="action-sheet-quote">{mobileMessageAction.text}</blockquote>
          <div className="mobile-action-list">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                const target = mobileMessageAction;
                setMobileMessageAction(null);
                openInspector("message", target.id, "peek");
              }}
            >
              <Sparkles size={16} />
              <span>查看本句详细剖析</span>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={manageDisabled}
              onClick={() => {
                const id = mobileMessageAction.id;
                setMobileMessageAction(null);
                void notebooks.toggleFavorite(id);
              }}
            >
              <Bookmark size={16} />
              <span>
                {notebooks.active?.favorites?.includes(mobileMessageAction.id)
                  ? "取消收藏这条原话"
                  : "收藏这条原话"}
              </span>
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(mobileMessageAction.text);
                setMobileMessageAction(null);
                setNotice("已复制消息原文。");
              }}
            >
              <Copy size={16} />
              <span>复制原文</span>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={manageDisabled}
              onClick={() => openMessageEdit(mobileMessageAction)}
            >
              <Pencil size={16} />
              <span>编辑文字或发送人</span>
            </button>
            <button
              type="button"
              className="secondary"
              disabled={manageDisabled}
              onClick={() => {
                const id = mobileMessageAction.id;
                setMobileMessageAction(null);
                requestAnalysis([id]);
              }}
            >
              <RotateCcw size={16} />
              <span>重新分析这条消息</span>
            </button>
            <button
              type="button"
              className="secondary danger"
              disabled={manageDisabled}
              onClick={() => {
                const target = mobileMessageAction;
                setMobileMessageAction(null);
                setMessageDelete(target);
              }}
            >
              <Trash2 size={16} />
              <span>删除这条消息</span>
            </button>
          </div>
        </Modal>
      )}

      {/* UNIFIED COMMAND & FULL-TEXT SEARCH */}
      {searchOpen && (
        <Modal title="搜索与快捷跳转" close={() => setSearchOpen(null)} wide>
          <CommandSearch
            initialQuery={searchOpen.query}
            initialScope={searchOpen.scope}
            activeNotebookId={notebooks.active?.id}
            notebooks={notebooks.items}
            onSelectNotebook={(id) => {
              setSearchOpen(null);
              void selectNotebook(id);
            }}
            onOpenMessageHit={(hit, hits, query) => {
              setSearchSession({ hits, query, index: hits.indexOf(hit) });
              setSearchOpen(null);
              void navigateMessage(hit);
            }}
            onQuickAction={(action) => {
              setSearchOpen(null);
              if (action === "new") void createNotebook();
              else if (action === "ocr") setScreenshotFiles([]);
              else if (action === "backup") {
                setBackupScope("all");
                openSettings("backup");
              } else if (action === "settings") openSettings("api");
              else if (action === "example") void prepare(exampleForRelation(relation));
            }}
          />
        </Modal>
      )}

      {/* UNIFIED SETTINGS & DATA HUB */}
      {settingsTab && (
        <Modal
          title="设置与数据"
          wide
          close={() => {
            if (settingsTab === "backup" && backupBusy) return;
            setSettingsTab(null);
          }}
        >
          <SettingsHub
            tab={settingsTab}
            onTabChange={setSettingsTab}
            isNative={isNative}
            isMobile={isMobile}
            isDesktop={isDesktop}
            busy={busy}
            ready={ready}
            switching={switching}
            storageError={storageError}
            manageDisabled={manageDisabled}
            apiInfo={apiInfo}
            onApiChanged={setApiInfo}
            settingsSelection={settingsSelection}
            semanticEnabled={a.semanticEnabled}
            onSemanticEnabledChange={a.changeSemanticEnabled}
            selectedMode={selectedMode}
            modeSelector={
              <AnalysisModeSelector
                mode={selectedMode}
                change={(mode) => void changeWorkflow(mode)}
                disabled={busy || !apiInfo}
                field
              />
            }
            analysisSelectionError={analysisSelection?.error}
            appearance={appearance}
            density={density}
            onDensityChange={setDensity}
            relation={relation}
            onRelationChange={(v) => {
              setNotice("");
              void changeRelation(v);
            }}
            messageCount={messages.length}
            onSwapSenders={() => {
              const ms = messages.map((m) => ({
                ...m,
                sender: m.sender === "self" ? ("other" as const) : ("self" as const),
              }));
              setSelf(other);
              setOther(self === "__self_absent__" ? "我" : self);
              setMessages(ms);
              a.reset();
              setNotice("双方身份已交换。旧结果已清除，需要时点击继续分析。");
              setSettingsTab(null);
            }}
            onOpenResultsHistory={() => {
              setSettingsTab(null);
              setRecordTab("results");
              setRecordVersion(undefined);
              setUsageOpen(true);
            }}
            onDeleteCurrentNotebook={() => {
              const note = notebooks.items.find((n) => n.id === notebooks.active?.id);
              if (note) requestNotebookDelete(note);
            }}
            activeNotebookId={notebooks.active?.id}
            existingIds={[...notebooks.items, ...notebooks.trashItems].map((n) => n.id)}
            backupScope={backupScope}
            onBackupBusyChange={setBackupBusy}
            exportData={notebooks.exportData}
            restoreBackup={notebooks.restoreBackup}
            updates={updates}
            onReopenGuide={() => {
              setSettingsTab(null);
              setOnboarding(true);
            }}
          />
        </Modal>
      )}

      {/* TRANSACTIONAL / WORKFLOW MODALS (Import Review, OCR, Share, Confirmations) */}
      {importing && (
        <Modal
          title="确认聊天里的你"
          close={() => {
            parsingController.current?.abort();
            setImporting(false);
          }}
          suspended={!!settingsTab}
        >
          <label className="field">
            本次分析场景
            <ToggleSelect
              aria-label="本次分析场景"
              value={importScene}
              onChange={(value) => setImportScene(value as Relation)}
            >
              {Object.entries(RELATIONS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </ToggleSelect>
          </label>
          {a.semanticEnabled ? (
            <AnalysisModeSelector
              field
              label="本次分析组合"
              mode={selectedMode}
              change={(mode) => void changeWorkflow(mode)}
              disabled={busy || !apiInfo}
            />
          ) : (
            isNative && (
              <ModelSelector
                field
                status={apiInfo}
                disabled={busy}
                changed={setApiInfo}
                pendingChanged={setImportModelSaving}
                notice={setNotice}
                configure={(selection) => openSettings("api", selection)}
              />
            )
          )}
          <div className="role-options">
            {names
              .filter((n) => n !== "未分配")
              .map((n) => (
                <button
                  type="button"
                  className={role === n ? "selected" : ""}
                  aria-pressed={role === n}
                  key={n}
                  onClick={() => setRole(n)}
                >
                  {n}
                </button>
              ))}
            {names.length === 1 && (
              <button
                type="button"
                className={role === "__self_absent__" ? "selected" : ""}
                aria-pressed={role === "__self_absent__"}
                onClick={() => setRole("__self_absent__")}
              >
                这些都是对方的话
              </button>
            )}
          </div>
          <label className="field">
            保存到
            <ToggleSelect
              aria-label="导入保存方式"
              value={effectiveImportTarget}
              onChange={(value) => setImportTarget(value as "current" | "new" | "append")}
            >
              {canFillCurrent && <option value="current">填入当前空手记</option>}
              <option value="new">新建手记</option>
              {canAppend && <option value="append">追加到当前手记</option>}
            </ToggleSelect>
          </label>
          {effectiveImportTarget !== "append" && (
            <label className="field">
              手记名称
              <input
                aria-label="导入手记名称"
                maxLength={100}
                value={importTitle}
                placeholder="留空则按聊天对象命名"
                onChange={(e) => setImportTitle(e.target.value)}
              />
            </label>
          )}
          <label className="field">
            识别到 {parsed.length} 条聊天
            <textarea
              value={raw}
              onChange={(e) => {
                setRaw(e.target.value);
                setImportDirty(true);
              }}
            />
          </label>
          {importDirty && (
            <button
              type="button"
              className="secondary"
              disabled={importParsing}
              onClick={async () => {
                const controller = new AbortController();
                parsingController.current = controller;
                setImportParsing(true);
                try {
                  const result = await parseChatAsync(raw, controller.signal);
                  setParsed(result.messages);
                  setImportDirty(false);
                  setImportSelection({
                    start: 1,
                    end: result.messages.length,
                    from: "",
                    to: "",
                  });
                } catch (e) {
                  setNotice(
                    controller.signal.aborted ? "已取消识别。" : (e as Error).message,
                  );
                } finally {
                  setImportParsing(false);
                  parsingController.current = null;
                }
              }}
            >
              重新识别编辑后的文字
            </button>
          )}
          {!importDirty && (
            <ImportReview
              rows={parsed}
              selection={importSelection}
              select={setImportSelection}
              change={(rows) => {
                setParsed(rows);
                if (role !== "__self_absent__" && !rows.some((r) => r.speaker === role))
                  setRole(rows.some((r) => r.speaker === "我") ? "我" : "");
              }}
            />
          )}
          {(names.length > 2 || names.includes("未分配")) && (
            <p className="error">请保留两个人的聊天，可改成「我：内容」「对方：内容」。</p>
          )}
          {importTooMany && (
            <p className="error">单份手记最多 10 万条消息，请缩小导入范围或另建手记。</p>
          )}
          {!importInvalid && (
            <AnalysisPlan
              messages={
                effectiveImportTarget === "append"
                  ? mergeMessages(messages, importMessages).messages
                  : importMessages
              }
              relation={importScene}
              saved={effectiveImportTarget === "append" ? notebooks.snapshot() : undefined}
              config={apiInfo}
              semanticEnabled={a.semanticEnabled}
              semanticMode={a.semanticMode}
            />
          )}
          <button
            type="button"
            className="primary"
            disabled={importInvalid}
            onClick={() => void confirmImport()}
          >
            开始分析
          </button>
          <button
            type="button"
            className="secondary"
            disabled={importInvalid}
            onClick={() => void confirmImport(false)}
          >
            只保存
          </button>
          <p className="folder-help">只保存不消耗额度。已有手记保留。</p>
        </Modal>
      )}

      {ready && onboarding && (
        <Modal title="初次使用引导" close={finishGuide}>
          <FirstRunGuide
            finish={finishGuide}
            configure={() => {
              finishGuide();
              openSettings("api");
            }}
          />
        </Modal>
      )}

      {screenshotFiles && (
        <Modal title="识别聊天截图" close={() => setScreenshotFiles(null)} suspended={!!settingsTab}>
          <ScreenshotImport
            initialFiles={screenshotFiles}
            status={apiInfo}
            configure={(provider) => {
              setScreenshotFiles(null);
              openSettings("api", {
                provider,
                model:
                  provider === "deepseek" ? "deepseek-flash" : "openai/gpt-6-luna-decisions",
                purpose: "screenshot",
              });
            }}
            recordUsage={(usage) => notebooks.recordUsage(usage, notebooks.active!.id)}
            imported={(text) => {
              setScreenshotFiles(null);
              void prepare(text, true, "截图聊天");
            }}
          />
        </Modal>
      )}

      {usageOpen && (
        <Modal title="分析记录" close={() => setUsageOpen(false)} wide>
          <div className="records-tabs" role="tablist" aria-label="分析记录分类">
            <button
              type="button"
              role="tab"
              aria-selected={recordTab === "usage"}
              onClick={() => setRecordTab("usage")}
            >
              每次用量
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={recordTab === "results"}
              onClick={() => {
                setRecordVersion(undefined);
                setRecordTab("results");
              }}
            >
              结果历史与恢复
            </button>
          </div>
          {recordTab === "usage" ? (
            <UsageHistory
              runs={notebooks.runHistory}
              versions={notebooks.versions}
              deletedIds={notebooks.active?.deletedAnalysisVersions}
              viewResult={(id, notebookId) => {
                void (async () => {
                  if (notebookId && notebookId !== notebooks.active?.id) {
                    if (busy || !(await notebooks.select(notebookId))) return;
                  }
                  setRecordVersion(id);
                  setRecordTab("results");
                })();
              }}
            />
          ) : (
            <>
              <AnalysisHistory
                key={recordVersion || "latest"}
                versions={notebooks.versions}
                current={notebooks.snapshot()}
                initialId={recordVersion}
                locked={busy}
                restore={async (id) => {
                  if (await notebooks.restoreVersion(id)) {
                    setUsageOpen(false);
                    setNotice("历史分析已恢复，历史用量保留，没有调用模型。");
                  }
                }}
                openCopy={async (id) => {
                  if (await notebooks.openVersionCopy(id)) {
                    setUsageOpen(false);
                    setNotice("已打开历史结果副本，没有调用模型。");
                  }
                }}
                remove={async (id) => {
                  if (!(await notebooks.deleteVersion(id)))
                    throw new Error("删除未能保存，原历史结果已保留。请重试保存后再操作。");
                }}
              />
              <details className="usage-technical">
                <summary>
                  <ChevronRight size={16} />
                  评分变化
                </summary>
                <AnalysisTimeline
                  points={[
                    ...notebooks.versions.flatMap((v) => v.conversation.trend),
                    ...a.trend,
                  ]}
                />
              </details>
            </>
          )}
        </Modal>
      )}

      {reanalyzeOpen && (
        <Modal title="重新分析当前对话" close={() => setReanalyzeOpen(false)}>
          <p>将使用 {primaryAnalysis?.model || "当前模型"} 重新分析当前场景，聊天原文保留。</p>
          <p>当前结果将保存为历史版本。重新分析会产生新的模型用量，已发生的用量继续保留。</p>
          <AnalysisPlan
            messages={messages}
            relation={relation}
            config={apiInfo}
            semanticEnabled={a.semanticEnabled}
            semanticMode={a.semanticMode}
            fresh
          />
          <button
            type="button"
            className="primary danger"
            disabled={busy || !!storageError || !primaryAnalysis?.configured}
            onClick={() => {
              setReanalyzeOpen(false);
              setNotice("");
              void beginCurrentAnalysis(true);
            }}
          >
            保留版本并重新分析
          </button>
          <button type="button" className="secondary" onClick={() => setReanalyzeOpen(false)}>
            取消
          </button>
        </Modal>
      )}

      {analysisConfirm && (
        <Modal title="确认分析当前手记" close={() => setAnalysisConfirm(false)}>
          {!!analysisTargets.length && (
            <p>已选择 {analysisTargets.length} 条消息重算；依赖这些消息的上下文和总览也可能需要更新。</p>
          )}
          {analysisSupplement && <p>只补充表达方式与潜台词，保留基础分析。</p>}
          <AnalysisPlan
            messages={messages}
            relation={relation}
            saved={
              analysisTargets.length
                ? {
                    ...notebooks.snapshot(),
                    completed: false,
                    analyzedCount: 0,
                    lines: Object.fromEntries(
                      Object.entries(a.lines).filter(([id]) => !analysisTargets.includes(id)),
                    ),
                  }
                : notebooks.snapshot()
            }
            config={apiInfo}
            semanticEnabled={a.semanticEnabled}
            semanticMode={a.semanticMode}
          />
          <p>本次会处理当前手记尚未完成或上下文变化的部分。已保存结果可按有效上下文复用。</p>
          <button
            type="button"
            className="primary"
            disabled={busy || !!storageError || !primaryAnalysis?.configured}
            onClick={async () => {
              setAnalysisConfirm(false);
              if (analysisSupplement) {
                void beginCurrentAnalysis(false, true);
                return;
              }
              if (analysisTargets.length) {
                const note = await notebooks.invalidateTargets(analysisTargets);
                if (note)
                  setPendingImportAnalysis({
                    notebookId: note.id,
                    messages: note.conversation.messages,
                    relation: note.conversation.relation,
                  });
              } else void beginCurrentAnalysis();
            }}
          >
            确认并开始分析
          </button>
          <button type="button" className="secondary" onClick={() => setAnalysisConfirm(false)}>
            取消
          </button>
        </Modal>
      )}

      {pendingNavigation && (
        <Modal title="暂停分析并切换手记？" close={() => setPendingNavigation(null)}>
          <p>
            当前分析尚未结束。切换会暂停新请求，已保存的结果和用量会保留，回来后可继续分析。正在发送的请求可能已经产生用量。
          </p>
          <button
            type="button"
            className="primary"
            disabled={switching}
            onClick={async () => {
              const destination = pendingNavigation;
              if (
                await (destination.notebookId === "__new__"
                  ? notebooks.create()
                  : notebooks.select(destination.notebookId))
              ) {
                setPendingNavigation(null);
                resetViews();
                if (destination.messageId)
                  setPendingJump({
                    notebookId: destination.notebookId,
                    messageId: destination.messageId,
                    highlight: true,
                  });
              }
            }}
          >
            保留进度并切换
          </button>
          <button type="button" className="secondary" onClick={() => setPendingNavigation(null)}>
            继续当前分析
          </button>
        </Modal>
      )}

      {installedUpdatePrompt && (
        <Modal title="本次更新内容" close={updates.acknowledgeInstalledChanges}>
          <p>对话手记 v{APP_BUILD.version} 已更新。</p>
          <UpdateChanges changes={APP_BUILD.changes} />
          <button type="button" className="primary" onClick={updates.acknowledgeInstalledChanges}>
            知道了
          </button>
        </Modal>
      )}

      {updatePrompt && (
        <Modal title="发现新版本" close={updates.snooze}>
          <p>对话手记 v{updates.result?.version} 已发布。</p>
          <p>
            当前版本 v{APP_BUILD.version}。{updates.result?.message}
          </p>
          <UpdateChanges changes={updates.result?.changes} />
          <p>下载对应系统的安装包覆盖更新，现有记录保留。</p>
          <div className="update-actions">
            <button type="button" className="secondary" onClick={updates.snooze}>
              稍后再说
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                updates.snooze();
                openSettings("about");
              }}
            >
              查看更新说明
            </button>
          </div>
          <UpdateDownloads result={updates.result} />
          <button type="button" className="text-button" onClick={updates.dismiss}>
            此版本不再提醒
          </button>
        </Modal>
      )}

      {messageDelete && (
        <Modal title="删除这条聊天消息？" close={() => setMessageDelete(null)}>
          <blockquote>{messageDelete.text}</blockquote>
          <p>会清除上下文发生变化的分析，可撤销最近一次消息修改。其他消息和草稿保留，不自动重算。</p>
          <button
            type="button"
            className="primary danger"
            disabled={manageDisabled}
            onClick={() => void confirmMessageDelete()}
          >
            删除消息
          </button>
          <button type="button" className="secondary" onClick={() => setMessageDelete(null)}>
            取消
          </button>
        </Modal>
      )}

      {editingMessage && (
        <Modal title="编辑聊天消息" close={() => setEditingMessage(null)}>
          <label className="field">
            发送人
            <ToggleSelect
              aria-label="编辑消息发送人"
              value={messageSender}
              onChange={(v) => setMessageSender(v as Message["sender"])}
            >
              <option value="self">我</option>
              <option value="other">对方</option>
            </ToggleSelect>
          </label>
          <label className="field">
            原文
            <textarea
              aria-label="编辑消息原文"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
            />
          </label>
          <p>保存后清除依赖变化的结果，不自动调用模型；可撤销最近一次修改。</p>
          <button
            type="button"
            className="primary"
            disabled={manageDisabled || !messageText.trim()}
            onClick={async () => {
              if (await notebooks.editMessage(editingMessage.id, messageText, messageSender)) {
                setEditingMessage(null);
                setNotice("消息已修改，可撤销；需要时继续分析。");
              }
            }}
          >
            保存消息修改
          </button>
        </Modal>
      )}

      {rangeOpen && (
        <Modal title="管理聊天消息" close={() => setRangeOpen(false)}>
          <p>按原对话顺序选择连续范围，共 {messages.length} 条。</p>
          <div className="search-filters">
            <label className="field">
              从第几条
              <input
                type="number"
                min={1}
                max={messages.length}
                value={rangeStart}
                onChange={(e) => {
                  setRangeStart(Number(e.target.value));
                  setRangeDeleting(false);
                }}
              />
            </label>
            <label className="field">
              到第几条
              <input
                type="number"
                min={rangeStart}
                max={messages.length}
                value={rangeEnd}
                onChange={(e) => {
                  setRangeEnd(Number(e.target.value));
                  setRangeDeleting(false);
                }}
              />
            </label>
          </div>
          <p>{validRange ? `已选 ${rangeIds.length} 条。` : "请输入有效的整数范围，起始序号不能大于结束序号。"}</p>
          <button
            type="button"
            className="secondary"
            disabled={manageDisabled || !rangeIds.length}
            onClick={() => {
              setRangeOpen(false);
              requestAnalysis(rangeIds);
            }}
          >
            重新分析所选范围
          </button>
          {rangeDeleting ? (
            <>
              <p>确认删除这 {rangeIds.length} 条消息？会清除依赖变化的结果，可撤销最近一次修改。</p>
              <button
                type="button"
                className="primary danger"
                disabled={manageDisabled || !rangeIds.length}
                onClick={async () => {
                  if (await notebooks.deleteMessages(rangeIds)) {
                    setRangeOpen(false);
                    setNotice("所选消息已删除，可撤销最近一次修改。");
                  }
                }}
              >
                确认删除所选消息
              </button>
            </>
          ) : (
            <button
              type="button"
              className="secondary danger"
              disabled={manageDisabled || !rangeIds.length}
              onClick={() => setRangeDeleting(true)}
            >
              删除所选消息
            </button>
          )}
        </Modal>
      )}

      {movingNotes && (
        <Modal title="移动手记" close={() => setMovingNotes(null)}>
          <MoveNotebook
            notes={movingNotes}
            items={notebooks.items}
            disabled={manageDisabled}
            move={(scene, contact) => void moveNotebooks(scene, contact)}
          />
        </Modal>
      )}

      {shareSource && (
        <ShareDialog ref={sharePreview} source={shareSource} close={() => setShareSource(null)} />
      )}

      {trashOpen && (
        <Modal title="手记回收站" close={() => setTrashOpen(false)} suspended={!!notebookDelete}>
          <NotebookTrash
            items={notebooks.trashItems}
            disabled={manageDisabled}
            recover={(notes) => void recoverNotebooks(notes)}
            purge={(notes) => requestNotebookDelete(notes, true)}
            empty={() => requestNotebookDelete(notebooks.trashItems, true, true)}
          />
        </Modal>
      )}

      {notebookDelete && (
        <Modal
          title={
            notebookDelete.empty
              ? "清空回收站？"
              : notebookDelete.permanent
                ? "彻底删除手记？"
                : "删除手记？"
          }
          close={() => setNotebookDelete(null)}
        >
          <p>
            已选择 {notebookDelete.notes.length} 份手记，共{" "}
            {notebookDelete.notes.reduce((count, note) => count + note.count, 0)} 条聊天。
            {notebookDelete.permanent
              ? "将永久删除原文、分析和草稿，无法恢复。"
              : "将移入回收站，原文、分析和草稿仍可恢复。"}
            其他手记不会受影响。
          </p>
          <ul className="batch-confirm-list">
            {notebookDelete.notes.slice(0, 8).map((note) => (
              <li key={note.id}>{note.title}</li>
            ))}
          </ul>
          {notebookDelete.notes.length > 8 && <p>另有 {notebookDelete.notes.length - 8} 份已选手记。</p>}
          <button
            type="button"
            className="primary danger"
            disabled={manageDisabled}
            onClick={() => void confirmNotebookDelete()}
          >
            {notebookDelete.empty
              ? "确认清空"
              : notebookDelete.permanent
                ? "确认彻底删除"
                : "移入回收站"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={switching}
            onClick={() => setNotebookDelete(null)}
          >
            取消
          </button>
        </Modal>
      )}

      {editingNotebook && (
        <Modal title="整理当前手记" close={() => setEditingNotebook(false)}>
          <label className="field">
            手记名称
            <input
              aria-label="手记名称"
              maxLength={100}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </label>
          <label className="field">
            聊天对象分类
            <input
              aria-label="聊天对象分类"
              maxLength={80}
              value={editContact}
              onChange={(e) => setEditContact(e.target.value)}
            />
          </label>
          <label className="field">
            分析场景
            <ToggleSelect
              aria-label="手记场景分类"
              value={editScene}
              onChange={(value) => setEditScene(value as Relation)}
            >
              {Object.entries(RELATIONS).map(([key, val]) => (
                <option key={key} value={key}>
                  {val}
                </option>
              ))}
            </ToggleSelect>
          </label>
          <p>分析场景：{RELATIONS[editScene]}。换场景会保留旧结果；调整文件夹请使用“移动”。</p>
          <button
            type="button"
            className="primary"
            disabled={manageDisabled || !editTitle.trim() || !editContact.trim()}
            onClick={() => void saveNotebookEdit()}
          >
            保存
          </button>
          <button
            type="button"
            className="secondary"
            disabled={manageDisabled}
            onClick={() => {
              setEditingNotebook(false);
              setBackupScope("current");
              openSettings("backup");
            }}
          >
            备份当前手记
          </button>
        </Modal>
      )}

      {overlap && (
        <Modal title="这段可能重复了" close={() => setOverlap(null)}>
          <p>相同内容也可能是新消息，请选择如何合并。</p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              add(overlap, "skip");
              setOverlap(null);
            }}
          >
            跳过重合部分
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              add(overlap, "append");
              setOverlap(null);
            }}
          >
            作为新消息追加
          </button>
        </Modal>
      )}
    </main>
  );
}
