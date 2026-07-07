/**
 * VibeOrchestrator — Electron main process entry
 *
 * 3-window layout（对应 PLAN.md 7 layer 嘅核心三块）：
 *   - Planning chat     → Planning Layer（plan + inject）
 *   - Monitor dashboard → Dispatch + Monitor（实时 status / log）
 *   - Guardrail panel   → Guardrail Layer（quality gate / security）
 *
 * 参考 concept：~/orca/src/main/index.ts（Electron multi-window + IPC + subprocess）
 * 唔照抄：Orca main = 60+ imports、上千行。呢度 MVP ~100 行，net pattern。
 *
 * Week 1.2 task：shell + window + IPC + subprocess placeholder。
 * 后续 Week 接 MCP server / codegraph / backend dispatch。
 */

import { app, BrowserWindow, ipcMain, BrowserWindowConstructorOptions } from 'electron';
import { spawn, ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import { join } from 'node:path';

// ─── Window registry ──────────────────────────────────────────────
// window id → BrowserWindow。multi-window management 嘅 single source。
const windows = new Map<string, BrowserWindow>();

/** 3 个 window 嘅 config（id / title / 预设尺寸） */
interface WindowSpec {
  id: string;
  title: string;
  width: number;
  height: number;
  x?: number; // 默认 cascade offset，唔指定就自动
  y?: number;
}

const WINDOW_SPECS: WindowSpec[] = [
  { id: 'planning',  title: 'VibeOrchestrator — Planning',  width: 480, height: 720, x: 0,   y: 0 },
  { id: 'monitor',   title: 'VibeOrchestrator — Monitor',   width: 800, height: 720, x: 480, y: 0 },
  { id: 'guardrail', title: 'VibeOrchestrator — Guardrail', width: 480, height: 360, x: 0,   y: 720 },
];

/** 起一个 window。renderer HTML 而家未有 → loadUrl 占位（Week 1.3 接 React）。 */
function createWindow(spec: WindowSpec): BrowserWindow {
  const opts: BrowserWindowConstructorOptions = {
    width: spec.width,
    height: spec.height,
    x: spec.x,
    y: spec.y,
    title: spec.title,
    show: false, // ready-to-show 先弹出，避免白屏闪
    webPreferences: {
      // preload Week 1.3 加（contextBridge 暴露 IPC畀 renderer）。
      // nodeIntegration: false + contextIsolation: true = 安全 default。
      contextIsolation: true,
      nodeIntegration: false,
    },
  };

  const win = new BrowserWindow(opts);

  // MVP 占位 HTML（inline data URL，唔靠外部 file，Week 1.3 换 React renderer）。
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(
    `<html><body style="font-family:system-ui;background:#0d1117;color:#c9d1d9;padding:24px">
       <h2>${spec.title}</h2>
       <p>window id: <code>${spec.id}</code></p>
       <p><em>renderer 待接（Week 1.3 React）</em></p>
     </body></html>`
  )}`);

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => windows.delete(spec.id));

  windows.set(spec.id, win);
  return win;
}

/** 起晒 3 个 window（app ready 时 call） */
function createAllWindows(): void {
  for (const spec of WINDOW_SPECS) {
    if (!windows.has(spec.id)) createWindow(spec);
  }
}

// ─── Subprocess placeholder ───────────────────────────────────────
// 后续 dispatch backend（Claude Code / Codex / OpenClaw）用。
// MVP 净系 placeholder，证明 spawn channel 通。
const backendProcesses = new Map<string, ChildProcessByStdio<null, Readable, Readable>>();

function spawnBackend(id: string, command: string, args: string[]): ChildProcessByStdio<null, Readable, Readable> {
  const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  backendProcesses.set(id, proc);
  // log placeholder — Week 3 接 WebSocket stream 畀 monitor window。
  proc.stdout.on('data', (d) => console.log(`[${id}] ${d.toString().trimEnd()}`));
  proc.stderr.on('data', (d) => console.error(`[${id}] ${d.toString().trimEnd()}`));
  proc.on('exit', (code) => { console.log(`[${id}] exited code=${code}`); backendProcesses.delete(id); });
  return proc;
}

// ─── IPC handlers ─────────────────────────────────────────────────
// renderer → main 嘅 window management + subprocess control。

ipcMain.handle('window:create',  (_e, id: string) => {
  const spec = WINDOW_SPECS.find((s) => s.id === id);
  if (!spec) return { ok: false, error: `unknown window id: ${id}` };
  if (!windows.has(id)) createWindow(spec);
  return { ok: true, id };
});

ipcMain.handle('window:close', (_e, id: string) => {
  windows.get(id)?.close();
  return { ok: true, id };
});

ipcMain.handle('window:resize', (_e, id: string, width: number, height: number) => {
  const win = windows.get(id);
  if (!win) return { ok: false, error: `window not found: ${id}` };
  win.setSize(width, height);
  return { ok: true, id, width, height };
});

// preload.ts send `{ backend, args }`（single object）→ handler signature 要 match。
// 之前系 `(id, command, args)` = mismatch，而家改成收 payload object。
ipcMain.handle('backend:spawn', (_e, payload: { backend: string; args: string[] }) => {
  try {
    spawnBackend(payload.backend, payload.backend, payload.args);
    return { ok: true, id: payload.backend };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
});

ipcMain.handle('backend:kill', (_e, id: string) => {
  backendProcesses.get(id)?.kill();
  return { ok: true, id };
});

// ─── App lifecycle ────────────────────────────────────────────────

app.whenReady().then(() => {
  createAllWindows();

  // macOS: click dock icon 而冇 window 时 reopening。
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createAllWindows();
  });
});

// 非 macOS：所有 window close = quit（macOS 惯例系留 process）。
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 清理：exit 前杀晒所有 backend subprocess，避免孤儿 process。
app.on('before-quit', () => {
  for (const proc of backendProcesses.values()) proc.kill();
  backendProcesses.clear();
});
