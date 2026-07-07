# PROCESS.md — VibeOrchestrator 开发决策记录

> Durable git-tracked。每重要决策记一条 + rationale + source。

## 方向演进

| 日期 | 决策 | Rationale | Source |
|------|------|-----------|--------|
| 2026-07-04 | fusion v5 圆桌战略 | 5 model 一致 = B2B MCP Gateway | fusion_strategic_report.md |
| 2026-07-05 | fusion v5 判 shit → v6 grounded（real code） | v5 = shallow repo 名冇内容 | user + OmniRoute 对比 |
| 2026-07-05 | fusion v9 = Agent Skill Card | 3 model 一致 + GitHub trending（agency-agents 127K） | fusion_v9_final.md |
| 2026-07-07 | 唔做网站/卡类 → vibe coding beginners | market $4.7B + 63% non-dev | Taskade + websearch |
| 2026-07-08 | Orca-like universal（all backend） | 唔绑死 Claude Code，monitor all AI coding | user correction（14x「基于 Claude Code」= misunderstanding） |
| 2026-07-08 | 加 codebase-memory-mcp + codegraph | fix context truncation + better summarize + persist | codebase-memory-mcp 26K stars + Knowledge_Hub graph-engine |
| 2026-07-08 | 加 Workflow Template Library + Inject | beginner 拣 template → inject → full prompt → backend = better thinking | Aviator + promptslab 12-block |
| 2026-07-08 | Free OSS + Pro monetization | GitHub stars → trust → upgrade | competitor analysis |

## 竞品分析（2026-07-08）

| 竞品 | 做咩 | Gap |
|------|------|-----|
| Autonoma | 5-layer PR gate | reactive（PR 后），唔 loop 内 |
| jvaneyck blog | guardrails inside loop concept | concept，冇 product |
| Cursor / Claude Code / Codex | AI coding tool | 冇 planning / guardrail / universal monitor |
| Lovable / Bolt / v0 | web tool | 冇 codebase memory / codegraph |

## Assets verified（dig done，code read）

| Asset | Size | 核心能力 | Copy pattern |
|-------|------|---------|-------------|
| Orca | ~/orca/ | Electron multi-window + subprocess | Electron shell |
| SWARM | /mnt/xdisk/SWARM/ | multi-agent orchestrator + CONSTITUTION | planning + agent role |
| Knowledge_Hub | /mnt/xdisk/Knowledge_Hub/ | 1098 TS + graph-engine + RAG | KGNode/Edge/Triple types |
| Huntr_Bounty | /mnt/xdisk/Huntr_Bounty/ | VulnerabilityScanner AST | security scan |
| compbot | SSD 73G | BaseHarness ABC pipeline | harness abstraction |
| 1px gate | ~/1px/evolve/pre-merge-gate.sh | TC + test + smoke | quality gate |
| mcp-shield | ~/1px/mcp-shield/ | audit + cost control | Pro tier |
