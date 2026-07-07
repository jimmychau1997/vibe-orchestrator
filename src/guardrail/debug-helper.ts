/**
 * DebugHelper — beginner stall-killer。
 * AI backend 写 code 出错 → analyze error → structured suggestion（local Ollama）。
 */

import * as fs from 'fs';

const OLLAMA_URL = 'http://localhost:11434/api/generate';
const DEFAULT_MODEL = 'qwen2.5-coder:3b';

export type ErrorType =
  | 'syntax'
  | 'type'
  | 'import'
  | 'module'
  | 'permission'
  | 'timeout'
  | 'unknown';

export interface DebugSuggestion {
  errorType: ErrorType;
  explanation: string;
  suggestedFix: string;
  confidence: number; // 0-1
}

export class DebugHelper {
  private model: string;

  constructor(model: string = DEFAULT_MODEL) {
    this.model = model;
  }

  /** Analyze error output against file content → structured suggestion。 */
  async analyzeError(errorOutput: string, filePath: string): Promise<DebugSuggestion> {
    let fileContent = '';
    try {
      fileContent = fs.readFileSync(filePath, 'utf8');
    } catch {
      fileContent = `[unreadable file: ${filePath}]`;
    }

    const errorType = this.classifyError(errorOutput);
    const prompt = this.formatPrompt(errorOutput, fileContent);
    const raw = await this.callOllama(prompt);

    return this.parse(raw, errorType);
  }

  /** Regex-classify error string → ErrorType。 */
  classifyError(error: string): ErrorType {
    const e = error.toLowerCase();
    if (/\b(syntaxerror|unexpected token|parsing error)\b/.test(e)) return 'syntax';
    if (/\b(typeerror|cannot read propert|is not a function|is undefined|is null|nan)\b/.test(e)) return 'type';
    if (/\b(importerror|no module named|import .* failed)\b/.test(e)) return 'import';
    if (/\b(cannot find module|is not exported|no such export|module not found)\b/.test(e)) return 'module';
    if (/\b(eacces|permission denied|eperm|operation not permitted)\b/.test(e)) return 'permission';
    if (/\b(etimedout|timeout|timed out|deadline exceeded)\b/.test(e)) return 'timeout';
    return 'unknown';
  }

  /** Call Ollama API（same pattern as summarizer.ts）。 */
  async callOllama(prompt: string): Promise<string> {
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

  /** Compose prompt for the model。 */
  formatPrompt(error: string, fileContent: string): string {
    return [
      'You are a debugging assistant for a beginner coder.',
      'Analyze the error and the file content, then output structured advice.',
      '',
      `Error: ${error}`,
      '',
      'File content:',
      '```',
      fileContent,
      '```',
      '',
      'Output exactly 3 lines:',
      '1. EXPLANATION: one-sentence plain-language cause (no jargon)',
      '2. FIX: 1-3 concrete numbered steps to fix it',
      '3. CONFIDENCE: a number 0.0 to 1.0',
    ].join('\n');
  }

  /** Parse raw model output → DebugSuggestion。 */
  private parse(raw: string, errorType: ErrorType): DebugSuggestion {
    const explanation = this.extract(raw, /EXPLANATION:\s*(.+)/i) ?? raw.trim().split('\n')[0] ?? '';
    const suggestedFix = this.extract(raw, /FIX:\s*([\s\S]+?)(?:\n\s*CONFIDENCE:|$)/i) ?? '';
    const confStr = this.extract(raw, /CONFIDENCE:\s*([0-9]*\.?[0-9]+)/i);
    const confidence = confStr ? Math.min(1, Math.max(0, parseFloat(confStr))) : 0.5;

    return {
      errorType,
      explanation: explanation.trim(),
      suggestedFix: suggestedFix.trim(),
      confidence,
    };
  }

  private extract(text: string, re: RegExp): string | null {
    const m = text.match(re);
    return m ? m[1] : null;
  }
}
