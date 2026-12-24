export type MobileWorkspaceRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

type MobileWorkspaceDiagnosticsWindow = Window & {
  __cubixLastMobileWorkspaceDiagnostics?: Record<string, unknown> | null;
};

function rectSnapshot(rect: DOMRect): MobileWorkspaceRect {
  return {
    left: Number(rect.left.toFixed(3)),
    top: Number(rect.top.toFixed(3)),
    right: Number(rect.right.toFixed(3)),
    bottom: Number(rect.bottom.toFixed(3)),
    width: Number(rect.width.toFixed(3)),
    height: Number(rect.height.toFixed(3))
  };
}

function elementLabel(element: Element | null): string | null {
  if (!element) return null;
  const html = element as HTMLElement;
  const className = typeof html.className === 'string'
    ? html.className.trim().split(/\s+/).slice(0, 4).join('.')
    : '';
  return `${element.tagName.toLowerCase()}${className ? `.${className}` : ''}`;
}

function isVisible(element: HTMLElement): boolean {
  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.display !== 'none'
    && style.visibility !== 'hidden'
    && style.visibility !== 'collapse'
    && Number(style.opacity || '1') > 0
    && rect.width > 0
    && rect.height > 0;
}

function containsRect(container: DOMRect, child: DOMRect, tolerance = .5): boolean {
  return child.left >= container.left - tolerance
    && child.right <= container.right + tolerance
    && child.top >= container.top - tolerance
    && child.bottom <= container.bottom + tolerance;
}

type RectLike = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;

function intersects(first: RectLike, second: RectLike): boolean {
  return first.left < second.right && first.right > second.left && first.top < second.bottom && first.bottom > second.top;
}

function clippedRect(element: HTMLElement): DOMRect | null {
  const ownStyle = window.getComputedStyle(element);
  const ownRect = element.getBoundingClientRect();
  if (ownStyle.display === 'none' || ownStyle.visibility === 'hidden' || ownStyle.visibility === 'collapse' || Number(ownStyle.opacity || '1') <= 0 || ownRect.width <= 0 || ownRect.height <= 0) return null;

  let left = Math.max(0, ownRect.left);
  let top = Math.max(0, ownRect.top);
  let right = Math.min(window.innerWidth, ownRect.right);
  let bottom = Math.min(window.innerHeight, ownRect.bottom);
  let ancestor = element.parentElement;
  while (ancestor) {
    const style = window.getComputedStyle(ancestor);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity || '1') <= 0) return null;
    const ancestorRect = ancestor.getBoundingClientRect();
    const clipsX = style.overflowX !== 'visible';
    const clipsY = style.overflowY !== 'visible';
    if (clipsX) {
      left = Math.max(left, ancestorRect.left);
      right = Math.min(right, ancestorRect.right);
    }
    if (clipsY) {
      top = Math.max(top, ancestorRect.top);
      bottom = Math.min(bottom, ancestorRect.bottom);
    }
    ancestor = ancestor.parentElement;
  }
  if (right <= left || bottom <= top) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

function interactiveVisible(element: HTMLElement): boolean {
  return clippedRect(element) !== null;
}

function numericStyle(style: CSSStyleDeclaration, name: string): number | null {
  const value = Number(style.getPropertyValue(name));
  return Number.isFinite(value) ? value : null;
}

function stackingContextChain(element: Element): Array<Record<string, string | null>> {
  const chain: Array<Record<string, string | null>> = [];
  let current: Element | null = element;
  while (current && current instanceof HTMLElement) {
    const style = window.getComputedStyle(current);
    const createsContext = current === document.documentElement
      || style.position === 'fixed'
      || style.position === 'sticky'
      || style.zIndex !== 'auto'
      || style.transform !== 'none'
      || style.filter !== 'none'
      || style.opacity !== '1'
      || style.isolation === 'isolate'
      || style.contain !== 'none';
    if (createsContext) {
      chain.push({
        element: elementLabel(current),
        position: style.position,
        zIndex: style.zIndex,
        transform: style.transform,
        filter: style.filter,
        opacity: style.opacity,
        isolation: style.isolation,
        contain: style.contain,
        overflow: style.overflow
      });
    }
    current = current.parentElement;
  }
  return chain;
}

function computedSnapshot(element: HTMLElement): Record<string, string | number | null> {
  const style = window.getComputedStyle(element);
  return {
    position: style.position,
    inset: style.inset,
    top: style.top,
    left: style.left,
    right: style.right,
    bottom: style.bottom,
    width: style.width,
    height: style.height,
    margin: style.margin,
    overflow: style.overflow,
    overflowX: style.overflowX,
    overflowY: style.overflowY,
    display: style.display,
    visibility: style.visibility,
    opacity: style.opacity,
    zIndex: style.zIndex,
    transform: style.transform,
    transformOrigin: style.transformOrigin,
    backgroundPosition: style.backgroundPosition,
    backgroundSize: style.backgroundSize,
    pointerEvents: style.pointerEvents,
    sourceX: numericStyle(style, '--sprite-source-x'),
    sourceY: numericStyle(style, '--sprite-source-y'),
    sourceWidth: numericStyle(style, '--sprite-source-width'),
    sourceHeight: numericStyle(style, '--sprite-source-height'),
    atlasWidth: numericStyle(style, '--sprite-atlas-width'),
    atlasHeight: numericStyle(style, '--sprite-atlas-height'),
    fitScale: numericStyle(style, '--sprite-fit-scale')
  };
}

function scrollSnapshot(element: HTMLElement) {
  const style = window.getComputedStyle(element);
  return {
    element: elementLabel(element),
    rect: rectSnapshot(element.getBoundingClientRect()),
    display: style.display,
    position: style.position,
    height: style.height,
    minHeight: style.minHeight,
    maxHeight: style.maxHeight,
    flex: style.flex,
    gridTemplateRows: style.gridTemplateRows,
    alignContent: style.alignContent,
    overflow: style.overflow,
    overflowY: style.overflowY,
    touchAction: style.touchAction,
    overscrollBehavior: style.overscrollBehavior,
    scrollTop: element.scrollTop,
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    canScroll: element.scrollHeight - element.clientHeight > 1
  };
}

function spriteRecord(element: HTMLElement, symbolRect: DOMRect, row: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const symbolCenterX = symbolRect.left + symbolRect.width / 2;
  const symbolCenterY = symbolRect.top + symbolRect.height / 2;
  const spriteCenterX = rect.left + rect.width / 2;
  const spriteCenterY = rect.top + rect.height / 2;
  const style = window.getComputedStyle(element);
  return {
    element: elementLabel(element),
    tagName: element.tagName.toLowerCase(),
    className: typeof element.className === 'string' ? element.className.slice(0, 180) : '',
    row: elementLabel(row),
    rect: rectSnapshot(rect),
    offsetParent: elementLabel(element.offsetParent),
    visible: isVisible(element),
    withinSymbol: containsRect(symbolRect, rect),
    center: { x: Number(spriteCenterX.toFixed(3)), y: Number(spriteCenterY.toFixed(3)) },
    symbolCenter: { x: Number(symbolCenterX.toFixed(3)), y: Number(symbolCenterY.toFixed(3)) },
    centerErrorX: Number(Math.abs(symbolCenterX - spriteCenterX).toFixed(3)),
    centerErrorY: Number(Math.abs(symbolCenterY - spriteCenterY).toFixed(3)),
    computed: computedSnapshot(element),
    stackingContexts: stackingContextChain(element),
    source: element.getAttribute('src') ? 'image' : element.classList.contains('animated-icon') ? 'animated' : element.classList.contains('item-sprite') ? 'atlas' : 'unknown'
  };
}

function visibleGlobalOverlays(page: HTMLElement | null, workspace: HTMLElement | null) {
  const selectors = '.held-item-cursor,.item-tooltip-layer,.nei-tooltip,.item-tooltip,.mobile-item-inspection,[role="dialog"],[data-portal]';
  return Array.from(document.querySelectorAll<HTMLElement>(selectors)).filter((element) => {
    if (!isVisible(element)) return false;
    if (page?.contains(element) || workspace?.contains(element)) return false;
    return true;
  }).slice(0, 100).map((element) => ({
    element: elementLabel(element),
    rect: rectSnapshot(element.getBoundingClientRect()),
    computed: computedSnapshot(element),
    stackingContexts: stackingContextChain(element)
  }));
}

export function collectMobileWorkspaceDiagnostics() {
  if (typeof document === 'undefined') return null;
  const diagnosticsWindow = window as MobileWorkspaceDiagnosticsWindow;
  const workspace = document.querySelector<HTMLElement>('.mobile-crafts-workspace');
  if (!workspace) {
    const last = diagnosticsWindow.__cubixLastMobileWorkspaceDiagnostics;
    return last ? { ...last, live: false, source: 'last-mounted-mobile-workspace' } : null;
  }
  const page = workspace.querySelector<HTMLElement>('[data-crafts-page]:not([hidden])');
  const nav = document.querySelector<HTMLElement>('.mobile-crafts-navigation');
  const rows = Array.from(document.querySelectorAll<HTMLElement>('.nei-mod-row')).filter(isVisible);
  const modRows = rows.map((row) => {
    const symbol = row.querySelector<HTMLElement>('.nei-mod-symbol');
    if (!symbol) return { row: elementLabel(row), visible: isVisible(row), symbol: null, sprites: [] };
    const symbolRect = symbol.getBoundingClientRect();
    const descendants = Array.from(symbol.querySelectorAll<HTMLElement>('.item-sprite,img,.nei-mod-atlas,.animated-icon'))
      .filter((element, index, list) => list.indexOf(element) === index);
    const sprites = descendants.map((element) => spriteRecord(element, symbolRect, row));
    return {
      row: elementLabel(row),
      rowRect: rectSnapshot(row.getBoundingClientRect()),
      visible: isVisible(row),
      symbol: {
        element: elementLabel(symbol),
        rect: rectSnapshot(symbolRect),
        center: { x: Number((symbolRect.left + symbolRect.width / 2).toFixed(3)), y: Number((symbolRect.top + symbolRect.height / 2).toFixed(3)) },
        computed: computedSnapshot(symbol),
        stackingContexts: stackingContextChain(symbol)
      },
      sprites
    };
  });
  const visibleSprites = modRows.flatMap((entry) => entry.sprites).filter((entry) => entry.visible);
  const offContainerSprites = visibleSprites.filter((entry) => !entry.withinSymbol);
  const centerBuckets = new Map<string, typeof visibleSprites>();
  visibleSprites.forEach((sprite) => {
    const key = `${Math.round(sprite.center.x * 2) / 2}:${Math.round(sprite.center.y * 2) / 2}`;
    const bucket = centerBuckets.get(key) ?? [];
    bucket.push(sprite);
    centerBuckets.set(key, bucket);
  });
  const duplicateCenters = Array.from(centerBuckets.entries())
    .filter(([, sprites]) => sprites.length > 1)
    .map(([center, sprites]) => ({ center, count: sprites.length, elements: sprites.map((sprite) => sprite.element) }));
  const spriteOverlaps = visibleSprites.flatMap((first, index) => visibleSprites.slice(index + 1)
    .filter((second) => intersects(first.rect as DOMRect, second.rect as DOMRect))
    .map((second) => ({ first: first.element, second: second.element, firstRect: first.rect, secondRect: second.rect }))).slice(0, 100);
  const filterOptions = Array.from(document.querySelectorAll<HTMLElement>('.nei-mod-filter-option')).filter(isVisible);
  const filterOptionGeometry = filterOptions.map((option) => {
    const icon = option.querySelector<HTMLElement>('.nei-mod-filter-option-icon');
    if (!icon) return { option: elementLabel(option), visible: isVisible(option), icon: null, sprites: [] };
    const iconRect = icon.getBoundingClientRect();
    const sprites = Array.from(icon.querySelectorAll<HTMLElement>('.item-sprite,img,.nei-mod-atlas,.animated-icon'))
      .filter((element, index, list) => list.indexOf(element) === index)
      .map((element) => spriteRecord(element, iconRect, option));
    return {
      option: elementLabel(option),
      modId: option.querySelector<HTMLElement>('.nei-mod-filter-option-name')?.textContent?.trim() ?? null,
      optionRect: rectSnapshot(option.getBoundingClientRect()),
      visible: isVisible(option),
      icon: {
        element: elementLabel(icon),
        rect: rectSnapshot(iconRect),
        center: {
          x: Number((iconRect.left + iconRect.width / 2).toFixed(3)),
          y: Number((iconRect.top + iconRect.height / 2).toFixed(3))
        },
        computed: computedSnapshot(icon),
        stackingContexts: stackingContextChain(icon)
      },
      sprites
    };
  });
  const visibleFilterSprites = filterOptionGeometry.flatMap((entry) => entry.sprites).filter((entry) => entry.visible);
  const filterOffContainerSprites = visibleFilterSprites.filter((entry) => !entry.withinSymbol);
  const filterCenterErrorMax = visibleFilterSprites.reduce((max, entry) => ({
    x: Math.max(max.x, entry.centerErrorX),
    y: Math.max(max.y, entry.centerErrorY)
  }), { x: 0, y: 0 });
  const draftSprites = Array.from(document.querySelectorAll<HTMLElement>('.draft-item-button'))
    .filter(isVisible)
    .flatMap((button) => {
      const buttonRect = button.getBoundingClientRect();
      return Array.from(button.querySelectorAll<HTMLElement>('.item-sprite,img,.nei-atlas-icon,.animated-icon'))
        .filter((element, index, list) => list.indexOf(element) === index)
        .map((element) => spriteRecord(element, buttonRect, button));
    });
  const visibleDraftSprites = draftSprites.filter((entry) => entry.visible);
  const draftCenterErrorMax = visibleDraftSprites.reduce((max, entry) => ({
    x: Math.max(max.x, entry.centerErrorX),
    y: Math.max(max.y, entry.centerErrorY)
  }), { x: 0, y: 0 });
  const scrollCandidates = Array.from(document.querySelectorAll<HTMLElement>(
    '.mobile-crafts-page,.mobile-crafts-page-content,.mobile-crafts-page-panel-drafts,.workspace-panel-shell,.panel,.panel-body,.icon-settings-surface,.draft-item-list,.draft-template-list,.nei-list'
  )).filter((element, index, list) => list.indexOf(element) === index && isVisible(element));
  const activeTab = document.querySelector<HTMLElement>('[data-mobile-crafts-tab].is-active')?.dataset.mobileCraftsTab ?? null;
  const interactive = Array.from(document.querySelectorAll<HTMLElement>('button,summary,input,select,[role="button"]')).filter((element) => interactiveVisible(element) && window.getComputedStyle(element).pointerEvents !== 'none');
  const interactiveOverlaps = interactive.flatMap((first, index) => interactive.slice(index + 1)
    .filter((second) => !first.contains(second) && !second.contains(first))
    .map((second) => ({ first, second, firstRect: clippedRect(first), secondRect: clippedRect(second) }))
    .filter((entry): entry is { first: HTMLElement; second: HTMLElement; firstRect: DOMRect; secondRect: DOMRect } => Boolean(entry.firstRect && entry.secondRect && intersects(entry.firstRect, entry.secondRect)))
    .map((entry) => ({ first: elementLabel(entry.first), second: elementLabel(entry.second), firstRect: rectSnapshot(entry.firstRect), secondRect: rectSnapshot(entry.secondRect) }))).slice(0, 200);
  const centerPoint = page ? page.getBoundingClientRect() : workspace?.getBoundingClientRect();
  const elementsAtCenter = centerPoint && typeof document.elementsFromPoint === 'function'
    ? document.elementsFromPoint(centerPoint.left + centerPoint.width / 2, centerPoint.top + centerPoint.height / 2).slice(0, 12).map(elementLabel)
    : [];

  const result = {
    activeTab,
    pageHeight: page ? Number(page.getBoundingClientRect().height.toFixed(3)) : null,
    navigationHeight: nav ? Number(nav.getBoundingClientRect().height.toFixed(3)) : null,
    activePage: page?.dataset.craftsPage ?? null,
    workspaceHeight: workspace ? Number(workspace.getBoundingClientRect().height.toFixed(3)) : null,
    scrollOwner: scrollCandidates.find((element) => element.classList.contains('draft-item-list') && element.scrollHeight > element.clientHeight + 1)?.className
      ?? scrollCandidates.find((element) => element.scrollHeight > element.clientHeight + 1)?.className
      ?? null,
    scrollCandidates: scrollCandidates.map(scrollSnapshot),
    scrollTop: scrollCandidates.find((element) => element.classList.contains('draft-item-list'))?.scrollTop ?? null,
    clientHeight: scrollCandidates.find((element) => element.classList.contains('draft-item-list'))?.clientHeight ?? null,
    scrollHeight: scrollCandidates.find((element) => element.classList.contains('draft-item-list'))?.scrollHeight ?? null,
    lastVisibleDraft: (() => {
      const visibleDrafts = Array.from(document.querySelectorAll<HTMLElement>('.draft-item-button')).filter(isVisible);
      return visibleDrafts[visibleDrafts.length - 1]?.dataset.itemRaw ?? null;
    })(),
    modRows,
    offContainerSprites,
    duplicateCenters,
    overlappingSprites: spriteOverlaps,
    filterOptionGeometry,
    filterOffContainerSprites,
    filterCenterErrorMax,
    draftSprites: visibleDraftSprites,
    draftOffContainerSprites: visibleDraftSprites.filter((entry) => !entry.withinSymbol),
    draftCenterErrorMax,
    floatingPreview: visibleGlobalOverlays(page, workspace).some((overlay) => overlay.element?.includes('held-item-cursor')),
    activePortals: visibleGlobalOverlays(page, workspace),
    interactiveOverlaps,
    elementsAtCenter,
    pointerType: (window as Window & { __cubixLastPointerType?: string }).__cubixLastPointerType ?? null,
    devicePixelRatio: window.devicePixelRatio,
    viewport: {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      visualViewport: window.visualViewport ? {
        width: window.visualViewport.width,
        height: window.visualViewport.height,
        offsetLeft: window.visualViewport.offsetLeft,
        offsetTop: window.visualViewport.offsetTop,
        scale: window.visualViewport.scale
      } : null
    },
    note: 'DOM geometry includes pointer-events:none sprites; no cookies, tokens, passwords, storage values or form values are collected.'
  };
  diagnosticsWindow.__cubixLastMobileWorkspaceDiagnostics = {
    ...result,
    live: true,
    source: 'mounted-mobile-workspace',
    capturedAt: new Date().toISOString()
  };
  return result;
}
