#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';

const playwrightPath = process.env.CUBIX_PLAYWRIGHT_PATH || 'playwright';
const chromiumExecutable = process.env.CUBIX_CHROMIUM_PATH;
const baseUrl = process.env.CUBIX_INTEGRATION_URL || 'http://127.0.0.1:4173/mobile-integration-harness.html';
const outputDir = process.env.CUBIX_INTEGRATION_OUTPUT || path.resolve('artifacts/mobile-integration');
const viewportCases = [
  [320, 568, 1],
  [360, 640, 1],
  [360, 800, 1],
  [375, 812, 1],
  [390, 844, 1],
  [412, 915, 1],
  [430, 932, 1],
  [800, 360, 1],
  [844, 390, 1],
  [915, 412, 1],
  [390, 844, 2.625]
];

if (!chromiumExecutable) throw new Error('Set CUBIX_CHROMIUM_PATH to a Chromium executable.');

const { chromium } = await import(playwrightPath);
await fs.mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromiumExecutable,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
});

async function report(page) {
  return page.evaluate(() => {
    const target = window;
    if (typeof target.__cubixIntegrationDiagnose !== 'function') throw new Error('Integration diagnostics are not ready.');
    return target.__cubixIntegrationDiagnose();
  });
}

function compactReport(value) {
  return {
    visibleRows: value.modRows.length,
    offContainerSprites: value.offContainerSprites.length,
    duplicateCenters: value.duplicateCenters.length,
    overlappingSprites: value.overlappingSprites.length,
    draftOffContainerSprites: value.draftOffContainerSprites?.length ?? 0,
    draftCenterErrorMax: value.draftCenterErrorMax ?? { x: 0, y: 0 },
    floatingPreview: value.floatingPreview
  };
}

async function runFilterMatrix(page) {
  const states = {};
  const waitForFilter = () => page.waitForTimeout(100);
  const snapshot = async (name) => {
    await waitForFilter();
    states[name] = compactReport(await report(page));
  };
  const trigger = page.locator('.nei-mod-filter-trigger');
  await trigger.click();
  const option = (name) => page.locator('.nei-mod-filter-option').filter({ hasText: name });
  const only = async (name) => {
    await option(name).locator('.nei-mod-filter-only').click();
  };

  await only('Minecraft');
  await snapshot('minecraft');
  await only('Energyadditions');
  await snapshot('energyadditions');
  await only('Betternether');
  await option('Energyadditions').click();
  await snapshot('betternether-energyadditions');
  await page.getByRole('button', { name: 'Снять все', exact: true }).click();
  await snapshot('none');
  await page.getByRole('button', { name: 'Выбрать все', exact: true }).click();
  await snapshot('all-restored');
  await page.locator('.nei-mod-filter-footer .primary-button').click();
  await page.waitForTimeout(160);
  return states;
}

async function runEscapingIconProbe(page) {
  return page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.nei-mod-row'));
    const suspects = rows.flatMap((row) => {
      const symbol = row.querySelector('.nei-mod-symbol');
      if (!symbol) return [];
      const symbolRect = symbol.getBoundingClientRect();
      return Array.from(symbol.querySelectorAll('.item-sprite,img,.nei-mod-atlas,.animated-icon'))
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.left < symbolRect.left - .5 || rect.right > symbolRect.right + .5 || rect.top < symbolRect.top - .5 || rect.bottom > symbolRect.bottom + .5;
        });
    });
    const probes = suspects.slice(0, 20).map((element) => {
      const oldStyle = element.getAttribute('style');
      const before = element.getBoundingClientRect();
      element.setAttribute('data-mobile-probe-hidden', 'true');
      element.style.visibility = 'hidden';
      const hidden = element.getBoundingClientRect();
      const restored = oldStyle === null ? element.removeAttribute('style') : element.setAttribute('style', oldStyle);
      element.removeAttribute('data-mobile-probe-hidden');
      return {
        element: `${element.tagName.toLowerCase()}.${String(element.className || '').trim().split(/\s+/).slice(0, 3).join('.')}`,
        before: { left: before.left, top: before.top, right: before.right, bottom: before.bottom },
        hiddenRectStillPresent: hidden.width > 0 && hidden.height > 0,
        restored: restored === undefined
      };
    });
    return { suspectCount: suspects.length, probes, temporaryStylesRestored: probes.every((probe) => probe.restored) };
  });
}

async function installDragProbe(page) {
  await page.evaluate(() => {
    const sheet = document.querySelector('.mobile-crafts-sheet[data-open="true"]');
    const handle = document.querySelector('.mobile-crafts-sheet[data-open="true"] .mobile-crafts-sheet-handle-area');
    if (!sheet || !handle) return;
    const stats = {
      pointerMoves: 0,
      rafScheduled: 0,
      rafCallbacks: 0,
      layoutReads: 0,
      styleMutations: 0,
      startY: null,
      startHeight: null,
      minHeight: null,
      maxHeight: null,
      expectedHeight: null,
      trackingErrors: [],
      dragging: false
    };
    const originalRaf = window.requestAnimationFrame.bind(window);
    const originalRect = Element.prototype.getBoundingClientRect;
    window.requestAnimationFrame = (callback) => {
      if (stats.dragging) stats.rafScheduled += 1;
      return originalRaf((timestamp) => {
        callback(timestamp);
        if (stats.dragging) {
          stats.rafCallbacks += 1;
          const rect = originalRect.call(sheet);
          if (stats.expectedHeight !== null) stats.trackingErrors.push(Math.abs(rect.height - stats.expectedHeight));
        }
      });
    };
    Element.prototype.getBoundingClientRect = function getBoundingClientRectWithProbe() {
      if (stats.dragging && (this === sheet || this === sheet.parentElement)) stats.layoutReads += 1;
      return originalRect.call(this);
    };
    handle.addEventListener('pointerdown', (event) => {
      const rect = originalRect.call(sheet);
      const workspaceHeight = sheet.parentElement ? originalRect.call(sheet.parentElement).height : window.innerHeight;
      stats.dragging = true;
      stats.startY = event.clientY;
      stats.startHeight = rect.height;
      stats.minHeight = Math.min(220, workspaceHeight);
      stats.maxHeight = Math.max(stats.minHeight, workspaceHeight * .96);
      stats.expectedHeight = rect.height;
    }, true);
    handle.addEventListener('pointermove', (event) => {
      if (stats.startY === null || stats.startHeight === null) return;
      stats.pointerMoves += 1;
      const rawHeight = stats.startHeight + stats.startY - event.clientY;
      stats.expectedHeight = Math.max(stats.minHeight ?? 0, Math.min(stats.maxHeight ?? rawHeight, rawHeight));
    }, true);
    const finish = () => { stats.dragging = false; };
    handle.addEventListener('pointerup', finish, true);
    handle.addEventListener('pointercancel', finish, true);
    new MutationObserver((mutations) => {
      if (stats.dragging) stats.styleMutations += mutations.length;
    }).observe(sheet, { attributes: true, attributeFilter: ['style', 'class'] });
    window.__cubixDragProbe = stats;
  });
}

async function readDragProbe(page) {
  return page.evaluate(() => {
    const stats = window.__cubixDragProbe;
    if (!stats) return null;
    const errors = [...stats.trackingErrors].sort((a, b) => a - b);
    const percentile = (fraction) => errors.length ? errors[Math.min(errors.length - 1, Math.floor((errors.length - 1) * fraction))] : 0;
    return {
      pointerMoves: stats.pointerMoves,
      rafScheduled: stats.rafScheduled,
      rafCallbacks: stats.rafCallbacks,
      layoutReadsObserved: stats.layoutReads,
      styleMutations: stats.styleMutations,
      trackingErrorMedianPx: Number(percentile(.5).toFixed(3)),
      trackingErrorP95Px: Number(percentile(.95).toFixed(3)),
      trackingErrorMaxPx: Number((errors.at(-1) ?? 0).toFixed(3))
    };
  });
}

async function readDraftEnd(page) {
  return page.evaluate(() => {
    const list = document.querySelector('.mobile-crafts-sheet[data-sheet-id="drafts"] .draft-item-list');
    const nav = document.querySelector('.mobile-crafts-navigation');
    if (!list) return { available: false };
    list.scrollTop = list.scrollHeight;
    const buttons = Array.from(document.querySelectorAll('.draft-item-button')).filter((item) => {
      const style = getComputedStyle(item);
      const rect = item.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    });
    const last = buttons.at(-1);
    const rect = last?.getBoundingClientRect();
    const navRect = nav?.getBoundingClientRect();
    return {
      available: true,
      size: document.querySelector('.mobile-crafts-sheet[data-sheet-id="drafts"]')?.getAttribute('data-size') ?? null,
      scrollTop: list.scrollTop,
      clientHeight: list.clientHeight,
      scrollHeight: list.scrollHeight,
      reachesEnd: Math.abs(list.scrollHeight - list.clientHeight - list.scrollTop) <= 1,
      lastRaw: last?.getAttribute('data-item-raw') ?? null,
      lastRect: rect ? { top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height } : null,
      navRect: navRect ? { top: navRect.top, bottom: navRect.bottom } : null,
      lastAboveNavigation: Boolean(rect && navRect && rect.bottom <= navRect.top + 1)
    };
  });
}

async function runTouchDraftScroll(page) {
  const point = await page.evaluate(() => {
    const list = document.querySelector('.mobile-crafts-sheet[data-sheet-id="drafts"] .draft-item-list');
    const item = list?.querySelector('.draft-item-button');
    if (!list || !item) return null;
    list.scrollTop = 0;
    const rect = item.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  if (!point) return { available: false };
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y, radiusX: 2, radiusY: 2, force: 1 }] });
  for (let step = 1; step <= 8; step += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x, y: point.y - step * 28, radiusX: 2, radiusY: 2, force: 1 }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(100);
  return page.evaluate(() => ({
    available: true,
    scrollTop: document.querySelector('.mobile-crafts-sheet[data-sheet-id="drafts"] .draft-item-list')?.scrollTop ?? 0,
    selectedItem: document.querySelector('.draft-item-button[aria-pressed="true"]')?.getAttribute('data-item-raw') ?? null
  }));
}

async function runCase(width, height, dpr) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'NEI' }).click();
  await page.waitForTimeout(120);

  const allMods = await report(page);
  await page.screenshot({ path: path.join(outputDir, `nei-all-${width}x${height}-dpr${String(dpr).replace('.', '_')}.png`) });

  const filterStates = await runFilterMatrix(page);
  await page.locator('.nei-mod-filter-trigger').click();
  const better = page.locator('.nei-mod-filter-option').filter({ hasText: 'Betternether' });
  const energy = page.locator('.nei-mod-filter-option').filter({ hasText: 'Energyadditions' });
  await better.locator('.nei-mod-filter-only').click();
  await energy.click();
  await page.waitForTimeout(100);
  const filteredMods = await report(page);
  await page.screenshot({ path: path.join(outputDir, `nei-filtered-${width}x${height}-dpr${String(dpr).replace('.', '_')}.png`) });
  if (await page.locator('.nei-mod-filter-menu').count()) {
    await page.locator('.nei-mod-filter-menu .nei-mod-filter-close').click();
    await page.waitForTimeout(180);
  }
  const escapingProbe = await runEscapingIconProbe(page);

  await installDragProbe(page);
  const dragMetrics = await page.evaluate(() => {
    const sheet = document.querySelector('.mobile-crafts-sheet[data-open="true"]');
    const handle = document.querySelector('.mobile-crafts-sheet[data-open="true"] .mobile-crafts-sheet-handle-area');
    if (!sheet || !handle) return { available: false };
    const rect = handle.getBoundingClientRect();
    return {
      available: true,
      handleRect: { top: rect.top, bottom: rect.bottom, height: rect.height },
      before: sheet.getBoundingClientRect().height,
      transitionBefore: getComputedStyle(sheet).transitionDuration
    };
  });
  if (dragMetrics.available) {
    const handle = page.locator('.mobile-crafts-sheet[data-open="true"] .mobile-crafts-sheet-handle-area');
    const box = await handle.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(20);
      dragMetrics.during = await page.evaluate(() => {
        const sheet = document.querySelector('.mobile-crafts-sheet[data-open="true"]');
        return sheet ? { phase: sheet.getAttribute('data-drag-phase'), transition: getComputedStyle(sheet).transitionDuration, height: sheet.getBoundingClientRect().height } : null;
      });
      await page.mouse.move(box.x + box.width / 2, Math.max(4, box.y - 110), { steps: 8 });
      dragMetrics.afterMove = await page.evaluate(() => {
        const sheet = document.querySelector('.mobile-crafts-sheet[data-open="true"]');
        return sheet ? { phase: sheet.getAttribute('data-drag-phase'), height: sheet.getBoundingClientRect().height } : null;
      });
      await page.mouse.up();
      await page.waitForTimeout(260);
      dragMetrics.afterRelease = await page.evaluate(() => {
        const sheet = document.querySelector('.mobile-crafts-sheet[data-open="true"]');
        return sheet ? { phase: sheet.getAttribute('data-drag-phase'), height: sheet.getBoundingClientRect().height, size: sheet.getAttribute('data-size') } : null;
      });
    }
  }
  dragMetrics.performance = await readDragProbe(page);

  await page.getByRole('button', { name: 'Черновики' }).click();
  await page.waitForTimeout(120);
  const touchDraftScroll = await runTouchDraftScroll(page);
  const draftMetrics = await readDraftEnd(page);
  const draftSizeMetrics = [draftMetrics];
  const draftResize = page.locator('.mobile-crafts-sheet[data-sheet-id="drafts"] .mobile-crafts-sheet-actions > button:nth-of-type(2)');
  for (let index = 0; index < 2; index += 1) {
    await draftResize.click();
    await page.waitForTimeout(260);
    draftSizeMetrics.push(await readDraftEnd(page));
  }
  const lastDraft = page.locator('.draft-item-button[data-item-raw="<minecraft:draft_299>"]');
  await lastDraft.scrollIntoViewIfNeeded();
  await lastDraft.click();
  await page.waitForTimeout(120);
  const templateMetrics = await page.evaluate(() => ({
    templatesVisible: !document.querySelector('[data-drafts-view="templates"]')?.hasAttribute('hidden'),
    itemsHidden: document.querySelector('[data-drafts-view="items"]')?.hasAttribute('hidden') ?? false,
    selectedRaw: document.querySelector('[data-drafts-view="templates"]')?.textContent?.includes('<minecraft:draft_299>') ?? false
  }));
  await page.getByRole('button', { name: '← Назад к предметам' }).click();
  await page.waitForTimeout(100);
  const draftReturnMetrics = await page.evaluate(() => ({
    itemsVisible: !document.querySelector('[data-drafts-view="items"]')?.hasAttribute('hidden'),
    scrollTop: document.querySelector('.mobile-crafts-sheet[data-sheet-id="drafts"] .draft-item-list')?.scrollTop ?? 0
  }));
  await page.screenshot({ path: path.join(outputDir, `drafts-end-${width}x${height}-dpr${String(dpr).replace('.', '_')}.png`) });
  const draftsReport = await report(page);

  const result = {
    viewport: `${width}x${height}`,
    dpr,
    allMods: {
      ...compactReport(allMods)
    },
    filteredMods: {
      ...compactReport(filteredMods)
    },
    filterStates,
    escapingProbe,
    dragMetrics,
    draftMetrics,
    draftSizeMetrics,
    touchDraftScroll,
    templateMetrics,
    draftReturnMetrics,
    draftReport: {
      scrollOwner: draftsReport.scrollOwner,
      offContainerSprites: draftsReport.offContainerSprites.length,
      interactiveOverlaps: draftsReport.interactiveOverlaps.length,
      draftOffContainerSprites: draftsReport.draftOffContainerSprites?.length ?? 0,
      draftCenterErrorMax: draftsReport.draftCenterErrorMax ?? { x: 0, y: 0 }
    },
    consoleErrors,
    pageErrors
  };
  await page.close();
  return result;
}

const results = [];
try {
  for (const [width, height, dpr] of viewportCases) {
    results.push(await runCase(width, height, dpr));
  }
} finally {
  await browser.close();
}

const failures = results.flatMap((result) => {
  const errors = [];
  if (result.allMods.visibleRows < 90) errors.push('expected at least 90 visible mod rows in all-mod case');
  if (result.allMods.offContainerSprites || result.filteredMods.offContainerSprites) errors.push('mod-group sprite escaped its own symbol');
  if (result.allMods.floatingPreview || result.filteredMods.floatingPreview) errors.push('visible floating held preview');
  if (result.allMods.overlappingSprites || result.filteredMods.overlappingSprites) errors.push('overlapping mod sprites');
  if (!result.draftMetrics.reachesEnd || !result.draftMetrics.lastAboveNavigation) errors.push('draft list did not reach a visible end');
  if (!result.touchDraftScroll.available || result.touchDraftScroll.scrollTop <= 0 || result.touchDraftScroll.selectedItem) errors.push('touch swipe on draft icon did not scroll cleanly');
  if (Object.values(result.filterStates).some((state) => state.offContainerSprites || state.duplicateCenters || state.overlappingSprites)) errors.push('filter state produced an escaped or overlapping mod sprite');
  if (!result.templateMetrics.templatesVisible || !result.templateMetrics.itemsHidden || !result.draftReturnMetrics.itemsVisible) errors.push('draft item/template level switch failed');
  if (result.draftSizeMetrics.some((metrics) => !metrics.reachesEnd || !metrics.lastAboveNavigation)) errors.push('draft list failed at one of the compact/medium/expanded detents');
  if (result.draftReport.draftOffContainerSprites || result.draftReport.draftCenterErrorMax.x > .5 || result.draftReport.draftCenterErrorMax.y > .5) errors.push('draft sprite is not centered inside its own tile');
  if (result.dragMetrics.during?.transition !== '0s') errors.push('sheet transition remained enabled during drag');
  if (result.consoleErrors.length || result.pageErrors.length) errors.push('browser console/page errors');
  return errors.map((message) => ({ viewport: result.viewport, dpr: result.dpr, message }));
});

const summary = { baseUrl, chromiumExecutable, results, failures, note: 'This is a real production-component harness. It does not replace a run on the Samsung device.' };
await fs.writeFile(path.join(outputDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;
