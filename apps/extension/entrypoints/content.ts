import { defineContentScript } from 'wxt/sandbox';
import { extractListingFromDocument } from '../src/lib/extractor';
import { getExtensionApi } from '../src/lib/browserAdapter';
import { loadExtensionSettings } from '../src/lib/storage';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  async main() {
    const api = getExtensionApi();

    api.runtime.onMessage.addListener((message: unknown) => {
      if (
        message &&
        typeof message === 'object' &&
        (message as { type?: string }).type === 'ESTATELENS_EXTRACT'
      ) {
        const extracted = extractListingFromDocument(document, window.location.href);
        return Promise.resolve({ ok: true, data: extracted });
      }
      return undefined;
    });

    const settings = await loadExtensionSettings();
    if (!settings.autoDetectListings) return;

    const preview = extractListingFromDocument(document, window.location.href);
    if (!preview.detected) return;

    // Render an unobtrusive floating pill in an isolated Shadow DOM
    if (document.getElementById('estatelens-floating-host')) return;
    const host = document.createElement('div');
    host.id = 'estatelens-floating-host';
    host.style.position = 'fixed';
    host.style.bottom = '20px';
    host.style.right = '20px';
    host.style.zIndex = '2147483647';

    const shadow = host.attachShadow({ mode: 'open' });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'EstateLens AI · Listing Detected';
    btn.style.cssText =
      'background:#102A43;color:#fff;border:1px solid #14B8A6;border-radius:999px;padding:8px 14px;font:600 12px/1.2 Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(15,23,42,0.25);';
    btn.title = 'Click the EstateLens AI extension icon in your toolbar to analyse this listing';
    btn.addEventListener('click', () => {
      btn.textContent = 'Open EstateLens icon in toolbar ↑';
      setTimeout(() => {
        btn.textContent = 'EstateLens AI · Listing Detected';
      }, 3000);
    });
    shadow.appendChild(btn);
    document.body?.appendChild(host);
  },
});
