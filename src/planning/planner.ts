/**
 * planning/planner.ts — VibeOrchestrator Planning Layer
 *
 * Plan button → architecture output。
 * brief + codegraph → cloud LLM（Bailian / Zhipu）→ Plan（file tree + steps + dependencies）。
 *
 * 设计参考：PLAN.md Planning Layer（plan + inject）。
 * 唔照抄：净系 MVP，一只 callLLM + generatePlan + savePlan，~150 行。
 *
 * Week 2 task：planning layer 接 cloud LLM，output 持久化到文件。
 */

import { writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { CodeGraph } from '../codegraph/engine';

// ─── Types ───────────────────────────────────────────────────────

/** Plan = cloud LLM 对 brief 嘅架构输出。 */
export interface Plan {
  /** 架构描述（free-form，LLM 自然语言 output）。 */
  architecture: string;
  /** 要 create / modify 嘅 file path 列表。 */
  fileTree: string[];
  /** 执行步骤（ordered，每步一个 action）。 */
  steps: string[];
  /** npm dependency / 外部 module 列表。 */
  dependencies: string[];
}

// ─── Provider registry ───────────────────────────────────────────
// 唔 hardcode 单一 provider，用 record 映射 provider name → API config。
// 后续加 provider 净系加 entry，唔改 callLLM 逻辑。

interface ProviderConfig {
  /** endpoint URL（OpenAI-compatible /v1/chat/completions）。 */
  url: string;
  /** model id。 */
  model: string;
  /** 从边个 env var 读 API key。 */
  envKey: string;
}

const PROVIDERS: Record<string, ProviderConfig> = {
  bailian: {
    url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    model: 'qwen3.6-plus',
    envKey: 'DASHSCOPE_API_KEY',
  },
  zhipu: {
    url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',
    model: 'glm-4.7',
    envKey: 'BIGMODEL_API_KEY',
  },
};

// ─── Planner ─────────────────────────────────────────────────────

export class Planner {
  /**
   * 由 brief + codegraph 生成 Plan。
   *
   * 流程：拼 prompt（brief + codegraph architecture 摘要）→ callLLM → parse JSON → Plan。
   * LLM output 预期为 JSON string，含 architecture / fileTree / steps / dependencies。
   * parse 失败 → fallback：raw output 入 architecture，其余空 array（唔 crash）。
   */
  async generatePlan(
    brief: string,
    codegraph: CodeGraph,
    llmProvider: string = 'bailian',
  ): Promise<Plan> {
    const codegraphSummary = this.summarizeCodeGraph(codegraph);
    const prompt = this.buildPrompt(brief, codegraphSummary);

    const raw = await this.callLLM(prompt, llmProvider);

    return this.parsePlan(raw);
  }

  /**
   * Call cloud LLM API（OpenAI-compatible /v1/chat/completions）。
   *
   * 而家支持 bailian（dashscope）/ zhipu（bigmodel）。其他 provider → throw。
   * 用 fetch（Node 18+ 内置，唔加 axios 依赖）。
   */
  async callLLM(prompt: string, provider: string): Promise<string> {
    const cfg = PROVIDERS[provider];
    if (!cfg) {
      throw new Error(`unknown LLM provider: ${provider}（support: ${Object.keys(PROVIDERS).join(', ')}）`);
    }

    const apiKey = process.env[cfg.envKey];
    if (!apiKey) {
      throw new Error(`missing env var ${cfg.envKey}（provider ${provider}）`);
    }

    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: '你系一个软件架构师。根据用户 brief + codebase graph，输出 JSON 格式嘅架构 plan。' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.3,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`LLM API ${provider} ${res.status}: ${text}`);
    }

    const data = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`LLM ${provider} 返回空 content`);
    }
    return content;
  }

  /**
   * 持久化 Plan 到文件（唔 lose，跨 session 可读）。
   * 自动 mkdir parent dir（path 嘅目录唔存在时）。
   */
  async savePlan(plan: Plan, path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(plan, null, 2), 'utf-8');
  }

  // ─── 内部 helper ─────────────────────────────────────────────

  /** 摘要 codegraph 成字符串畀 LLM（nodes + edges 概览，唔送成个 graph）。 */
  private summarizeCodeGraph(g: CodeGraph): string {
    const nodes = g.toJSON ? g.toJSON() : String(g);
    // 唔送太长，截前 2000 char（避免 token 爆）。
    const str = typeof nodes === 'string' ? nodes : JSON.stringify(nodes);
    return str.length > 2000 ? str.slice(0, 2000) + '\n...(truncated)' : str;
  }

  /** 拼 LLM prompt：brief + codegraph + 要求 JSON output。 */
  private buildPrompt(brief: string, codegraphSummary: string): string {
    return [
      `## 用户需求（brief）`,
      brief,
      ``,
      `## 现有 codebase graph`,
      '```json',
      codegraphSummary,
      '```',
      ``,
      `## 输出要求`,
      `输出一个 JSON object，字段：`,
      `- architecture: string（架构描述）`,
      `- fileTree: string[]（要 create/modify 嘅 file path）`,
      `- steps: string[]（执行步骤）`,
      `- dependencies: string[]（npm package / 外部 module）`,
      ``,
      `净系输出 JSON，唔好加 markdown fence 或额外解释。`,
    ].join('\n');
  }

  /** parse LLM output 成 Plan。失败 fallback 唔 crash。 */
  private parsePlan(raw: string): Plan {
    try {
      // LLM 偶尔会包 markdown fence，剥咗佢。
      const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Partial<Plan>;
      return {
        architecture: typeof parsed.architecture === 'string' ? parsed.architecture : raw,
        fileTree: Array.isArray(parsed.fileTree) ? parsed.fileTree : [],
        steps: Array.isArray(parsed.steps) ? parsed.steps : [],
        dependencies: Array.isArray(parsed.dependencies) ? parsed.dependencies : [],
      };
    } catch {
      // parse 唔到 → raw 全部入 architecture，其余空。
      return { architecture: raw, fileTree: [], steps: [], dependencies: [] };
    }
  }
}
