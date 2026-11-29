import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatMessage } from "../src/ChatMessage";
import { NotebookInsights } from "../src/NotebookInsights";
import { ContextInspector } from "../src/ContextInspector";
import { meaningfulSubtext, filterConfidentItems } from "../src/reading-density";
import { emptyConversation, newNotebook, summarizeNotebook } from "../src/notebooks";
import type { LineResult, Message } from "../shared/types";

const sampleOther: Message = {
  id: "m1",
  sender: "other",
  text: "周六下午一起去看电影？我两点到，提前十分钟在门口等你。",
  timestamp: "14:20",
  kind: "text",
};

const sampleResult: LineResult = {
  id: "m1",
  emotions: { calm: 0.99, annoyed: 0.01 },
  intents: { suggest: 0.52, share_opinion: 0.41, reject: 0.02 },
  communicationStrategies: { direct: 0.9 },
  subtext: "无明显潜台词",
  score: { value: null, confidence: 0.9, status: "clear", probabilities: {} },
};

test("阅读密度：纯净模式隐藏标签，重点模式合并高置信度胶囊并过滤 1% 噪音与空潜台词", () => {
  assert.equal(meaningfulSubtext("无明显潜台词"), undefined);
  assert.equal(meaningfulSubtext("无潜台词。"), undefined);
  assert.equal(meaningfulSubtext("希望你明确回应具体时间"), "希望你明确回应具体时间");
  assert.equal(
    filterConfidentItems([
      { key: "calm", probability: 0.99 },
      { key: "annoyed", probability: 0.01 },
    ], 0.15).length,
    1,
  );

  const cleanHtml = renderToStaticMarkup(
    createElement(ChatMessage, {
      message: sampleOther,
      result: sampleResult,
      self: "我",
      other: "林楠",
      showTime: true,
      density: "clean",
      favorited: true,
    }),
  );
  assert.doesNotMatch(cleanHtml, /message-tags/);
  assert.match(cleanHtml, /bubble-favorite-mark/);

  const focusHtml = renderToStaticMarkup(
    createElement(ChatMessage, {
      message: sampleOther,
      result: sampleResult,
      self: "我",
      other: "林楠",
      showTime: false,
      density: "focus",
    }),
  );
  assert.match(focusHtml, /focus-summary-row/);
  assert.match(focusHtml, /平静/);
  assert.doesNotMatch(focusHtml, /不耐烦/);
  assert.doesNotMatch(focusHtml, /无明显潜台词/);

  const focusWithSubtext = renderToStaticMarkup(
    createElement(ChatMessage, {
      message: sampleOther,
      result: { ...sampleResult, subtext: "期待你直接确认几点到" },
      self: "我",
      other: "林楠",
      showTime: false,
      density: "focus",
    }),
  );
  assert.match(focusWithSubtext, /focus-subtext-pill/);
  assert.match(focusWithSubtext, /期待你直接确认几点到/);
});

test("手记摘要准确统计未处理的候选待跟进数量，空手记保持原有摘要结构", () => {
  const empty = newNotebook(emptyConversation("friend"), "空手记", "林楠");
  assert.equal(summarizeNotebook(empty).openFollowups, undefined);

  const activeConv = {
    ...emptyConversation("friend"),
    messages: [sampleOther],
    events: {
      m1: { id: "m1", kind: "invitation" as const, confidence: 0.9, status: "active" as const },
    },
  };
  const withEvent = { ...empty, conversation: activeConv, tags: ["电影", "周末"] };
  assert.equal(summarizeNotebook(withEvent).openFollowups, 1);

  const resolvedByUser = {
    ...withEvent,
    followups: { m1: { status: "done" as const, note: "已买票", at: "2026-11-29T10:00:00Z" } },
  };
  assert.equal(summarizeNotebook(resolvedByUser).openFollowups, undefined);

  const insightsHtml = renderToStaticMarkup(
    createElement(NotebookInsights, {
      note: { ...withEvent, favorites: ["m1"] },
      save: async () => undefined,
      locate: () => {},
    }),
  );
  assert.match(insightsHtml, /note-tag-pill/);
  assert.match(insightsHtml, /电影/);
  assert.match(insightsHtml, /favorite-quote-card/);
});

test("跨端同源 ContextInspector 在桌面分栏模式下完整渲染总览与单句剖析", () => {
  const overviewHtml = renderToStaticMarkup(
    createElement(ContextInspector, {
      open: true,
      tab: "message",
      detent: "peek",
      onTabChange: () => {},
      onDetentChange: () => {},
      onClose: () => {},
      relation: "friend",
      onRelationChange: () => {},
      relationDisabled: false,
      metric: "沟通状态",
      value: 78,
      delta: 4,
      romantic: false,
      quality: 82,
      overview: null,
      overviewFresh: true,
      messages: [sampleOther],
      lines: { m1: { ...sampleResult, subtext: "期待准时赴约" } },
      self: "我",
      other: "林楠",
      selectedMessage: sampleOther,
      selectedIndex: 0,
      onSelectMessage: () => {},
      semanticEnabled: true,
      favorites: ["m1"],
      openFollowupCount: 1,
      manageDisabled: false,
      onToggleFavorite: () => {},
      onEditMessage: () => {},
      onReanalyzeMessage: () => {},
      onDeleteMessage: () => {},
      onLocateMessage: () => {},
      onOpenRecords: () => {},
      onSavePersonal: async () => undefined,
    }),
  );
  assert.match(overviewHtml, /desktop-inspector/);
  assert.match(overviewHtml, /第 1 \/ 1 条/);
  assert.match(overviewHtml, /已收藏/);
  assert.match(overviewHtml, /期待准时赴约/);
});
