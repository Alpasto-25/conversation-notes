import type { ReactNode } from "react";
import {
  BookOpen,
  DatabaseBackup,
  Info,
  KeyRound,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { RELATIONS, type Relation } from "../shared/types";
import type { useAppearance } from "./useAppearance";
import type { useUpdates } from "./useUpdates";
import { AppearanceSettings } from "./AppearanceSettings";
import { BackupPanel } from "./BackupPanel";
import { MobileSettings } from "./MobileSettings";
import { BillingNotice, ProviderHelp } from "./ProviderHelp";
import { SemanticSwitch } from "./SemanticSwitch";
import { ToggleSelect } from "./ToggleSelect";
import { UpdatesPage } from "./UpdatesPage";
import type { ApiStatus } from "./platform";
import type { ModelSelection } from "./ModelSelector";
import type { SemanticMode } from "../shared/analysis-mode";
import type { ReadingDensity } from "./reading-density";
import type { NotebookBackup, RestoreMode } from "./backup";
import type { Notebook } from "./notebooks";

export type SettingsTab = "api" | "appearance" | "notebook" | "backup" | "about";

export function SettingsHub({
  tab,
  onTabChange,
  isNative,
  isMobile,
  isDesktop,
  busy,
  ready,
  switching,
  storageError,
  manageDisabled,
  apiInfo,
  onApiChanged,
  settingsSelection,
  semanticEnabled,
  onSemanticEnabledChange,
  selectedMode,
  modeSelector,
  analysisSelectionError,
  appearance,
  density,
  onDensityChange,
  relation,
  onRelationChange,
  messageCount,
  onSwapSenders,
  onOpenResultsHistory,
  onDeleteCurrentNotebook,
  activeNotebookId,
  existingIds,
  backupScope,
  onBackupBusyChange,
  exportData,
  restoreBackup,
  updates,
  onReopenGuide,
}: {
  tab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  isNative: boolean;
  isMobile: boolean;
  isDesktop: boolean;
  busy: boolean;
  ready: boolean;
  switching: boolean;
  storageError: string;
  manageDisabled: boolean;
  apiInfo: ApiStatus | null;
  onApiChanged: (status: ApiStatus) => void;
  settingsSelection?: ModelSelection;
  semanticEnabled: boolean;
  onSemanticEnabledChange: (enabled: boolean) => void;
  selectedMode: SemanticMode;
  modeSelector: ReactNode;
  analysisSelectionError?: string;
  appearance: ReturnType<typeof useAppearance>;
  density: ReadingDensity;
  onDensityChange: (density: ReadingDensity) => void;
  relation: Relation;
  onRelationChange: (relation: Relation) => void;
  messageCount: number;
  onSwapSenders: () => void;
  onOpenResultsHistory: () => void;
  onDeleteCurrentNotebook: () => void;
  activeNotebookId?: string;
  existingIds: string[];
  backupScope: string;
  onBackupBusyChange: (busy: boolean) => void;
  exportData: (onlyCurrent: boolean) => Promise<Notebook[]>;
  restoreBackup: (bundle: NotebookBackup, mode: RestoreMode) => Promise<{ imported: number; skipped: number }>;
  updates: ReturnType<typeof useUpdates>;
  onReopenGuide: () => void;
}) {
  const navItems: { id: SettingsTab; label: string; icon: ReactNode; badge?: string }[] = [
    {
      id: "api",
      label: "模型与 API",
      icon: <KeyRound size={16} />,
      badge: apiInfo && !apiInfo.configured ? "待配置" : undefined,
    },
    { id: "appearance", label: "外观与阅读", icon: <Palette size={16} /> },
    { id: "notebook", label: "当前对话设置", icon: <SlidersHorizontal size={16} /> },
    { id: "backup", label: "备份与迁移", icon: <DatabaseBackup size={16} /> },
    {
      id: "about",
      label: "更新与格式帮助",
      icon: <Info size={16} />,
      badge: updates.hasUpdate ? "新版本" : undefined,
    },
  ];

  return (
    <div className="settings-hub">
      <nav className="settings-hub-nav" role="tablist" aria-label="设置与数据分区">
        {navItems.map((item) => (
          <button
            type="button"
            key={item.id}
            role="tab"
            aria-selected={tab === item.id}
            className={`settings-nav-btn${tab === item.id ? " is-active" : ""}`}
            onClick={() => onTabChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge && <small className="settings-nav-badge">{item.badge}</small>}
          </button>
        ))}
      </nav>

      <div className="settings-hub-content">
        {tab === "api" && (
          <section className="settings-pane" aria-label="模型与 API 配置">
            <SemanticSwitch
              enabled={semanticEnabled}
              change={onSemanticEnabledChange}
              disabled={busy}
            />
            {semanticEnabled && (
              <>
                {modeSelector}
                <p className="settings-hint">
                  {selectedMode === "deepseek"
                    ? "基础分析、表达方式判断和文字解读均由 DeepSeek 完成。"
                    : `${selectedMode === "openai-deepseek" ? "OpenAI Decisions" : "Jev"} 完成判断，DeepSeek 根据判断解释策略和潜台词。`}{" "}
                  切换只影响后续分析，已有结果保留。
                </p>
                {analysisSelectionError && <p role="status">{analysisSelectionError}</p>}
              </>
            )}
            {isNative && (
              <MobileSettings
                status={apiInfo}
                changed={onApiChanged}
                selection={settingsSelection}
                disabled={busy}
                workflow={semanticEnabled ? selectedMode : undefined}
              />
            )}
            {!isNative && (
              <>
                <p className="desktop-api-note">
                  <ShieldCheck size={16} /> 网页版 API 配置保存在本机项目的 .env 文件中，不会发送到浏览器。
                </p>
                <BillingNotice />
                <ProviderHelp provider={apiInfo?.provider} expanded={!apiInfo?.configured} />
                <p className="settings-hint">
                  开启表达方式与潜台词时，请在 .env 中填写 DEEPSEEK_API_KEY。已有记录可直接补充；片段会发送给参与分析的平台。
                </p>
              </>
            )}
          </section>
        )}

        {tab === "appearance" && (
          <section className="settings-pane" aria-label="外观与阅读偏好">
            <AppearanceSettings appearance={appearance} />
            <div className="settings-divider" />
            <label className="field">
              <span>对话阅读标注密度</span>
              <ToggleSelect
                aria-label="对话阅读标注密度"
                value={density}
                onChange={(v) => onDensityChange(v as ReadingDensity)}
              >
                <option value="clean">纯净对话（仅显示聊天气泡，点击消息看解读）</option>
                <option value="focus">重点标注（推荐：合并高置信度胶囊，隐藏噪音）</option>
                <option value="full">完整剖析（逐条展开情绪、意图、表达方式与潜台词）</option>
              </ToggleSelect>
            </label>
            <p className="settings-hint">
              切换阅读密度不会改动任何已保存的分析数据；无论处于哪种密度，点击消息均可查看完整依据。
            </p>
          </section>
        )}

        {tab === "notebook" && (
          <section className="settings-pane" aria-label="当前对话设置">
            <label className="field">
              当前手记分析场景
              <ToggleSelect
                aria-label="设置分析场景"
                value={relation}
                disabled={!ready || switching || !!storageError}
                onChange={(v) => onRelationChange(v as Relation)}
              >
                {Object.entries(RELATIONS).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v}
                  </option>
                ))}
              </ToggleSelect>
            </label>
            <p className="settings-hint">各场景分别保存分析；切回原场景可直接恢复旧结果。</p>

            <div className="settings-stack-actions">
              <button
                type="button"
                className="secondary"
                disabled={!messageCount || busy}
                onClick={onSwapSenders}
              >
                交换双方身份（我 ↔ 对方）
              </button>
              <button
                type="button"
                className="secondary"
                disabled={manageDisabled}
                onClick={onOpenResultsHistory}
              >
                查看结果历史与版本恢复
              </button>
              <button
                type="button"
                className="secondary danger"
                disabled={manageDisabled}
                onClick={onDeleteCurrentNotebook}
              >
                移入回收站：删除当前手记
              </button>
            </div>

            <p className="settings-hint">
              当前手记共 {messageCount.toLocaleString()} 条消息，保存在
              {isMobile ? "这部手机" : isDesktop ? "这台电脑的应用中" : "本机浏览器"}。
            </p>
          </section>
        )}

        {tab === "backup" && (
          <section className="settings-pane" aria-label="备份与迁移">
            <BackupPanel
              activeId={activeNotebookId}
              existingIds={existingIds}
              initialScope={backupScope}
              onBusyChange={onBackupBusyChange}
              exportData={exportData}
              restore={restoreBackup}
            />
          </section>
        )}

        {tab === "about" && (
          <section className="settings-pane" aria-label="更新与格式说明">
            <UpdatesPage updates={updates} />
            <div className="settings-divider" />
            <h3>支持的对话导入格式</h3>
            <p className="settings-hint">微信：电脑版多选复制的「昵称 → 时间 → 正文」格式，或直接识别聊天截图。</p>
            <p className="settings-hint">QQ：昵称与时间在一行、正文在下一行的复制记录。</p>
            <p className="settings-hint">WhatsApp：导出的 .txt 文本，可直接导入文件或复制粘贴。</p>
            <pre className="format-example">
              {"我：请问这份方案什么时候能确认？\n对方：明天下午，我会把修改意见发你。\n我：好的，收到后我们再核对。"}
            </pre>
            <button type="button" className="secondary" onClick={onReopenGuide}>
              <BookOpen size={16} />
              <span>重新查看初次使用引导</span>
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
