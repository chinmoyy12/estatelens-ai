import { defineBackground } from 'wxt/sandbox';
import { detectBrowserCapabilities, getExtensionApi } from '../src/lib/browserAdapter';

export default defineBackground(() => {
  const caps = detectBrowserCapabilities();
  const api = getExtensionApi();

  if (caps.hasContextMenus) {
    api.runtime.onInstalled.addListener(() => {
      try {
        api.contextMenus.create({
          id: 'estatelens-analyse-page',
          title: 'Analyse Property with EstateLens AI',
          contexts: ['page'],
        });
      } catch {
        // Ignore duplicate context menu creation on reload
      }
    });

    api.contextMenus.onClicked.addListener((info) => {
      if (info.menuItemId === 'estatelens-analyse-page') {
        try {
          (api.action || (api as unknown as { browserAction?: { openPopup?: () => void } }).browserAction)?.openPopup?.();
        } catch {
          // Popup open requires active user gesture on some platforms
        }
      }
    });
  }

  if (caps.hasCommands) {
    api.commands.onCommand.addListener((command: string) => {
      if (command === 'analyse-listing') {
        try {
          (api.action || (api as unknown as { browserAction?: { openPopup?: () => void } }).browserAction)?.openPopup?.();
        } catch {
          // Ignore if unsupported
        }
      }
    });
  }
});
