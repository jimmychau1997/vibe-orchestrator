# S2 GCCV Guide — Qwen3.7-Plus Subagent Best Practices

> Source: user（SenseAudio S2 官方推荐用法）。
> 所有 orchestrator dispatch 用呢份做 reference。

## 一、GCCV 任务输入框架

每个 subagent dispatch 必须用 GCCV 开场白：

| 要素 | 要回答 | 示例 |
|------|--------|------|
| **Goal**（目标） | 想达成什么最终结果？ | "把 /api/orders 从同步改造为异步批处理" |
| **Context**（上下文） | Agent 需要了解哪些背景/代码/数据？ | "订单量峰值 5000 QPS；现有实现 Flask 同步；schema.sql" |
| **Constraint**（约束） | 有哪些边界与禁区？ | "不得引入新的消息队列依赖；必须向后兼容" |
| **Validation**（验收） | 怎么判断做完了？ | "pytest tests/orders/ 全过；p99 < 200ms" |

一开始讲完整 GCCV = 减少 50%+ 来回澄清 = 省 Token。

## 二、指令明确

显式说明期望的输出格式、内容、风格。给样板示例。

## 三、补充意图

说明为什么（Why）。模型理解目的后更精准。说清楚前因后果 = 模型推理。

## 四、注重举例和细节

想让模型做成什么样 = 给样板。担心犯错 = 明确说别做。

## 五、多模态输入

S2 原生支持图文混合。调试 UI / Review 设计 / OCR / 图表 = 直接塞截图。

## 六、长任务推理与状态跟踪

S2 具备稳健状态追踪。聚焦有限目标 = 保持思维连贯。

### 多窗口工作流
1. **分阶段处理**：第一个窗口搭框架（编写/测试/创建脚本），第二个窗口遍历待办项。
2. **结构化测试**：让模型创建 tests.py / tests.json 跟踪测试结果。
3. **初始化脚本**：写 init.sh 启动服务/运行测试，避免每开新窗口重复交代。
4. **压缩 vs 重启**：单一任务延续用压缩；切换新任务开全新窗口。
5. **充分利用上下文**：提示模型高效完成当前部分，避免中途 token 耗尽。

### 推荐 System Prompt
```
这是一项非常冗长的任务。请充分利用完整的输出上下文来处理——
整体输入与输出 tokens 控制在 200k 以内，
充分利用上下文窗口长度，把任务彻底完成，避免耗尽 tokens。
```

## 七、Subagent 规则（orchestrator specific）

1. 每 subagent **必须创建 file**（output save 做 file 供 orchestrator review，唔净 return text）。
2. 每 subagent **必须维护自己嘅 process.md**（决策 + 进度 + 遇到的问题）。
3. **Qwen3.7-Plus** = `mcp__sub-agent__subagent(backend="qwen36")`（1M context model）。
4. **Claude Agent tool** = 仍可用（general-purpose / Explore），但 Qwen MCP 优先 for 长任务 code work。
5. **max_tokens** = 唔好 set 太细（Qwen 1M context + output 16K+）。
