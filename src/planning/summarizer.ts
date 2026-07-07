/**
 * Summarizer — 本地小 model summarize layer（Ollama）。
 * summarize codebase index + user input → structured brief for Planner。
 */

import type { FileIndex } from '../codebase-memory/indexer';

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const DEFAULT_MODEL = 'qwen2.5-coder:3b';

export class Summarizer {
  private model: string;

  constructor(model: string = DEFAULT_MODEL) {
    this.model = model;
  }

  /** Summarize codebase index → structured brief。 */
  async summarizeCodebase(index: Map<string, FileIndex>): Promise<string> {
    const fileList: string[] = [];
    const symbolList: string[] = [];
    for (const [path, fi] of index) {
      fileList.push(`  ${path} (${fi.language})`);
      for (const sym of fi.symbols.slice(0, 5)) {
        symbolList.push(`  ${sym.type} ${sym.name} @ ${path}:${sym.line}`);
      }
    }
    const prompt = `Summarize this codebase for a planning AI. Files:\n${fileList.join('\n')}\n\nKey symbols:\n${symbolList.join('\n')}\n\nOutput: architecture overview (2-3 sentences), main modules, entry points, dependencies.`;
    return this.callOllama(prompt);
  }

  /** Summarize user input + codebase context → structured brief。 */
  async summarizeUserInput(input: string, codebaseContext: string): Promise<string> {
    const prompt = `User wants: "${input}"\n\nCodebase context:\n${codebaseContext}\n\nSummarize what the user wants to achieve and what codebase areas are relevant. Output: intent (1 sentence), relevant files, suggested approach.`;
    return this.callOllama(prompt);
  }

  /** Call Ollama API（local, privacy）。 */
  private async callOllama(prompt: string): Promise<string> {
    try {
      const resp = await fetch(OLLAMA_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, prompt, stream: false }),
      });
      if (!resp.ok) {
        return `[Ollama error: ${resp.status} ${resp.statusText}]`;
      }
      const data = await resp.json() as { response?: string };
      return data.response ?? '[Ollama: empty response]';
    } catch (err) {
      return `[Ollama unreachable: ${err instanceof Error ? err.message : 'unknown'}]`;
    }
  }
}
