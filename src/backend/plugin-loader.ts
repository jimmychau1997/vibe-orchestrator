/**
 * PluginLoader — dynamic backend config loader
 *
 * VibeOrchestrator T3.4：universal backend 唔止 3 个 hardcoded connector。
 * 新 backend = 一份 JSON config（`*.backend.json`），唔使改 code。
 *
 * 用法：
 *   const loader = new PluginLoader();
 *   const plugins = loader.loadPlugins('~/.vibe/backends');  // 扫所有 *.backend.json
 *   const custom = loader.registerPlugin({ name: 'foo', command: 'foo-cli', argsTemplate: ['{prompt}'] });
 *
 * PluginConfig schema（`*.backend.json`）：
 *   {
 *     "name": "gemini",
 *     "command": "gemini",
 *     "argsTemplate": ["{prompt}"],            // {prompt} / {cwd} placeholder
 *     "env": { "GEMINI_API_KEY": "xxx" }       // optional
 *   }
 *
 * 唔引入新 deps：fs / child_process 都系 node built-in。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { BackendConnector, BackendResult, BackendTask } from './connector.js';

/**
 * Plugin config schema — 从 JSON 反序列化。
 *   - name：unique id（同 BackendConnector.name）
 *   - command：执行嘅 binary（e.g. 'gemini'）
 *   - argsTemplate：CLI args，支持 {prompt} / {cwd} placeholder 替换
 *   - env：额外 env vars（merge 到 process.env，optional）
 */
export interface PluginConfig {
  name: string;
  command: string;
  argsTemplate: string[];
  env?: Record<string, string>;
}

/**
 * 通用 subprocess connector — 从 PluginConfig 实例化。
 * 同 CodexConnector 同 pattern，但 command + args 来自 config。
 * 冇 preserve long-running subprocess（每次 execute spawn 一次，simple + 易 debug）。
 */
export class GenericConnector implements BackendConnector {
  readonly name: string;
  private readonly config: PluginConfig;

  constructor(config: PluginConfig) {
    this.name = config.name;
    this.config = config;
  }

  async isAvailable(): Promise<boolean> {
    // 用 which / where 探测 binary（同 CodexConnector 一致）
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      spawnSync(cmd, [this.config.command], { stdio: 'ignore' });
      // spawnSync 唔抛错但 status 可能非 0 → check status
      const res = spawnSync(cmd, [this.config.command], { stdio: 'ignore' });
      return res.status === 0;
    } catch {
      return false;
    }
  }

  async execute(task: BackendTask): Promise<BackendResult> {
    const start = Date.now();
    const args = this.config.argsTemplate.map((t) =>
      t.replace('{prompt}', task.prompt).replace('{cwd}', task.cwd),
    );
    const env = { ...process.env, ...(this.config.env ?? {}) };

    const res = spawnSync(this.config.command, args, {
      cwd: task.cwd,
      env,
      encoding: 'utf-8',
      maxBuffer: 10 * 1024 * 1024, // 10MB stdout cap（避免 OOM）
    });

    return {
      ok: res.status === 0,
      stdout: res.stdout ?? '',
      stderr: res.stderr ?? '',
      exitCode: res.status ?? -1,
      duration: Date.now() - start,
    };
  }

  async kill(): Promise<void> {
    // spawnSync 系 blocking，冇 long-running proc 可 kill → noop
  }
}

/**
 * Plugin config loader — 扫 directory 入面所有 *.backend.json → 实例化 connector。
 *
 * 错误处理：单份 config 解析失败 → 跳过（console.warn），唔 block 其他 plugin。
 * 唔抛 exception（loadPlugins 永远 return array，可能空）。
 */
export class PluginLoader {
  /**
   * 扫 dir 入面所有 *.backend.json → BackendConnector[]。
   *   - dir 唔存在 → return []
   *   - 单 file parse error → skip + warn
   *   - 递归扫子目录？唔（flat scan 够，KISS）
   */
  loadPlugins(dir: string): BackendConnector[] {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      return [];
    }

    const configs: PluginConfig[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.backend.json')) continue;
      const full = join(dir, file);
      try {
        const parsed = JSON.parse(readFileSync(full, 'utf-8')) as PluginConfig;
        // basic schema validation（缺 name / command / argsTemplate → skip）
        if (
          typeof parsed.name === 'string' &&
          typeof parsed.command === 'string' &&
          Array.isArray(parsed.argsTemplate)
        ) {
          configs.push(parsed);
        } else {
          console.warn(`[plugin-loader] ${file}: schema 唔合（缺 name/command/argsTemplate）→ skip`);
        }
      } catch (err) {
        console.warn(`[plugin-loader] ${file}: parse 失败 → skip（${(err as Error).message}）`);
      }
    }

    return configs.map((c) => this.registerPlugin(c));
  }

  /**
   * 从 PluginConfig 实例化一个 GenericConnector。
   * 公开 method（唔止 loadPlugins 用）——运行时 register 新 backend 都走呢度。
   */
  registerPlugin(config: PluginConfig): BackendConnector {
    return new GenericConnector(config);
  }
}
