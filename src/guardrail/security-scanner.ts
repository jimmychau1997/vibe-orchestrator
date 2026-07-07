/**
 * guardrail/security-scanner.ts — VibeOrchestrator AST-style security scanner
 *
 * Pattern adapted from Huntr_Bounty VulnerabilityScanner（Python ast.NodeVisitor）。
 * TypeScript 无 ast walker → regex-based MVP（zero new deps）。
 *
 * dangerous_calls dict + visit_Call → DANGEROUS_PATTERNS + 逐行 scan。
 * CWE classification + 4 级 severity（CRITICAL/HIGH/MEDIUM/LOW）。
 *
 * 设计：scanFile + scanDirectory + DANGEROUS_PATTERNS，~150 行 ponytail MVP。
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

// ─── Types ───────────────────────────────────────────────────────

/** 单条 security finding（match Huntr shape: file/line/function/vulnerability_type/risk）。 */
export interface SecurityFinding {
  file: string;
  line: number;
  pattern: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  cwe: string;
  snippet: string;
}

// ─── DANGEROUS_PATTERNS ──────────────────────────────────────────

/**
 * 危险 pattern → CWE 分类。值格式: "CWE-XXX: 描述"。
 * Severity 由 classifySeverity() 决定（唔喺 dict，保持 single source of truth）。
 *
 * 覆盖（参考 ai_pwn_analyzer.py dangerous_calls）：
 * - eval / exec                  → CWE-94 Code Injection
 * - os.system / subprocess.*     → CWE-78 OS Command Injection
 * - pickle.loads / torch.load    → CWE-502 Insecure Deserialization
 * - yaml.load                    → CWE-502（需 Loader 缺省，MEDIUM）
 * - SQL 字符串拼接               → CWE-89 SQL Injection
 * - hardcoded secrets            → CWE-798 Hardcoded Credentials
 */
export const DANGEROUS_PATTERNS: Record<string, string> = {
  // CWE-94 Code Injection — eval/exec 直接执行任意代码
  '\\beval\\s*\\(': 'CWE-94: Code Injection (eval)',
  '\\bexec\\s*\\(': 'CWE-94: Code Injection (exec)',

  // CWE-78 OS Command Injection — shell 执行
  '\\bos\\.system\\s*\\(': 'CWE-78: OS Command Injection (os.system)',
  '\\bsubprocess\\.(Popen|run|call|check_output|check_call)\\s*\\(': 'CWE-78: OS Command Injection (subprocess)',
  '\\bchild_process\\.exec(?:Sync)?\\s*\\(': 'CWE-78: OS Command Injection (child_process)',

  // CWE-502 Insecure Deserialization — 反序列化任意对象
  '\\bpickle\\.loads?\\s*\\(': 'CWE-502: Insecure Deserialization (pickle)',
  '\\btorch\\.load\\s*\\(': 'CWE-502: Insecure Deserialization (torch.load)',
  '\\bjoblib\\.load\\s*\\(': 'CWE-502: Insecure Deserialization (joblib)',
  '\\byaml\\.load\\s*\\(': 'CWE-502: Insecure Deserialization (yaml.load)',

  // CWE-89 SQL Injection — 字符串拼接入 query（粗筛：query/execute + 引号拼接）
  "(query|execute|executemany)\\s*\\(\\s*[\\\"'`].*(\\+|\\$\\{|%s|\\bf\\b)": 'CWE-89: SQL Injection (string concat)',

  // CWE-798 Hardcoded Credentials — API key / token / password 字面量
  '(?:api[_-]?key|secret|token|password|passwd|pwd)\\s*[:=]\\s*["\'`][A-Za-z0-9_\\-]{16,}["\'`]': 'CWE-798: Hardcoded Credentials',
  'sk-[A-Za-z0-9]{20,}': 'CWE-798: Hardcoded OpenAI API Key',
  'AKIA[0-9A-Z]{16}': 'CWE-798: Hardcoded AWS Access Key',
};

// ─── SecurityScanner ─────────────────────────────────────────────

/**
 * SecurityScanner — 逐行 regex scan，模拟 ast.NodeVisitor.visit_Call。
 *
 * 用法：
 *   const findings = new SecurityScanner().scanFile('src/foo.ts');
 *   const all = new SecurityScanner().scanDirectory('src/');
 */
export class SecurityScanner {
  /** 预编译 patterns：[regex, cwe label]。 */
  private readonly compiled: Array<{ re: RegExp; label: string }>;

  constructor() {
    this.compiled = Object.entries(DANGEROUS_PATTERNS).map(([pat, label]) => ({
      re: new RegExp(pat, 'i'),
      label,
    }));
  }

  /** 由 CWE label 推 severity（single source of truth，唔喺 dict 值）。 */
  private classifySeverity(label: string): SecurityFinding['severity'] {
    if (label.includes('CWE-94') || label.includes('CWE-502')) return 'CRITICAL';
    if (label.includes('CWE-78')) return 'HIGH';
    if (label.includes('CWE-89')) return 'MEDIUM';
    return 'LOW'; // CWE-798 hardcoded secrets
  }

  /** Scan 单个文件：逐行 match 所有 patterns，return findings。 */
  scanFile(filePath: string): SecurityFinding[] {
    let content: string;
    try {
      content = readFileSync(filePath, 'utf8');
    } catch {
      return []; // 读唔到（权限/唔存在）→ 跳过，唔抛
    }

    const lines = content.split('\n');
    const findings: SecurityFinding[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // 跳过注释行（避免 false positive 标喺 docstring/注释）
      const trimmed = line.trim();
      if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('*')) continue;

      for (const { re, label } of this.compiled) {
        if (re.test(line)) {
          findings.push({
            file: filePath,
            line: i + 1,
            pattern: label,
            severity: this.classifySeverity(label),
            cwe: label.split(':')[0],
            snippet: trimmed.length > 120 ? trimmed.slice(0, 120) + '…' : trimmed,
          });
          break; // 同一行唔重复报（一个 finding 够）
        }
      }
    }
    return findings;
  }

  /** Walk 目录递归，scan 所有 .ts/.js/.py 文件。 */
  scanDirectory(dir: string): SecurityFinding[] {
    const findings: SecurityFinding[] = [];
    const stack: string[] = [dir];

    while (stack.length > 0) {
      const cur = stack.pop()!;
      let entries: string[];
      try {
        entries = readdirSync(cur);
      } catch {
        continue;
      }
      for (const name of entries) {
        const full = join(cur, name);
        let st;
        try {
          st = statSync(full);
        } catch {
          continue;
        }
        if (st.isDirectory()) {
          // 跳过 node_modules / dist / .git（噪音 + 体积）
          if (name === 'node_modules' || name === 'dist' || name === '.git') continue;
          stack.push(full);
        } else if (st.isFile()) {
          const ext = extname(name);
          if (ext === '.ts' || ext === '.js' || ext === '.py') {
            findings.push(...this.scanFile(full));
          }
        }
      }
    }
    return findings;
  }
}
