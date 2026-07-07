/**
 * preload.ts — Electron preload script (VibeOrchestrator)
 *
 * contextBridge.exposeInMainWorld('vibe', ...) 暴露安全 IPC API 畀 renderer。
 * 配合 main.ts webPreferences: { contextIsolation: true, nodeIntegration: false }。
 *
 * Renderer 净系睇到 'vibe' 全局对象，唔直接接触 ipcRenderer / Node — 安全 default。
 * main.ts 已经注册咗对应嘅 ipcMain.handle（window:create / window:close / backend:spawn）。
 */

import { contextBridge, ipcRenderer } from 'electron';

// IPC channel 名同 main.ts ipcMain.handle 注册嘅一致。
const Channels = {
  WINDOW_CREATE: 'window:create',
  WINDOW_CLOSE: 'window:close',
  BACKEND_SPAWN: 'backend:spawn',
  BACKEND_OUTPUT: 'backend:output',
} as const;

/**
 * 暴露畀 renderer 嘅安全 API。
 * 命名同 task spec 一致：createWindow / closeWindow / spawnBackend / onBackendOutput。
 */
const api = {
  /** 起一个 window（id: planning / monitor / guardrail）。 */
  createWindow(type: string): Promise<{ ok: boolean; id?: string }> {
    return ipcRenderer.invoke(Channels.WINDOW_CREATE, type);
  },

  /** 关一个 window。 */
  closeWindow(id: string): Promise<void> {
    return ipcRenderer.invoke(Channels.WINDOW_CLOSE, id);
  },

  /** 起 backend subprocess（id + command + args）。返回 spawn 结果。 */
  spawnBackend(
    backend: string,
    args: string[],
  ): Promise<{ ok: boolean; pid?: number }> {
    return ipcRenderer.invoke(Channels.BACKEND_SPAWN, { backend, args });
  },

  /** 监听 backend stdout/stderr output（main 经 webContents.send 推 stream）。 */
  onBackendOutput(callback: (data: string) => void): void {
    // 只传 data 字段畀 callback，唔暴露完整 IpcRendererEvent。
    const listener = (_event: Electron.IpcRendererEvent, data: string): void =>
      callback(data);
    ipcRenderer.on(Channels.BACKEND_OUTPUT, listener);
  },
};

// expose 全局 window.vibe — contextIsolation 下 renderer 唯一可触及嘅 surface。
contextBridge.exposeInMainWorld('vibe', api);

export type VibeApi = typeof api;
