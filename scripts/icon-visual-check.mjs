#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const playwrightModule = process.env.CUBIX_PLAYWRIGHT_PATH || 'playwright';
const chromiumExecutable = process.env.CUBIX_CHROMIUM_PATH;
const baseUrl = process.env.CUBIX_HARNESS_URL || 'http://127.0.0.1:4173/mobile-icon-visual-harness.html';
const outputDir = process.env.CUBIX_VISUAL_OUTPUT || path.resolve('artifacts/icon-visual-harness');
const viewports = [
  [320, 568], [360, 640], [360, 800], [375, 812], [390, 844], [412, 915], [430, 932],
  [800, 360], [844, 390], [915, 412], [1366, 768], [1920, 1080]
];
const dprValues = (process.env.CUBIX_DPRS || '1,1.25,1.5,2,2.5,2.625,3,3.5')
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isFinite(value) && value > 0);
const dprProbeViewports = [
  [390, 844],
  [800, 360]
];
const cases = [
  ...viewports.map(([width, height]) => ({ width, height, dpr: 1 })),
  ...dprProbeViewports.flatMap(([width, height]) => dprValues
    .filter((dpr) => dpr !== 1)
    .map((dpr) => ({ width, height, dpr })))
];

if (!chromiumExecutable) {
  throw new Error('Set CUBIX_CHROMIUM_PATH to a Chromium executable, for example /tmp/chromium.');
}

const { chromium } = await import(playwrightModule);
await fs.mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromiumExecutable,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
});

const results = [];
try {
  for (const { width, height, dpr } of cases) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    page.on('pageerror', (error) => pageErrors.push(String(error)));
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForTimeout(150);
    const report = await page.evaluate(() => window.__cubixHarnessDiagnose());
    const dprLabel = String(dpr).replace('.', '_');
    const screenshotName = dpr === 1
      ? `harness-${width}x${height}.png`
      : `harness-${width}x${height}-dpr${dprLabel}.png`;
    await page.screenshot({ path: path.join(outputDir, screenshotName), fullPage: true });
    results.push({
      viewport: `${width}x${height}`,
      deviceScaleFactor: dpr,
      observedDevicePixelRatio: report.devicePixelRatio ?? null,
      screenshot: screenshotName,
      centerErrorMaxX: Math.max(0, ...(report.icons || []).map((item) => Number(item.centerErrorX || 0))),
      centerErrorMaxY: Math.max(0, ...(report.icons || []).map((item) => Number(item.centerErrorY || 0))),
      interactiveOverlapCount: report.interactiveOverlaps?.length ?? null,
      interactiveOverlapSamples: (report.interactiveOverlaps || []).slice(0, 5),
      editorControlElementsAtPoint: report.editorControlElementsAtPoint || [],
      consoleErrors,
      pageErrors
    });
    await page.close();
  }
} finally {
  await browser.close();
}

await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify({ baseUrl, chromiumExecutable, results }, null, 2)}\n`);
console.log(JSON.stringify({ outputDir, results }, null, 2));
