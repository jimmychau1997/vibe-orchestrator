# DEVELOPMENT.md — VibeOrchestrator 开发规范

## How to Run

```bash
cd ~/vibe-orchestrator
npm install          # 装 deps
npm run build        # tsc compile → dist/
npm start            # Electron launch（3 windows）
npm run dev          # tsc + electron（开发模式）
```

## How to Test

```bash
npm test             # vitest run（tests/ 目录，目前 0 tests = 待写）
npm run typecheck    # tsc --noEmit（type check only）
npm run lint         # eslint src/（待装 eslint config）
```

### 写 test 规范
- 每个 src/*.ts 要有对应 tests/*.test.ts。
- vitest（已在 devDependencies）。
- test name = `${ClassName}.${methodName} - ${scenario}`。
- mock external（Ollama / cloud LLM / subprocess）= 唔依赖真实服务。

## How to Build

```bash
npm run build        # tsc → dist/
# dist/ 入 .gitignore（唔 commit compiled output）
```

## Code Style

| 规范 | 标准 |
|------|------|
| Language | TypeScript strict mode（tsconfig.json strict: true）|
| Module | CommonJS（Electron main process）|
| Target | ES2022 |
| Imports | `import type` for types only |
| Error handling | try/catch + fallback（唔裸 except / 唔静默 swallow）|
| Dependencies | 零新 deps without discussion（node: built-in 优先）|
| Naming | PascalCase class / camelCase method / UPPER_SNAKE constants |
| Comments | JSDoc for public methods / 中文 OK for internal notes |

## Architecture（7 Layer）

```
VibeOrchestrator（Electron app）
├── 🧠 Codebase Memory Layer（src/codebase-memory/indexer.ts）
├── 🕸️ Code Graph Layer（src/codegraph/engine.ts + sqlite-store.ts）
├── 📦 Workflow Template Library（templates/ — 待 build）
├── 🔄 Inject Layer（src/planning/ — summarize + compose prompt）
├── 📋 Planning Layer（src/planning/summarizer.ts + planner.ts）
├── 🔌 Universal Backend Layer（src/backend/ — connector + claude-code + codex + plugin-loader）
├── 📊 Monitor Layer（src/monitor/websocket.ts）
├── 🛡️ Guardrail Layer（src/guardrail/ — quality-gate + security-scanner + debug-helper）
└── 🖥️ Electron Shell（src/main.ts + preload.ts）
```

## File Structure

```
~/vibe-orchestrator/
├── src/
│   ├── main.ts                    Electron main process
│   ├── preload.ts                contextBridge
│   ├── codebase-memory/
│   │   └── indexer.ts            file index + symbol + dependency
│   ├── codegraph/
│   │   ├── engine.ts             KGNode/Edge/Triple + CodeGraph
│   │   └── sqlite-store.ts        SQLite persist
│   ├── planning/
│   │   ├── summarizer.ts         Ollama local summarize
│   │   └── planner.ts             cloud LLM plan + savePlan
│   ├── backend/
│   │   ├── connector.ts          abstract interface
│   │   ├── claude-code.ts        Claude Code subprocess
│   │   ├── codex.ts              Codex subprocess
│   │   └── plugin-loader.ts       config JSON plugin
│   ├── monitor/
│   │   └── websocket.ts          WebSocket broadcast
│   └── guardrail/
│       ├── quality-gate.ts       lint + type + test + smoke
│       ├── security-scanner.ts   AST scan（13 patterns, 5 CWE）
│       └── debug-helper.ts       Ollama error analyze
├── tests/                        vitest tests（待写）
├── templates/                    workflow samples（待 build）
├── docs/
│   └── S2-GCCV-GUIDE.md          subagent GCCV reference
├── PLAN.md                       product plan
├── PROCESS.md                    开发决策
├── WALKTHROUGH.md                beginner guide
├── README.md                     GitHub face
├── DEVELOPMENT.md                本文件
├── LICENSE                       MIT
├── package.json
├── tsconfig.json
└── .gitignore
```

## Git Commit 规范

```
<Target>.<n>: <短描述>

例：T3.1: backend connector interface
    T4.2: guardrail security-scanner.ts AST pattern
    fix: IPC mismatch preload vs main handler
    docs: DEVELOPMENT.md how to test/run
```

- 每个 commit 带 `truth:` trailer（basis = file:line / cmd output）。
- 唔 commit node_modules / dist / *.log。

## Quality Standards（CI gate）

1. `npx tsc --noEmit` = exit 0（strict mode pass）。
2. `npm test` = all pass（vitest，待写 tests）。
3. 无 `any` type（用 `unknown` + type guard）。
4. 无裸 `catch`（要有 error handling 或 fallback）。
5. 每个 public method 有 JSDoc。

## Known Gaps（待 fix）

1. **main.ts 未 wire MonitorServer**（spawnBackend 未 attachToProcess broadcast）。
2. **Renderer = inline data URL placeholder**（冇真正 React UI）。
3. **0 tests**（vitest installed 但 tests/ = empty）。
4. **GenericConnector.kill() = noop**（spawnSync blocking = can't cancel long task）。
5. **workflow templates = empty**（templates/ 冇 sample pipeline）。
6. **Inject Layer 未 implemented**（planning 有 summarize + planner 但冇 compose inject）。
