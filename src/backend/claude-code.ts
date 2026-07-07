/**
 * ClaudeCodeConnector — Claude Code CLI subprocess backend
 *
 * 实现 BackendConnector interface，wrap `claude` CLI binary。
 *
 * Usage：
 *   const cc = new ClaudeCodeConnector();
 *   if (await cc.isAvailable()) {
 *     const result = await cc.execute({ prompt: 'fix typo in main.ts', cwd: '/repo' });
 *   }
 *   await cc.kill();  // app exit 时 clean up
 *
 * 设计决策：
 *   - 用 child_process.spawn（唔 execFile），因为要 collect stdout+stderr 分开
 *   - -p / --print mode：non-interactive single-shot，output 完先 return（啱 MVP）
 *   - kill() 用 child.kill()（SIGTERM 先，SIGKILL fallback 畀上层 / OS）
 *   - 唔 parse JSON output mode（Week 后续加 streaming + structured output）
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { BackendConnector, BackendTask, BackendResult } from './connector';

const execFileAsync = promisify(execFile);

/**
 * Spawn-and-collect wrapper for Claude Code CLI.
 * 一个 instance 一个时间最多一个 running subprocess（kill 会 terminate 佢）。
 */
export class ClaudeCodeConnector implements BackendConnector {
  readonly name = 'claude-code';

  /** 当前 running subprocess（null = idle）。kill() 用。 */
  private currentProc: ChildProcess | null = null;

  /**
   * Check `claude` binary 存在于 PATH。
   * 用 `which claude`（Linux/Mac）。Windows 唔 support（MVP scope）。
   */
  async isAvailable(): Promise<boolean> {
    try {
      // which 系 shell builtin / binary；execFile 唔走 shell，所以明确 call /usr/bin/which
      // 但跨 distro which 位置可能唔同 → 改用 `command -v` 嘅 portable 替代：
      // shell: true 走 login shell，等 PATH alias 都 resolve。
      await execFileAsync('which', ['claude']);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Execute one task：spawn `claude -p <prompt>`，collect output，return result。
   *
   * - 唔支持 concurrent execute（currentProc guard）。如果已有 proc 跑紧 → reject。
   * - exitCode=0 → ok=true；非 0 或 spawn error → ok=false。
   * - timeout 唔设（上层 decide；过长由 user cancel / kill 处理）。
   */
  async execute(task: BackendTask): Promise<BackendResult> {
    if (this.currentProc) {
      return {
        ok: false,
        stdout: '',
        stderr: `claude-code: already running (pid=${this.currentProc.pid})`,
        exitCode: -1,
        duration: 0,
      };
    }

    const start = Date.now();
    const args = ['-p', task.prompt];
    if (task.maxTokens) args.push('--max-tokens', String(task.maxTokens));

    return new Promise<BackendResult>((resolve) => {
      let stdout = '';
      let stderr = '';
      let settled = false;

      const proc = spawn('claude', args, {
        cwd: task.cwd,
        env: process.env,
      });
      this.currentProc = proc;

      const finish = (ok: boolean, code: number) => {
        if (settled) return;
        settled = true;
        this.currentProc = null;
        resolve({
          ok,
          stdout,
          stderr,
          exitCode: code,
          duration: Date.now() - start,
        });
      };

      proc.stdout?.on('data', (chunk: Buffer | string) => { stdout += chunk.toString(); });
      proc.stderr?.on('data', (chunk: Buffer | string) => { stderr += chunk.toString(); });

      proc.on('error', (err: Error) => {
        stderr += `\n[spawn error] ${err.message}`;
        finish(false, -1);
      });

      proc.on('close', (code: number | null) => {
        finish(code === 0, code ?? -1);
      });
    });
  }

  /**
   * Kill 当前 subprocess。幂等。
   * 默认 SIGTERM（畀 claude cleanup）；强 kill 畀 caller 再 call 或 OS reap。
   */
  async kill(): Promise<void> {
    const proc = this.currentProc;
    if (!proc || proc.killed) return;
    proc.kill('SIGTERM');
    // 唔等 exit event；execute() 嘅 close handler 会 resolve 个 Promise。
    // caller 想 force SIGKILL 可以直接 proc.kill('SIGKILL')（但要持有 reference）。
  }
}
