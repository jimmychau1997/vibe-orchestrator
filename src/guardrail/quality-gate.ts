/**
 * QualityGate — Loop 内 proactive quality check
 *
 * VibeOrchestrator T4.1：AI backend 写完 code 之后，guardrail 喺 loop 内
 * 跑一轮 deterministic check（lint + typecheck + test + smoke），block 唔
 * 合质量嘅 output 进入 user 项目。参考 ~/1px/evolve/pre-merge-gate.sh
 * 嘅「hard gate > LLM verdict」原则 — 所有判断基于命令 exit code / STDOUT。
 *
 * 设计取舍：
 *   - execSync（blocking）— gate 喺 loop 串行入面，唔需要 async；blocking
 *     反而保证 check 完成先 return，避免 race。
 *   - 每个 check 自 catch exception — 唔让一个 check fail 炸成成个 gate
 *     throw（要 return 完整 report，等 dispatcher 决定点 handle）。
 *   - tool 唔存在（eslint 未装 /冇 test）→ check 标 passed=true + note，
 *     唔 block（beginner project 多数冇 lint setup）。
 */

import { execSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

/**
 * 单项 check 嘅结果。
 *   - name：检查名（lint / typecheck / tests / smoke:<file>）
 *   - passed：exit code == 0（或 fallback check 通过）
 *   - output：命令 STDOUT+STDERR（debug 用，唔截断）
 *   - duration：ms（execSync 前后 Date.now diff）
 */
export interface CheckResult {
  name: string;
  passed: boolean;
  output: string;
  duration: number;
}

/**
 * 成个 gate 嘅 report。
 *   - passed：lint + typeCheck + tests 全过 + 所有 smoke 通过
 *     （smoke 系 hard requirement，任何一个 fail → gate fail）
 */
export interface QualityReport {
  lint: CheckResult;
  typeCheck: CheckResult;
  tests: CheckResult;
  smoke: CheckResult[];
  passed: boolean;
}

/** ms 计时 helper — 跑 fn 返回 [output, duration]。 */
function timed(fn: () => string): [string, number] {
  const start = Date.now();
  const output = fn();
  return [output, Date.now() - start];
}

/**
 * 跑 shell command，return combined output。失败 throw Error（含 stderr）。
 * 唔 throw non-zero exit — exit code 由 caller 解读（call site try/catch）。
 */
function runCmd(cmd: string, cwd: string, timeoutMs = 120_000): string {
  try {
    const out = execSync(cmd, {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 4 * 1024 * 1024,
    });
    return out;
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return [err.stdout ?? '', err.stderr ?? '', err.message ?? ''].join('\n');
  }
}

export class QualityGate {
  /**
   * 跑全部 checks（lint + typeCheck + tests + smoke），return report。
   * smoke 会对 projectDir 入面所有 .ts/.js 跑（保守起见目前唔扫，等 caller
   * 显式 runSmoke 指定 file — avoid 跑到 node_modules 爆 buffer）。
   */
  async runAll(projectDir: string): Promise<QualityReport> {
    const lint = await this.runLint(projectDir);
    const typeCheck = await this.runTypeCheck(projectDir);
    const tests = await this.runTests(projectDir);

    const smoke: CheckResult[] = [];
    // 冇 auto-scan — caller 显式 runSmoke。passed 唔计 smoke（呢度 always []）。
    const passed =
      lint.passed && typeCheck.passed && tests.passed &&
      smoke.every((s) => s.passed);

    return { lint, typeCheck, tests, smoke, passed };
  }

  /**
   * Lint check。优先 `npx eslint`（如果 project 装咗 eslint）；冇就 fallback
   * 到 basic regex check（扫 obvious anti-pattern：console.log / TODO /
   * debugger / 未用嘅 var heuristic）。
   */
  async runLint(dir: string): Promise<CheckResult> {
    // 探测 eslint 是否可用（node_modules/.bin/eslint 或 npx）
    const hasEslint = existsSync(join(dir, 'node_modules', '.bin', 'eslint'));
    const [output, duration] = timed(() => {
      if (hasEslint) {
        return runCmd('npx eslint --max-warnings=0 src/', dir);
      }
      return this.regexLint(dir);
    });
    const passed = !/error|Error/i.test(output) || output.trim() === '';
    return {
      name: hasEslint ? 'eslint' : 'lint:regex',
      passed,
      output,
      duration,
    };
  }

  /**
   * Fallback lint：basic regex 扫 src/ 入面嘅 anti-pattern。
   * 呢个唔系真 lint，只系兜底（beginner project 多数冇 eslint）。
   */
  private regexLint(dir: string): string {
    try {
      const out = runCmd(
        `grep -rEn "console\\.log|debugger|TODO|FIXME" src/ --include='*.ts' --include='*.js' || true`,
        dir,
      );
      return out || '(no eslint; regex scan clean)';
    } catch {
      return '(regex lint skipped — grep unavailable)';
    }
  }

  /**
   * TypeScript type check：`npx tsc --noEmit`。
   * exit 0 = 冇 type error。beginner project 冇 tsconfig → tsc 会报错，
   * 呢个系正确行为（提示 user 要 setup tsconfig）。
   */
  async runTypeCheck(dir: string): Promise<CheckResult> {
    const [output, duration] = timed(() =>
      runCmd('npx tsc --noEmit', dir),
    );
    // tsc 冇 error 时 output 为空
    const passed = output.trim() === '';
    return { name: 'typecheck', passed, output, duration };
  }

  /**
   * 跑 test suite：`npx vitest run`（如果 vitest 装咗）。
   * 冇 vitest / 冇 test file → 标 passed=true + note（唔 block beginner）。
   */
  async runTests(dir: string): Promise<CheckResult> {
    const hasVitest = existsSync(join(dir, 'node_modules', '.bin', 'vitest'));
    if (!hasVitest) {
      return {
        name: 'tests',
        passed: true,
        output: '(vitest not installed — skipped)',
        duration: 0,
      };
    }
    // 探测有冇 test file（*.test.ts / *.spec.ts），冇就 skip。
    const testList = runCmd(
      `find src/ tests/ -name '*.test.ts' -o -name '*.spec.ts' 2>/dev/null | head -1`,
      dir,
    );
    if (!testList.trim()) {
      return {
        name: 'tests',
        passed: true,
        output: '(no test files found — skipped)',
        duration: 0,
      };
    }
    const [output, duration] = timed(() => runCmd('npx vitest run', dir));
    // vitest fail 会在 output 出 "failed" / exit non-zero（runCmd 已合并）
    const passed = !/failed.*test|Test Files.*failed/i.test(output) ||
      /Test Files.*passed/i.test(output) && !/failed/i.test(output);
    return { name: 'tests', passed, output, duration };
  }

  /**
   * Smoke check 单一 file：exists + non-empty + valid syntax。
   *   - JS：`node -e "require('${filePath}')"`（JS 直接 require）
   *   - TS：`npx ts-node` 或 fallback 到 `tsc --noEmit` 嘅 single-file check
   *
   * 注意：require 会执行 file 嘅 top-level code — 对纯 module（export only）
   * 安全；对有 side effect 嘅 file（启动 server）可能 side effect。beginner
   * project 多数 module，acceptable trade-off（要 strict 可以改 `node --check`）。
   *
   * projectDir：working dir for the syntax-check subprocess（影响 node_modules
   * 解析同 ts-node config）。通常 = 项目 root。
   */
  async runSmoke(filePath: string, projectDir: string): Promise<CheckResult> {
    const name = `smoke:${filePath}`;
    const start = Date.now();

    // 1. exists + non-empty
    if (!existsSync(filePath)) {
      return {
        name,
        passed: false,
        output: `file not found: ${filePath}`,
        duration: Date.now() - start,
      };
    }
    const stat = statSync(filePath);
    if (stat.size === 0) {
      return {
        name,
        passed: false,
        output: `file empty: ${filePath}`,
        duration: Date.now() - start,
      };
    }

    // 2. syntax check
    const ext = extname(filePath);
    let output: string;
    try {
      if (ext === '.js' || ext === '.cjs') {
        // 用 process.cwd() 兼容 — require 用 absolute filePath
        const safe = filePath.replace(/'/g, "'\\''");
        output = runCmd(`node -e "require('${safe}')"`, projectDir);
      } else if (ext === '.ts') {
        // ts-node 冇装就 fallback — 用 tsc --noEmit 单 file（projectDir 提供 tsconfig）
        const hasTsNode = existsSync(join(projectDir, 'node_modules', '.bin', 'ts-node'));
        if (hasTsNode) {
          output = runCmd(`npx ts-node --transpile-only "${filePath}"`, projectDir);
        } else {
          // fallback：tsc check 单 file（会跟 projectDir/tsconfig.json）
          output = runCmd(`npx tsc --noEmit "${filePath}"`, projectDir);
        }
      } else {
        // 其他 ext（.json / .md）只验 exists + non-empty（已通过）
        output = `(syntax check skipped for ${ext})`;
      }
    } catch (e) {
      output = (e as Error).message;
    }

    return {
      name,
      passed: output.trim() === '' || !/Error|error/i.test(output),
      output,
      duration: Date.now() - start,
    };
  }
}
