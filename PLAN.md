# VibeOrchestrator — Universal AI Coding Dashboard for Beginners

> **Permanent plan** — ExitPlanMode 后 save 去 `~/vibe-orchestrator/{PLAN.md, PROCESS.md, WALKTHROUGH.md}`（durable git-tracked）。

## Context
- 63% vibe coders = non-dev（$4.7B market）。佢哋用多个 AI tool 但：冇 unified 管理 / 冇 planning / 冇 loop 内 guardrail / CLI barrier / context truncation。
- **方向**：Orca-like Electron = **universal**（all backend）+ **codebase memory + codegraph**（persist + better summarize）+ **planning** + **guardrail** + **beginner GUI**。
- **Competitor gap**：Autonoma = post-code gate。jvaneyck = concept。**冇 product 做 codebase memory + codegraph + planning + universal monitor for beginners**。

## 产品（7 layer）

```
VibeOrchestrator（Electron app）
│
├── 🧠 Codebase Memory Layer（core，[codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp) 26K stars pattern）
│   ├── MCP server 注入 app（AI 睇 codebase = structured memory，唔净 raw text）
│   ├── codebase index（file tree + symbol + dependency + import graph）
│   ├── permanently save to disk（跨 session 唔 lose = fix truncation）
│   └── incremental update（file change → re-index delta）
│
├── 🕸️ Code Graph Layer（core，[codegraph] pattern）
│   ├── code 关系图谱（call graph + dependency + architecture map）
│   ├── KGNode/Edge/Triple types（copy Knowledge_Hub graph-engine.ts）
│   ├── persist（JSON/SQLite，唔 lose）
│   └── visual（architecture diagram for beginner）
│
├── 📦 Workflow Template Library（prebuilt pipeline samples）
│   ├── 预设 workflow（e.g.「Build todo app」/「Debug Python」/「Add feature」/「Refactor」/「Full-stack vibe」/「API endpoint」）
│   ├── 每个 template = structured pipeline（steps + role + constraints + validation，参考 [Aviator](https://www.aviator.co/blog/building-reusable-ai-workflows-templates-for-common-engineering-tasks/) + [promptslab 12-block](https://github.com/promptslab/awesome-prompt-engineering)）
│   ├── beginner browse + 拣 workflow
│   └── community upload（开发者贡献 template，marketplace）
│
├── 🔄 Inject Layer（核心差异化）
│   ├── user 拣 workflow + 描述想法
│   ├── app compose = workflow template + codebase memory + codegraph + user input
│   ├── → full structured prompt（12 semantic blocks：role/context/constraints/examples/validation）
│   └── inject 到 backend input（Claude Code / Codex / any）= better thinking（唔净 raw user text）
│
├── 📋 Planning Layer（base on Memory + Graph + Inject = better summarize）
│   ├── beginner 描述想法
│   ├── 本地小 model summarize（Ollama / MiniCPM5）+ codebase memory context
│   ├── 「Plan」button → 云端 LLM + codegraph → architecture + file tree + steps
│   ├── plan persist to file（唔 lose）
│   └── architecture = base on codegraph（唔净 LLM 想象 = 有 codebase grounding）
│
├── 🔌 Universal Backend Layer（all support）
│   ├── Claude Code / Codex / OpenClaw / OpenCode / OpenClaude / Cursor / Windsurf / Lovable / Bolt / v0
│   ├── plugin pattern（新 backend = config JSON）
│   └── auto config（检测 API key / CLI / endpoint）
│
├── 🚀 Dispatch + 📊 Monitor（Orca-like）
│   ├── plan → dispatch 任何 backend
│   ├── multi-backend 并行（Claude frontend + Codex backend）
│   ├── 实时 status（progress / log / token / diff）
│   └── codebase memory update（code change → re-index → memory persist）
│
├── 🛡️ Guardrail Layer（loop 内 proactive）
│   ├── Quality gate（lint + type + test gen + smoke）
│   ├── Security scan（AST analyzer，copy Huntr_Bounty）
│   ├── Architecture guide（codegraph compare + pattern match）
│   └── Debug help（error → codegraph trace → suggest fix）
│
├── 💰 Pro + 📖 Walkthrough + 📝 Process.md
│   ├── Pro（team + enterprise + cost analytics）
│   ├── Walkthrough.md（beginner step-by-step）
│   └── Process.md（开发决策 durable）
```

## 为什么 Codebase Memory + Codegraph 系核心

| 问题 | Memory + Graph 怎么解决 |
|------|------------------------|
| context truncation（AI forget codebase） | memory persist to disk → AI 每次读 memory = 唔 forget |
| planning 唔准（LLM 想象 architecture） | codegraph = real codebase architecture → LLM base on graph = grounded |
| summarize 唔好（raw text 太多 token） | structured memory = AI 睇 index + symbol + graph = 省 token |
| beginner 唔知 architecture | codegraph visual = architecture diagram（beginner 睇图就明） |
| 跨 session lose | persist（memory + graph to disk/SQLite）= 永久 |

## Tech Stack

| Layer | Tech | Copy from |
|-------|------|-----------|
| Electron | Electron + React + TypeScript | ~/orca/ |
| Codebase memory | MCP server（Python/TS）+ file index + SQLite | [codebase-memory-mcp](https://github.com/DeusData/codebase-memory-mcp) pattern + Knowledge_Hub graph-engine types |
| Code graph | graph-engine KGNode/Edge/Triple + call graph analyzer | /mnt/xdisk/Knowledge_Hub/src/core/graph-engine.ts |
| 本地小 model | Ollama :11434 / Node1 :8081 | GB10 |
| 云端 planning | Bailian / Zhipu / SenseAudio | user key |
| Backend connect | subprocess + API + plugin config | Orca pattern |
| Guardrail scanner | Python AST | /mnt/xdisk/Huntr_Bounty/src/ai_pwn_analyzer.py |
| Quality gate | TC gate + test + smoke | ~/1px/evolve/pre-merge-gate.sh |
| Monitor | WebSocket + subprocess | Orca |

## Assets copy back

| Asset | Copy |
|-------|------|
| Orca ~/orca/ | Electron main + multi-window + subprocess |
| codebase-memory-mcp (GitHub 26K) | MCP server pattern + codebase index |
| Knowledge_Hub graph-engine | KGNode/Edge/Triple + GraphQuery types |
| SWARM orchestrator | pydantic_ai Agent + planning |
| compbot base_harness | ABC pipeline |
| Huntr_Bounty analyzer | VulnerabilityScanner AST |
| 1px pre-merge-gate | TC + test + smoke |
| mcp-shield | audit + cost（Pro） |

## MVP（Full feature，8 周+）

### Week 1-2：Electron + Codebase Memory + Code Graph
- Electron shell（fork Orca pattern）。
- codebase-memory MCP server（index file + symbol + dependency）。
- codegraph engine（KGNode/Edge/Triple + call graph）。
- persist to SQLite（永久保存）。

### Week 2-3：Planning Layer
- 本地小 model + memory context → summarize。
- Plan button → LLM + codegraph → architecture。
- plan persist to file。

### Week 3-4：Universal Backend + Dispatch + Monitor
- 3 backend 先（Claude Code / Codex / OpenClaw）+ plugin pattern。
- dispatch + WebSocket monitor。
- code change → re-index → memory update。

### Week 5-7：Guardrail
- Quality gate + AST security + architecture guide（codegraph compare）+ debug help。

### Week 7-8+：OSS + Pro + Walkthrough + Process.md

## Permanent docs
- `~/vibe-orchestrator/PLAN.md`（git tracked）
- `~/vibe-orchestrator/PROCESS.md`（决策记录）
- `~/vibe-orchestrator/WALKTHROUGH.md`（beginner guide）
- `~/vibe-orchestrator/README.md`（GitHub）

## Revenue
- Free OSS：core memory + graph + planning + 3 backend + basic guardrail。
- Pro（$15-29/月）：unlimited backend + team + advanced guardrail + cost analytics。
- Enterprise（$5K-10K/月）：私有部署 + audit + custom templates。

## Verification
- Memory：project open → index → symbol + dependency 出 → persist → close + reopen → memory 在。
- Graph：codebase → call graph + architecture diagram。
- Planning："todo app" → summarize + codegraph → architecture + file tree。
- Backend：Claude Code + Codex + OpenClaw 各跑。
- Guardrail：code → lint + AST → report。
- Truncation fix：长 session → memory summarize → persist → 唔 forget。

## 项目 dir
`~/vibe-orchestrator/`（fresh，唔 ~/1px，唔 ~/orca）。
