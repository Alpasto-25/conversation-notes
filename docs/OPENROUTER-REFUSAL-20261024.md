# OpenRouter OpenAI Decisions 补充分析失败排查

日期：2026-10-24。版本保持 1.1.6；本轮只生成本地修复包，未安装或公开发布。

## 已复现的原因

OpenRouter 的 `/api/alpha/decisions` 接受请求后，遇到 OpenAI 对个别策略题的拒答，返回 HTTP 502：

```text
OpenAI refused to answer question "<question id>"
```

这不是 HTTP 402 余额不足。接口没有提供进一步的拒答原因，因此不能认定是某个词、聊天长度或账号问题。

最小请求、单条 17 题、97 条合成上下文的三目标 51 题均返回 HTTP 200，真实模型为 `openai/gpt-6-luna-decisions-20261006`，返回内容通过应用概率/用量校验。截图手记的本地只读数据经隔离检查后，保留其结构、替换原文的请求和原补充请求均复现 HTTP 502 拒答，分别指向不同策略题。诊断未改动原手记或 API 配置；Key 仅在诊断进程内用于既有 OpenRouter 地址，未写入报告或包。含原文的临时副本和隔离数据库已移入可恢复回收站。

## 本地修复范围

- Windows、Android、Web 识别固定的 OpenRouter 拒答错误前缀，返回 `openrouter_decision_refused` 和固定中文提示，不展示供应商原始正文、问题 ID 或 Key。
- 原生桥保留该错误类别，补充分析沿用已有的失败保存流程，保留基础分析及此前完成的补充结果。
- 兼容成功响应中明确的 `type: refusal`，不把拒答转换为零概率、无潜台词或分析成功。
- 不为拒答新增自动重试，不改变用户选择的模型。无法从客户端保证远端模型接受这份请求。

如需继续处理这份手记，可在“分析方式”中手动选择“仅 DeepSeek”，或在 Jev 配置可用时选择“Jev + DeepSeek”，再点击补充策略与潜台词。无需重跑已完成的基础分析。切换后的结果保留实际模型来源。

## 验证与交付

- Node 自动检查：273 项通过。
- Windows 原生离线检查：207 项通过。
- TypeScript 检查和双端生产构建通过。
- Windows 安装包/便携包与 Android APK 构建完成；包审查通过，未包含配置、聊天或测试夹具。
- 本轮未安装电脑或手机，未发布更新。安装包与校验表位于 `开发项目/outputs/openrouter-refusal-fix-20261024`。

源码修改前副本：`开发项目/work/openrouter-refusal-20261024-source`。验证日志：源码目录 `output/openrouter-refusal-*-20261024.log`。

参考：[OpenAI Decisions API](https://developers.openai.com/api/reference/typescript/resources/decisions/methods/create)、[OpenRouter Decisions](https://openrouter.ai/docs/api/api-reference/alphadecisions/submit-a-decisions-request)。本次具体拒答结论来自真实接口复现。
