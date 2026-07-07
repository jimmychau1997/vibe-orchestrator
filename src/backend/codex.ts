/**
 * CodexConnector — Codex CLI subprocess backend
 *
 * VibeOrchestrator T3.3：将 OpenAI Codex CLI 包成 BackendConnector。
 * 同 ClaudeCodeConnector 同一 pattern（subprocess + collect + kill），
 * 唯一分别系 command = 'codex'，prompt 直接做 positional arg。
 *
 * Lifecycle（见 connector.ts）：
 *   1. isAvailable() — `which codex` 探测 binary 是否存在（避免 spawn ENOENT spam）
 *   2. execute(task) — spawn codex [prompt]，collect stdout/stderr，return BackendResult
 *   3. kill() — tree-kill 当前 subprocess（app exit / user cancel）
 *
 * 唔引入新 deps：spawn / execFileSync / kill 都系 node:child_process built-in。
 */

import { spawn, execFileSync } from 'node:child_process';
import type { BackendConnector, BackendResult, BackendTask } from './connector.js';

export class CodexConnector implements BackendConnector {
  readonly name = 'codex';

  /** 当前运行紧嘅 subprocess（null = 冇嘢跑）。execute 前先 check 呢个。 */
  private proc: ReturnType<typeof spawn> | null = null;

  /**
   * Check codex CLI 是否可执行。
   * 用 `which codex`（POSIX）/ `where codex`（Windows）探测，唔抛 exception。
   * 唔用 async spawn + 事件（太重）——sync 探测够快且唔 block UI（< 50ms）。
   */
  async isAvailable(): Promise<boolean> {
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      // execFileSync 抛错 = binary 唔存在；return 0 = 存在
      execFileSync(cmd, ['codex'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * 执行一个 task：spawn `codex <prompt>` 单步 collect 完所有 output 先 return。
   * 唔做 streaming（MVP synchronous，Week 后续加 onChunk）。
   *
   * 失败情况：
   *   - subprocess spawn 失败（ENOENT）→ ok=false, exitCode=-1
   *   - exit code != 0 → ok=false（stderr 有 reason）
   *   - 抛 exception → ok=false（兜底）
   */
  async execute(task: BackendTask): Promise<BackendResult> {
    const start = Date.now();

    // 已有进程跑紧 → 拒绝并发（避免两个 codex instance 撞同一 cwd / state）
    if (this.proc) {
      return {
        ok: false,
        stdout: '',
        stderr: 'codex connector: 已有 task 跑紧，请先 kill() 再 execute',
        exitCode: -1,
        duration: Date.now() - start,
      };
    }

    return new Promise((resolve) => {
      let stdout = '';
      let stderr = '';

      // prompt 做 positional arg（同 Codex CLI 一致：`codex "task"`）
      // 冇 --max-tokens flag（codex 用 config file，唔系 CLI flag）
      let proc: ReturnType<typeof spawn>;
      try {
        proc = spawn('codex', [task.prompt], {
          cwd: task.cwd,
          env: { ...process.env },
          shell: false,
        });
      } catch (err) {
        resolve({
          ok: false,
          stdout,
          stderr: `codex spawn 失败: ${(err as Error).message}`,
          exitCode: -1,
          duration: Date.now() - start,
        });
        return;
      }

      this.proc = proc;

      proc.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      proc.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      proc.on('error', (err: Error) => {
        this.proc = null;
        resolve({
          ok: false,
          stdout,
          stderr: stderr + `\ncodex error: ${err.message}`,
          exitCode: -1,
          duration: Date.now() - start,
        });
      });

      proc.on('close', (code: number | null) => {
        this.proc = null;
        const exitCode = code ?? -1;
        resolve({
          ok: exitCode === 0,
          stdout,
          stderr,
          exitCode,
          duration: Date.now() - start,
        });
      });
    });
  }

  /**
   * 终止当前 subprocess。幂等（冇嘢跑就 noop）。
   * 用 SIGTERM 优雅退出，唔用 SIGKILL（畀 codex cleanup 自己 state）。
   * 唔 tree-kill（codex 通常冇 child process；加 dep 反而复杂）。
   */
  async kill(): Promise<void> {
    const proc = this.proc;
    if (!proc) return;
    this.proc = null;
    try {
      proc.kill('SIGTERM');
    } catch {
      // 已 exit 或冇权限 → 吞掉，幂等保证
    }
  }
}
