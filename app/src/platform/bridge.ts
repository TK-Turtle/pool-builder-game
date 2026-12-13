export interface PlatformInfo {
  runtime: 'electron' | 'web';
  platform: string;
  appVersion: string;
  userDataPath?: string;
}

export interface DesktopBridge {
  getInfo: () => Promise<PlatformInfo>;
  save: (payload: unknown) => Promise<{ ok: boolean; path?: string }>;
  load: () => Promise<unknown>;
  toggleFullscreen: () => Promise<boolean>;
  quit: () => Promise<void>;
}

declare global {
  interface Window {
    linkArenaDesktop?: DesktopBridge;
  }
}

const STORAGE_KEY = 'link_arena_3d_save_v1';

export const platformBridge = {
  isElectron(): boolean {
    return typeof window !== 'undefined' && Boolean(window.linkArenaDesktop);
  },

  async getInfo(): Promise<PlatformInfo> {
    if (window.linkArenaDesktop) {
      return window.linkArenaDesktop.getInfo();
    }
    return {
      runtime: 'web',
      platform: navigator.platform || 'browser',
      appVersion: '0.1.0-web',
    };
  },

  async save(payload: unknown): Promise<{ ok: boolean; path?: string }> {
    if (window.linkArenaDesktop) {
      return window.linkArenaDesktop.save(payload);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return { ok: true, path: 'localStorage' };
  },

  async load<T>(): Promise<T | null> {
    if (window.linkArenaDesktop) {
      return (await window.linkArenaDesktop.load()) as T | null;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },

  async toggleFullscreen(): Promise<boolean> {
    if (window.linkArenaDesktop) {
      return window.linkArenaDesktop.toggleFullscreen();
    }
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      return true;
    }
    await document.exitFullscreen();
    return false;
  },
};
