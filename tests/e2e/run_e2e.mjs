import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const WEB_URL = 'http://127.0.0.1:5173';
const API_HEALTH_URL = 'http://127.0.0.1:8000/health';
const EXT_DIR = path.resolve('apps/extension/.output/chrome-mv3');
const FIXTURE_HTML = readFileSync(path.resolve('tests/e2e/fixture-listing.html'), 'utf-8');

async function startFixtureServer() {
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(FIXTURE_HTML);
  });
  await new Promise((resolve) => server.listen(4179, '127.0.0.1', resolve));
  return server;
}

async function waitForUrl(url, label, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${label} (${url}) did not become ready within ${timeoutMs}ms`);
}

async function run() {
  const pythonExe = path.resolve('.venv/Scripts/python.exe');
  const viteBin = path.resolve('apps/web/node_modules/vite/bin/vite.js');

  const apiProc = spawn(pythonExe, ['-m', 'uvicorn', 'apps.api.app.main:app', '--host', '127.0.0.1', '--port', '8000'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProc.stderr.on('data', (d) => {
    const s = d.toString();
    if (s.toLowerCase().includes('error')) console.error('[api-err]', s.trim());
  });

  const webProc = spawn(process.execPath, [viteBin, 'preview', '--port', '5173', '--host', '127.0.0.1', '--strictPort'], {
    cwd: path.resolve('apps/web'),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  webProc.stderr.on('data', (d) => {
    const s = d.toString();
    if (s.toLowerCase().includes('error')) console.error('[web-err]', s.trim());
  });

  const fixtureServer = await startFixtureServer();
  const userDataDir = mkdtempSync(path.join(tmpdir(), 'estatelens-chrome-'));
  const consoleErrors = [];
  const failedRequests = [];
  let context;

  try {
    await waitForUrl(API_HEALTH_URL, 'FastAPI Backend');
    await waitForUrl(WEB_URL, 'Vite Web Preview');
    console.log('[e2e] Backend and Web preview servers are live');

    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      headless: true,
      args: [
        `--disable-extensions-except=${EXT_DIR}`,
        `--load-extension=${EXT_DIR}`,
        '--no-sandbox',
      ],
    });

    // 1. Verify Chrome Extension Service Worker installed and registered
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
    const extId = new URL(sw.url()).host;
    console.log(`[e2e] Extension loaded in Chrome! ID=${extId}`);

    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 500) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    // 1b. Verify Public Guest Access + 1-Click Demo Checking Account + Real-Time Sync
    await page.goto(`${WEB_URL}/auth`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=guest@estatelens.ai', { timeout: 10000 });
    await page.getByRole('button', { name: /Continue as Guest/i }).click();
    await page.waitForURL(`${WEB_URL}/`, { timeout: 15000 });
    await page.waitForSelector('text=Public', { timeout: 10000 });
    await page.locator('aside button[title="Sign out"]').click();
    await page.waitForURL(`${WEB_URL}/auth`, { timeout: 10000 });
    await page.getByRole('button', { name: /1-Click Demo Sign In/i }).click();
    await page.waitForURL(`${WEB_URL}/`, { timeout: 15000 });
    await page.waitForSelector('text=Real-Time Sync', { timeout: 15000 });
    await page.getByRole('link', { name: 'Saved Properties', exact: true }).click();
    await page.waitForSelector('text=Upper East Side 2BR Benchmark', { timeout: 10000 });
    await page.locator('aside button[title="Sign out"]').click();
    await page.waitForURL(`${WEB_URL}/auth`, { timeout: 10000 });
    console.log('[e2e] Guest Login (guest@estatelens.ai) + Demo Account + Real-Time Sync verified');

    // 2. Journey 1: Register -> Login -> Dashboard -> Predict -> Save -> History
    const testEmail = `e2e_${Date.now()}@estatelens.dev`;
    await page.goto(`${WEB_URL}/auth`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Create Account' }).click();
    await page.getByPlaceholder('Alex Mercer').fill('E2E Verifier');
    await page.getByPlaceholder('alex@example.com').fill(testEmail);
    await page.getByPlaceholder('Minimum 8 characters').fill('TestPass123!');
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(`${WEB_URL}/`, { timeout: 15000 });
    await page.waitForSelector('text=Verified Records', { timeout: 15000 });
    console.log('[e2e] Journey 1a: Register & Overview Dashboard passed');

    // Run Axe Accessibility check on Overview
    const axeResults = await new AxeBuilder({ page }).disableRules(['color-contrast']).analyze();
    const seriousViolations = axeResults.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
    assert.equal(seriousViolations.length, 0, `Critical/serious a11y violations: ${JSON.stringify(seriousViolations)}`);
    console.log(`[e2e] Accessibility check passed (${axeResults.violations.length} minor/moderate, 0 critical/serious)`);

    // Navigate to Predictor & run valuation
    await page.getByRole('link', { name: 'AI Valuation', exact: true }).click();
    await page.getByRole('button', { name: /Singapore 4-Room HDB/i }).click();
    await page.getByRole('button', { name: /Predict Property Value/i }).click();
    await page.waitForSelector('text=Explainable AI Drivers', { timeout: 15000 });
    await page.waitForSelector('text=Comparable Verified Transactions', { timeout: 10000 });
    await page.getByRole('button', { name: /Save Property/i }).click();
    await page.waitForSelector('button:has-text("Saved")', { timeout: 10000 });
    console.log('[e2e] Journey 1b: Prediction + SHAP + Comparables + Save passed');

    // Check Saved & History
    await page.getByRole('link', { name: 'Saved Properties' }).click();
    await page.waitForSelector('text=Tampines', { timeout: 10000 });
    await page.getByRole('link', { name: 'Prediction History' }).click();
    await page.waitForSelector('text=Tampines', { timeout: 10000 });
    console.log('[e2e] Journey 1c: Saved Properties & History sync passed');

    // 3. Journey 3: Property Comparison
    await page.getByRole('link', { name: 'Property Comparison', exact: true }).click();
    await page.getByRole('button', { name: /Run Side-by-Side Comparison/i }).click();
    await page.waitForSelector('text=Comparison Matrix', { timeout: 15000 });
    console.log('[e2e] Journey 3: Compare Properties passed');

    // 4. Journey 4: Market Intelligence
    await page.getByRole('link', { name: 'Market Intelligence', exact: true }).click();
    await page.waitForSelector('text=Locality Benchmarks', { timeout: 15000 });
    await page.getByLabel('Filter by city').selectOption('Singapore');
    await page.waitForSelector('td:has-text("Tampines")', { timeout: 10000 });
    await page.getByLabel('Filter by locality').selectOption('Tampines');
    console.log('[e2e] Journey 4: Market Intelligence filtering passed');

    // 5. Journey 5: Settings persistence across reload
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByLabel('Preferred Currency').selectOption('EUR');
    await page.getByRole('button', { name: /Save Preferences/i }).click();
    await page.waitForSelector('text=Preferences saved and synchronized', { timeout: 10000 });
    await page.reload({ waitUntil: 'networkidle' });
    const selectedCurr = await page.getByLabel('Preferred Currency').inputValue();
    assert.equal(selectedCurr, 'EUR');
    console.log('[e2e] Journey 5: Settings persistence passed');

    // 5b. Verify Explore, Model Intelligence, Data Observatory, and Next-Gen Modules render live data
    await page.getByRole('link', { name: 'Explore Properties', exact: true }).click();
    await page.waitForSelector('text=Explore Verified Property Records', { timeout: 10000 });
    await page.getByRole('link', { name: 'Model Intelligence', exact: true }).click();
    await page.waitForSelector('text=Full Model Leaderboard', { timeout: 10000 });
    await page.getByRole('link', { name: 'Data Observatory', exact: true }).click();
    await page.waitForSelector('text=5,000+ Verified Records Target', { timeout: 10000 });
    await page.getByRole('button', { name: /Verify Online Feeds & Sync FX/i }).click();
    await page.waitForSelector('text=Live Upstream Probe & Sync', { timeout: 25000 });
    await page.getByRole('link', { name: 'Computer Vision', exact: true }).click();
    await page.waitForSelector('text=Controlled Multimodal Modality Ablation', { timeout: 10000 });
    await page.getByRole('link', { name: 'Location & Climate', exact: true }).click();
    await page.waitForSelector('text=Geospatial Digital Twin', { timeout: 10000 });
    await page.getByRole('link', { name: 'Market Forecasts', exact: true }).click();
    await page.waitForSelector('text=Rolling-Origin Backtest', { timeout: 10000 });
    await page.getByRole('link', { name: 'Investment Lab', exact: true }).click();
    await page.waitForSelector('text=7-Scenario Stress Analysis', { timeout: 10000 });
    await page.getByRole('link', { name: 'Portfolio', exact: true }).click();
    await page.waitForSelector('text=Portfolio Intelligence', { timeout: 10000 });
    await page.getByRole('link', { name: 'Estate Copilot', exact: true }).click();
    await page.getByRole('button', { name: /What would happen if monthly rental income/i }).click();
    await page.waitForSelector('text=run_investment_scenario', { timeout: 15000 });
    await page.getByRole('link', { name: 'Documents & India', exact: true }).click();
    await page.waitForSelector('text=India Circle-Rate', { timeout: 10000 });
    await page.getByRole('link', { name: 'Research Lab', exact: true }).click();
    await page.waitForSelector('text=AVM Model Card', { timeout: 10000 });
    await page.getByRole('link', { name: 'Downloads & Contribute', exact: true }).click();
    await page.waitForSelector('text=Full Source Repository', { timeout: 10000 });
    console.log('[e2e] All Next-Gen Intelligence & Governance modules verified');

    // 6. Responsive Layout Checks (Desktop / Tablet / Mobile overflow check)
    for (const vp of [
      { name: 'desktop', width: 1440, height: 900 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${WEB_URL}/`, { waitUntil: 'networkidle' });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      assert.equal(overflow, false, `Horizontal overflow detected on ${vp.name} viewport`);
    }
    console.log('[e2e] Responsive desktop/tablet/mobile zero-overflow check passed');

    // 7. Journey 2: Real Chrome Extension Content Script + Popup Prediction & Sync
    const listingPage = await context.newPage();
    await listingPage.goto('http://127.0.0.1:4179/', { waitUntil: 'networkidle' });
    await listingPage.waitForSelector('#estatelens-floating-host', { timeout: 10000 });
    console.log('[e2e] Journey 2a: Extension content script detected Schema.org listing and rendered indicator');

    const popupPage = await context.newPage();
    await popupPage.goto(`chrome-extension://${extId}/popup.html`, { waitUntil: 'networkidle' });
    await popupPage.waitForSelector('text=EstateLens', { timeout: 10000 });

    // Pair extension account using the created test account
    await popupPage.locator('header button[title="Account"]').click();
    await popupPage.getByPlaceholder('Email').fill(testEmail);
    await popupPage.getByPlaceholder('Password').fill('TestPass123!');
    await popupPage.getByRole('button', { name: /Pair Account/i }).click();
    await popupPage.waitForSelector('text=Predict Property Value', { timeout: 10000 });

    // Run prediction directly from Extension Popup against shared FastAPI backend
    await popupPage.getByRole('button', { name: /Predict Property Value/i }).click();
    await popupPage.waitForSelector('text=Conformal Range', { timeout: 15000 });
    await popupPage.getByRole('button', { name: /^Save$/i }).click();
    await popupPage.waitForSelector('text=Saved', { timeout: 10000 });
    console.log('[e2e] Journey 2b: Extension popup paired, predicted via shared API, and saved property!');

    assert.equal(failedRequests.length, 0, `5xx API errors observed: ${failedRequests.join(', ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors observed: ${consoleErrors.join(' | ')}`);
    console.log('[e2e] ALL 5 E2E JOURNEYS + CHROME EXTENSION + A11Y + RESPONSIVE CHECKS PASSED!');
  } finally {
    if (context) await context.close();
    fixtureServer.close();
    for (const proc of [apiProc, webProc]) {
      if (proc.pid) {
        if (process.platform === 'win32') {
          spawn('taskkill', ['/F', '/T', '/PID', String(proc.pid)], { stdio: 'ignore' });
        } else {
          proc.kill('SIGTERM');
        }
      }
    }
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup warning on windows
    }
  }
}

run().catch((err) => {
  console.error('[e2e] FAILED:', err);
  process.exit(1);
});
