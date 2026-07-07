/**
 * BackendConnector — Universal backend abstraction layer
 *
 * VibeOrchestrator T3：每个 backend（Claude Code / Codex / OpenClaw / Geminoo）
 * 实现同一个 interface，dispatch 层就唔需要 care 边个 binary。
 *
 * 设计参考 Orca pattern（~/orca/src/ subprocess monitor）：
 *   - isAvailable()：启动前 check binary 存在（避免 spawn error 滥 spam）
 *   - execute()：跑一次 task，collect 完所有 output 先 return（fire-and-forget 模式）
 *   - kill()：clean shutdown， renderer 关窗 / app exit 时 call
 *
 * 唔做 streaming（Week 后续 加 onChunk callback）。MVP 要 synchronous result。
 */

/**
 * 一个执行任务嘅 spec。
 *   - prompt：用户输入 / planning layer 生成嘅指令（已 fully-formed string）
 *   - cwd：working directory（项目路径，通常 user 选嘅 repo root）
 *   - files：相关文件 list（context injection 用，optional）
 *   - maxTokens：output budget（传畀 backend 嘅 --max-tokens，optional）
 */
export interface BackendTask {
  prompt: string;
  cwd: string;
  files?: string[];
  maxTokens?: number;
}

/**
 * 一次执行嘅结果。ok=false 表示进程出错或 exit code != 0。
 * duration 单位 = ms（Date.now() diff，方便 metrics logging）。
 */
export interface BackendResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  duration: number;
}

/**
 * 所有 backend 必须实现嘅 interface。
 *
 * Lifecycle：
 *   1. isAvailable() — 启动前 verify（which / binary 存在 check）
 *   2. execute(task) — 跑一次（可能 spawn subprocess，亦可能 call API）
 *   3. kill() — 主动终止（app exit / user cancel / timeout）
 *
 * 多次 execute() 系 allowed（connector 可 reuse，亦可以 one-shot）。
 */
export interface BackendConnector {
  /** Backend 嘅 unique identifier（'claude-code' / 'codex' / 'openclaw'） */
  readonly name: string;

  /** Check 是否可启动（binary 存在 / API key 有效）。唔抛 exception。 */
  isAvailable(): Promise<boolean>;

  /** 执行一个 task。success → ok=true + exitCode=0。失败 → ok=false + stderr 有 reason。 */
  execute(task: BackendTask): Promise<BackendResult>;

  /** 终止当前运行嘅 subprocess（如果有）。幂等（冇嘢跑就 noop）。 */
  kill(): Promise<void>;
}
