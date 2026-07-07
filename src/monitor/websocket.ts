/**
 * monitor/websocket.ts — VibeOrchestrator Monitor WebSocket broadcast
 *
 * main process subprocess（Claude Code / Codex）stdout/stderr/exit
 * → WebSocket bridge → monitor renderer window 实时 status。
 *
 * 设计参考：PLAN.md Monitor dashboard（real-time status of backend execution）。
 * 唔照抄：净系 MVP，一只 WebSocketServer + broadcast + attachToProcess，~110 行。
 */

import { WebSocketServer, type WebSocket } from 'ws';
import type { ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';

// ─── Types ───────────────────────────────────────────────────────

/** 任何 broadcast 出去嘅 message = { event, data, timestamp }。 */
export interface MonitorMessage {
  event: string;
  data: unknown;
  timestamp: number;
}

/** attachToProcess 接受嘅 backend subprocess shape（match main.ts spawnBackend output）。 */
type BackendProcess = ChildProcessByStdio<null, Readable, Readable>;

// ─── MonitorServer ───────────────────────────────────────────────

/**
 * MonitorServer — main process 起 WebSocketServer，
 * broadcast backend 执行 status 畀所有 connected renderer（monitor window）。
 */
export class MonitorServer {
  private readonly wss: WebSocketServer;
  private readonly clients = new Set<WebSocket>();

  constructor(port: number) {
    this.wss = new WebSocketServer({ port });
    this.wss.on('connection', (ws: WebSocket) => {
      this.clients.add(ws);
      ws.on('close', () => this.clients.delete(ws));
      ws.on('error', () => this.clients.delete(ws));
    });
  }

  /**
   * broadcast — 发 JSON {event, data, timestamp} 畀所有 connected client。
   * 死 socket（readyState !== OPEN）跳过 + 清走，避免 leak。
   */
  broadcast(event: string, data: unknown): void {
    const msg: MonitorMessage = { event, data, timestamp: Date.now() };
    const payload = JSON.stringify(msg);
    for (const ws of this.clients) {
      if (ws.readyState === ws.OPEN) {
        ws.send(payload);
      } else {
        this.clients.delete(ws);
      }
    }
  }

  /**
   * attachToProcess — listen backend subprocess stdout/stderr/exit，
   * 转 broadcast event：
   *   - stdout → `backend:output` { backend, line }
   *   - stderr → `backend:error`  { backend, line }
   *   - exit   → `backend:exit`   { backend, code }
   */
  attachToProcess(proc: BackendProcess, backendName: string): void {
    proc.stdout.setEncoding('utf8');
    proc.stderr.setEncoding('utf8');

    proc.stdout.on('data', (chunk: string) => {
      const line = chunk.trimEnd();
      if (line.length > 0) this.broadcast('backend:output', { backend: backendName, line });
    });
    proc.stderr.on('data', (chunk: string) => {
      const line = chunk.trimEnd();
      if (line.length > 0) this.broadcast('backend:error', { backend: backendName, line });
    });
    proc.on('exit', (code: number | null) => {
      this.broadcast('backend:exit', { backend: backendName, code });
    });
  }

  /** close — 关 server + 清 client set（app quit 时 call）。 */
  close(): void {
    for (const ws of this.clients) {
      try { ws.close(); } catch { /* ignore */ }
    }
    this.clients.clear();
    this.wss.close();
  }
}
