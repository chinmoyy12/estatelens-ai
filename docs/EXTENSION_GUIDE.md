# EstateLens AI — Browser Extension Installation & Packaging Guide

## Supported Targets & Build Outputs
- **Google Chrome / Brave / Opera / Vivaldi (Chromium MV3):** `apps/extension/.output/chrome-mv3`
- **Microsoft Edge (Chromium MV3):** `apps/extension/.output/edge-mv3`
- **Mozilla Firefox (WebExtension):** `apps/extension/.output/firefox-mv2`

## Build Commands
```bash
pnpm --filter @estatelens/extension build          # Chrome / Brave / Opera / Vivaldi
pnpm --filter @estatelens/extension build:edge     # Microsoft Edge
pnpm --filter @estatelens/extension build:firefox  # Mozilla Firefox
pnpm --filter @estatelens/extension zip            # Distributable .zip packages
```

## Developer-Mode Installation
### Chrome / Brave / Opera / Vivaldi
1. Open `chrome://extensions` (or `brave://extensions`, `opera://extensions`, `vivaldi://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/chrome-mv3`.

### Microsoft Edge
1. Open `edge://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `apps/extension/.output/edge-mv3`.

### Mozilla Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and select `apps/extension/.output/firefox-mv2/manifest.json`.

### Apple Safari (macOS + Xcode Required)
Safari extensions require Xcode on macOS to wrap and code-sign the WebExtension bundle:
1. Build the WebExtension target on macOS: `pnpm --filter @estatelens/extension build`
2. Convert into an Xcode Safari Web Extension wrapper:
   ```bash
   xcrun safari-web-extension-converter apps/extension/.output/chrome-mv3 \
     --project-location ./apps/extension/safari-wrapper \
     --app-name "EstateLens AI" \
     --bundle-identifier com.estatelens.ai.safari
   ```
3. Open the generated `.xcodeproj` in Xcode, select your Apple Developer Signing Team, build & sign for macOS/iOS distribution, and enable the extension in Safari → Settings → Extensions.
