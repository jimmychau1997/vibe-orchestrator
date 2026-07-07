/**
 * indexer.ts — Codebase Memory: file index + symbol + dependency extraction
 *
 * MVP approach: regex-based extraction (fast, dependency-free).
 * Future: swap regex for proper AST (typescript / tree-sitter) when needed.
 *
 * Reference: codebase-memory-mcp pattern (DeusData, 26K stars).
 * Storage: in-memory Map<path, FileIndex>. SQLite persist deferred.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, relative, sep } from 'node:path';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Language = 'typescript' | 'javascript' | 'python' | 'json' | 'unknown';

export type SymbolType = 'function' | 'class' | 'variable' | 'interface' | 'type' | 'method';

export interface Symbol {
  name: string;
  type: SymbolType;
  line: number;
}

export interface FileIndex {
  path: string;
  language: Language;
  symbols: Symbol[];
  dependencies: string[];
  hash: string;
}

export interface IndexResult {
  files: number;
  symbols: number;
  time: number;
}

// ---------------------------------------------------------------------------
// CodebaseIndexer
// ---------------------------------------------------------------------------

const SUPPORTED_EXTENSIONS = new Set<string>(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.json']);

/** Directories to skip during the walk (VCS / build / deps). */
const SKIP_DIRS = new Set<string>([
  'node_modules', '.git', 'dist', 'build', '.next', '__pycache__',
  '.cache', 'coverage', '.nyc_output', 'venv', '.venv',
]);

export class CodebaseIndexer {
  /** path → FileIndex. Single source of truth for the index. */
  private index: Map<string, FileIndex> = new Map();

  /** Read-only accessor for the underlying map. */
  getFiles(): Map<string, FileIndex> {
    return this.index;
  }

  /** Look up a single indexed file. */
  getFile(filePath: string): FileIndex | undefined {
    return this.index.get(filePath);
  }

  /**
   * Walk a directory tree and index every supported file.
   * Returns aggregate stats; full index kept in-memory map.
   */
  async indexDirectory(dirPath: string): Promise<IndexResult> {
    const start = Date.now();
    this.index.clear();
    const files = await this.walk(dirPath);
    for (const f of files) {
      const fi = await this.indexFile(f);
      this.index.set(fi.path, fi);
    }
    let symbols = 0;
    for (const fi of Array.from(this.index.values())) symbols += fi.symbols.length;
    return { files: this.index.size, symbols, time: Date.now() - start };
  }

  /**
   * Index a single file: read content, detect language, extract
   * symbols + dependencies + content hash.
   */
  async indexFile(filePath: string): Promise<FileIndex> {
    const content = await readFile(filePath, 'utf8');
    const language = this.detectLanguage(filePath);
    const symbols = this.getSymbols(content, language);
    const dependencies = this.getDependencies(content, language);
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16);
    return { path: filePath, language, symbols, dependencies, hash };
  }

  /**
   * Extract function / class / variable / interface / type names.
   * Synchronous helper overload: pass content directly to avoid re-read.
   * MVP = regex; AST swap-in point marked below.
   */
  getSymbols(filePath: string): Symbol[];
  getSymbols(content: string, language: Language): Symbol[];
  getSymbols(filePathOrContent: string, language?: Language): Symbol[] {
    // --- AST swap-in point: replace regex block with tree-sitter / ts API ---
    const content = language === undefined ? '' : filePathOrContent;
    const lang = language ?? this.detectLanguage(filePathOrContent);
    const src = language === undefined ? '' : content;
    if (language === undefined) {
      // overload: file path given — caller should pre-read; here we cannot
      // do sync IO cleanly, so return [] and rely on indexFile path instead.
      return [];
    }
    return this.extractSymbols(src, lang);
  }

  /**
   * Extract import / require / from / include statements as module refs.
   */
  getDependencies(filePath: string): string[];
  getDependencies(content: string, language: Language): string[];
  getDependencies(filePathOrContent: string, language?: Language): string[] {
    if (language === undefined) return [];
    return this.extractDeps(filePathOrContent, language);
  }

  // -------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------

  private detectLanguage(filePath: string): Language {
    const ext = extname(filePath).toLowerCase();
    if (ext === '.ts' || ext === '.tsx') return 'typescript';
    if (ext === '.js' || ext === '.jsx' || ext === '.mjs' || ext === '.cjs') return 'javascript';
    if (ext === '.py') return 'python';
    if (ext === '.json') return 'json';
    return 'unknown';
  }

  private extractSymbols(src: string, lang: Language): Symbol[] {
    const symbols: Symbol[] = [];
    const push = (m: RegExpExecArray, type: SymbolType): void => {
      const name = m[1];
      if (!name) return;
      const line = this.lineOf(src, m.index ?? 0);
      symbols.push({ name, type, line });
    };

    if (lang === 'typescript' || lang === 'javascript') {
      // export function foo / function foo / async function foo
      const fnRe = /(?:export\s+)?(?:async\s+)?function\s+\*?\s*([A-Za-z_$][\w$]*)/g;
      // export class Foo / class Foo
      const clsRe = /(?:export\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g;
      // interface Foo / type Foo =
      const ifRe = /(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/g;
      const tyRe = /(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*=/g;
      // const/let/var foo  (named exports incl. arrow fns)
      const varRe = /(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
      for (let m = fnRe.exec(src); m; m = fnRe.exec(src)) push(m, 'function');
      for (let m = clsRe.exec(src); m; m = clsRe.exec(src)) push(m, 'class');
      for (let m = ifRe.exec(src); m; m = ifRe.exec(src)) push(m, 'interface');
      for (let m = tyRe.exec(src); m; m = tyRe.exec(src)) push(m, 'type');
      for (let m = varRe.exec(src); m; m = varRe.exec(src)) push(m, 'variable');
    } else if (lang === 'python') {
      const defRe = /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)/gm;
      const clsRe = /^\s*class\s+([A-Za-z_][\w]*)/gm;
      for (let m = defRe.exec(src); m; m = defRe.exec(src)) push(m, 'function');
      for (let m = clsRe.exec(src); m; m = clsRe.exec(src)) push(m, 'class');
    }
    // json / unknown: no symbols
    return symbols;
  }

  private extractDeps(src: string, lang: Language): string[] {
    const deps = new Set<string>();
    if (lang === 'typescript' || lang === 'javascript') {
      // import ... from 'mod'  /  import 'mod'
      const imRe = /import\s+(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
      // const x = require('mod')
      const reqRe = /require\(\s*['"]([^'"]+)['"]\s*\)/g;
      for (let m = imRe.exec(src); m; m = imRe.exec(src)) deps.add(m[1]);
      for (let m = reqRe.exec(src); m; m = reqRe.exec(src)) deps.add(m[1]);
    } else if (lang === 'python') {
      const impRe = /^\s*import\s+([A-Za-z_][\w.]*)/gm;
      const fromRe = /^\s*from\s+([A-Za-z_][\w.]*)\s+import/gm;
      for (let m = impRe.exec(src); m; m = impRe.exec(src)) deps.add(m[1]);
      for (let m = fromRe.exec(src); m; m = fromRe.exec(src)) deps.add(m[1]);
    }
    return Array.from(deps);
  }

  /** 1-based line number for a character offset. */
  private lineOf(src: string, offset: number): number {
    let line = 1;
    for (let i = 0; i < offset && i < src.length; i++) {
      if (src.charCodeAt(i) === 10) line++;
    }
    return line;
  }

  /** Recursive directory walk yielding absolute file paths. */
  private async walk(dirPath: string, acc: string[] = []): Promise<string[]> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await readdir(dirPath, { withFileTypes: true });
    } catch {
      return acc;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && SKIP_DIRS.has(entry.name)) continue;
      const full = join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await this.walk(full, acc);
      } else if (entry.isFile() && SUPPORTED_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
        acc.push(full);
      }
    }
    return acc;
  }
}

// Convenience: build a stable relative path key (posix-style) for storage.
export function toRelativeKey(absPath: string, root: string): string {
  return relative(root, absPath).split(sep).join('/');
}
