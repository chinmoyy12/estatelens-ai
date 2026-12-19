import { browser } from 'wxt/browser';

export interface BrowserCapabilities {
  hasContextMenus: boolean;
  hasCommands: boolean;
  hasActionApi: boolean;
  engineLabel: 'chromium-mv3' | 'firefox-webext' | 'unknown';
}

export function detectBrowserCapabilities(): BrowserCapabilities {
  try {
    const isFirefox =
      typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);
    return {
      hasContextMenus: Boolean(browser.contextMenus?.create),
      hasCommands: Boolean(browser.commands?.onCommand),
      hasActionApi: Boolean(
        browser.action || (browser as unknown as { browserAction?: unknown }).browserAction,
      ),
      engineLabel: isFirefox ? 'firefox-webext' : 'chromium-mv3',
    };
  } catch {
    return {
      hasContextMenus: false,
      hasCommands: false,
      hasActionApi: false,
      engineLabel: 'unknown',
    };
  }
}

export function getExtensionApi() {
  return browser;
}
