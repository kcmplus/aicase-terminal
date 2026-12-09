import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { TauriEvent } from '@tauri-apps/api/event';
import type { Language } from './domain';

export type CheckoutWindow = {
  open(url: string, page: 'design' | 'orders', language: Language): Promise<void>;
  dispose(): void;
};

const label = 'popomo-customer';
const sessionDurationMs = 20 * 60_000;

export function kioskShopUrl(source: string, page: 'design' | 'orders') {
  const url = new URL(source);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('invalid-customer-site');
  url.searchParams.set('screen', 'kiosk');
  url.hash = page === 'design' ? 'choose?step=model&source=photo' : 'orders';
  return url.href;
}

export function createCheckoutWindow(onClosed: () => void): CheckoutWindow {
  let active: WebviewWindow | null = null;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  function forget(window: WebviewWindow) {
    if (active !== window) return;
    clearTimeout(timeout);
    active = null;
    if (!disposed) onClosed();
  }

  function close(window: WebviewWindow) {
    clearTimeout(timeout);
    void window.close().then(() => forget(window)).catch(() => {});
  }

  return {
    async open(source, page, language) {
      if (disposed || active) return;
      const url = kioskShopUrl(source, page);
      const window = new WebviewWindow(label, {
        url,
        title: language === 'zh-CN' ? 'POPOMO · 关闭此窗口返回设备看板' : 'POPOMO · Close this window to return to the station',
        parent: WebviewWindow.getCurrent(),
        maximized: true,
        alwaysOnTop: true,
        decorations: true,
        minimizable: false,
        maximizable: false,
        resizable: false,
        incognito: true,
        devtools: false,
      });
      active = window;
      try {
        await new Promise<void>((resolve, reject) => {
          void window.once('tauri://created', () => resolve()).catch(reject);
          void window.once('tauri://error', () => reject(Error('customer-window-unavailable'))).catch(reject);
        });
        if (disposed) {
          close(window);
          return;
        }
        await window.once(TauriEvent.WINDOW_DESTROYED, () => forget(window));
        if (disposed) close(window);
        else timeout = setTimeout(() => close(window), sessionDurationMs);
      } catch (error) {
        close(window);
        forget(window);
        throw error;
      }
    },

    dispose() {
      disposed = true;
      if (active) close(active);
    },
  };
}

