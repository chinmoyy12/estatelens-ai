import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  imports: false,
  manifest: ({ browser }) => ({
    name: 'EstateLens AI — Real Estate Valuation',
    short_name: 'EstateLens AI',
    description:
      'Analyse property listings with calibrated AI valuations, SHAP explanations, and verified comparables.',
    version: '1.0.0',
    permissions: ['activeTab', 'storage', 'contextMenus'],
    host_permissions: ['http://127.0.0.1:8000/*', 'http://localhost:8000/*'],
    commands: {
      'analyse-listing': {
        suggested_key: {
          default: 'Alt+Shift+E',
        },
        description: 'Open EstateLens AI valuation for the active listing',
      },
    },
    icons: {
      16: 'icon/16.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'estatelens-ai@estatelens.local',
              strict_min_version: '115.0',
            },
          },
        }
      : {}),
  }),
});
