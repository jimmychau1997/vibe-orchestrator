# WALKTHROUGH.md — Beginner Step-by-Step Guide

> VibeOrchestrator 嘅 beginner 用法（产品内置 guide）。

## 5 步用 VibeOrchestrator

### Step 1：Open Project
```
打开 VibeOrchestrator → File → Open 你的 project folder
→ app 自动 index codebase（codebase memory + codegraph 建立）
→ 睇到 architecture diagram + file tree + symbol map
```

### Step 2：Describe What You Want
```
Planning chat 输入框 → 自然语言描述
e.g. "我想加一个用户登录功能"
→ 本地小 model summarize 你的 codebase + 你的描述
→ 给「Plan」button
```

### Step 3：Pick Workflow + Plan
```
拣一个 workflow template（e.g.「Add Feature」/「Build API」/「Debug」）
→ Plan button
→ AI compose = workflow template + codebase memory + codegraph + 你的描述
→ 出 architecture plan（file tree + steps + 依赖）
→ 你 confirm / edit
```

### Step 4：Dispatch to AI Backend
```
拣 AI backend（Claude Code / Codex / OpenClaw / 任何你有的）
→ app inject full structured prompt 到 backend
→ backend 开始写 code
→ Monitor dashboard 实时显示进度 + log + diff
```

### Step 5：Guardrail + Review
```
AI 写完 → app 自动 guardrail check：
  → Quality（lint + type + test）
  → Security（AST scan）
  → Architecture（codegraph compare）
  → Debug help（如果有 error）
→ 你 review result → accept / reject / refine
→ codebase memory 自动 update（新 code 入 index）
```

## 唔使 CLI

全 GUI。Beginner 唔使识 terminal。Electron app = Mac / Win / Linux 一键安装。

## 唔 lose context

Codebase memory + codegraph **persist to disk**。你 close app + reopen → memory 在（fix Claude Code / Cursor truncation 问题）。
