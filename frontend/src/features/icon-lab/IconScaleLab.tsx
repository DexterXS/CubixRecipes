import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { collectMobileWorkspaceDiagnostics } from './mobileWorkspaceDiagnostics';
import './IconScaleLab.css';

type IconScaleLabMode = 'direct' | 'absolute' | 'wrapper' | 'scale';

type IconScaleLabVariant = {
  id: string;
  cell: number;
  icon: number;
  mode: IconScaleLabMode;
  label: string;
};

const cellSizes = [24, 28, 32, 36];
const iconSizes = [14, 16, 18, 20];
const modes: Array<{ mode: IconScaleLabMode; label: string }> = [
  { mode: 'direct', label: 'grid place-items' },
  { mode: 'absolute', label: 'absolute center' },
  { mode: 'wrapper', label: 'inner wrapper' },
  { mode: 'scale', label: 'scale 32px base' }
];

const variants: IconScaleLabVariant[] = cellSizes.flatMap((cell) =>
  iconSizes.flatMap((icon) =>
    modes.map(({ mode, label }) => ({
      id: `${cell}-${icon}-${mode}`,
      cell,
      icon,
      mode,
      label
    }))
  )
);

type IconScaleLabProps = {
  sampleRaw: string;
  sampleTitle: string;
  renderSampleIcon: () => ReactNode;
  technicalInfo?: Record<string, string | number | null | undefined>;
  surfaceIds?: string[];
};

type RectSnapshot = { left: number; top: number; width: number; height: number; right: number; bottom: number };

function rectSnapshot(rect: DOMRect): RectSnapshot {
  return {
    left: Number(rect.left.toFixed(3)),
    top: Number(rect.top.toFixed(3)),
    width: Number(rect.width.toFixed(3)),
    height: Number(rect.height.toFixed(3)),
    right: Number(rect.right.toFixed(3)),
    bottom: Number(rect.bottom.toFixed(3))
  };
}

function intersects(a: DOMRect, b: DOMRect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function stackingContextChain(element: Element): Array<Record<string, string>> {
  const chain: Array<Record<string, string>> = [];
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
        tag: current.tagName.toLowerCase(),
        className: typeof current.className === 'string' ? current.className.slice(0, 180) : '',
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

function elementLabel(element: Element): string {
  const html = element as HTMLElement;
  const className = typeof html.className === 'string' ? html.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
  return `${element.tagName.toLowerCase()}${className ? `.${className}` : ''}`;
}

function effectiveScale(transform: string): number {
  if (!transform || transform === 'none') return 1;
  const matrix = transform.match(/^matrix\(([^)]+)\)$/);
  if (matrix) {
    const values = matrix[1].split(',').map(Number);
    if (Number.isFinite(values[0]) && Number.isFinite(values[1])) return Number(Math.hypot(values[0], values[1]).toFixed(6));
  }
  const scale = transform.match(/scale\(([-+0-9.e]+)(?:[, ]|\))/);
  return scale ? Number(scale[1]) : 1;
}

function cssNumberValue(style: CSSStyleDeclaration, name: string): number | null {
  const raw = style.getPropertyValue(name).trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function spriteGeometryFromComputedStyle(style: CSSStyleDeclaration) {
  const sourceX = cssNumberValue(style, '--sprite-source-x');
  const sourceY = cssNumberValue(style, '--sprite-source-y');
  const sourceWidth = cssNumberValue(style, '--sprite-source-width');
  const sourceHeight = cssNumberValue(style, '--sprite-source-height');
  const atlasWidth = cssNumberValue(style, '--sprite-atlas-width');
  const atlasHeight = cssNumberValue(style, '--sprite-atlas-height');
  const fitScale = cssNumberValue(style, '--sprite-fit-scale');
  if ([sourceX, sourceY, sourceWidth, sourceHeight, atlasWidth, atlasHeight].some((value) => value === null)) return null;
  return { sourceX, sourceY, sourceWidth, sourceHeight, atlasWidth, atlasHeight, fitScale };
}

function buildDiagnosticReport(surfaceIds: string[], technicalInfo?: Record<string, string | number | null | undefined>) {
  const interactive = Array.from(document.querySelectorAll<HTMLElement>('button,summary,a,input,select,[role="button"]')).filter((element) => {
    const style = window.getComputedStyle(element);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none';
  });
  const surfaceMeasurements = Array.from(document.querySelectorAll<HTMLElement>('[data-icon-surface]')).map((surface) => {
    const surfaceRect = surface.getBoundingClientRect();
    const surfaceStyle = window.getComputedStyle(surface);
    const icons = Array.from(surface.querySelectorAll<HTMLElement>('.item-sprite,img,.animated-icon,[class*="atlas-icon"]')).slice(0, 100).map((icon) => {
      const iconRect = icon.getBoundingClientRect();
      const iconStyle = window.getComputedStyle(icon);
      const slot = icon.closest<HTMLElement>('.cell-icon-slot,.craft-output-slot,.nei-icon,.favorite-icon,.draft-item-button,.draft-selected-icon,.draft-template-icon,.task-icon-slot,.suggestion-icon-slot,[class*="icon-slot"]');
      const slotRect = slot?.getBoundingClientRect();
      return {
        element: elementLabel(icon),
        slot: slot ? elementLabel(slot) : null,
        rect: rectSnapshot(iconRect),
        slotRect: slotRect ? rectSnapshot(slotRect) : null,
        centerErrorX: slotRect ? Number(Math.abs(slotRect.left + slotRect.width / 2 - (iconRect.left + iconRect.width / 2)).toFixed(3)) : null,
        centerErrorY: slotRect ? Number(Math.abs(slotRect.top + slotRect.height / 2 - (iconRect.top + iconRect.height / 2)).toFixed(3)) : null,
        computed: {
          width: iconStyle.width,
          height: iconStyle.height,
          transform: iconStyle.transform,
          transformOrigin: iconStyle.transformOrigin,
          backgroundPosition: iconStyle.backgroundPosition,
          backgroundSize: iconStyle.backgroundSize,
          effectiveScale: effectiveScale(iconStyle.transform),
          position: iconStyle.position
        },
        spriteGeometry: spriteGeometryFromComputedStyle(iconStyle),
        stackingContexts: stackingContextChain(icon)
      };
    });
    return {
      surfaceId: surface.dataset.iconSurface ?? '',
      hostRect: rectSnapshot(surfaceRect),
      hostComputed: {
        position: surfaceStyle.position,
        zIndex: surfaceStyle.zIndex,
        isolation: surfaceStyle.isolation,
        overflow: surfaceStyle.overflow,
        transform: surfaceStyle.transform
      },
      sampledIconCount: icons.length,
      iconSample: icons
    };
  });
  const variantsReport = Array.from(document.querySelectorAll<HTMLElement>('[data-icon-lab-variant]')).map((card) => {
    const preview = card.querySelector<HTMLElement>('.icon-lab-preview');
    const content = card.querySelector<HTMLElement>('.icon-lab-content');
    const sprite = content?.firstElementChild as HTMLElement | null;
    if (!preview || !content || !sprite) return null;
    const previewRect = preview.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const spriteRect = sprite.getBoundingClientRect();
    const spriteStyle = window.getComputedStyle(sprite);
    const contentStyle = window.getComputedStyle(content);
    const centerX = contentRect.left + contentRect.width / 2;
    const centerY = contentRect.top + contentRect.height / 2;
    const spriteCenterX = spriteRect.left + spriteRect.width / 2;
    const spriteCenterY = spriteRect.top + spriteRect.height / 2;
    const elementsAtCenter = typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(centerX, centerY).slice(0, 8).map(elementLabel)
      : [];
    return {
      id: card.dataset.iconLabVariant ?? '',
      previewRect: rectSnapshot(previewRect),
      contentRect: rectSnapshot(contentRect),
      spriteRect: rectSnapshot(spriteRect),
      centerErrorX: Number(Math.abs(centerX - spriteCenterX).toFixed(3)),
      centerErrorY: Number(Math.abs(centerY - spriteCenterY).toFixed(3)),
      spriteWithinContent: spriteRect.left >= contentRect.left - .5
        && spriteRect.right <= contentRect.right + .5
        && spriteRect.top >= contentRect.top - .5
        && spriteRect.bottom <= contentRect.bottom + .5,
      computed: {
        width: spriteStyle.width,
        height: spriteStyle.height,
        transform: spriteStyle.transform,
        transformOrigin: spriteStyle.transformOrigin,
        backgroundPosition: spriteStyle.backgroundPosition,
        backgroundSize: spriteStyle.backgroundSize,
        effectiveScale: effectiveScale(spriteStyle.transform),
        position: spriteStyle.position,
        overflow: contentStyle.overflow
      },
      elementsAtCenter,
      stackingContexts: stackingContextChain(sprite)
    };
  }).filter(Boolean);

  const overlapReport: Array<Record<string, unknown>> = [];
  for (let index = 0; index < interactive.length; index += 1) {
    const first = interactive[index];
    const firstRect = first.getBoundingClientRect();
    if (!firstRect.width || !firstRect.height) continue;
    for (let nextIndex = index + 1; nextIndex < interactive.length; nextIndex += 1) {
      const second = interactive[nextIndex];
      if (first.contains(second) || second.contains(first)) continue;
      const secondRect = second.getBoundingClientRect();
      if (secondRect.width && secondRect.height && intersects(firstRect, secondRect)) {
        overlapReport.push({ first: elementLabel(first), second: elementLabel(second), firstRect: rectSnapshot(firstRect), secondRect: rectSnapshot(secondRect) });
        if (overlapReport.length >= 500) break;
      }
    }
    if (overlapReport.length >= 500) break;
  }

  const visualViewport = window.visualViewport;
  const mountedSurfaceIds = new Set(surfaceMeasurements.map((surface) => surface.surfaceId));
  return {
    generatedAt: new Date().toISOString(),
    devicePixelRatio: window.devicePixelRatio,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    visualViewport: visualViewport ? {
      width: visualViewport.width,
      height: visualViewport.height,
      offsetLeft: visualViewport.offsetLeft,
      offsetTop: visualViewport.offsetTop,
      scale: visualViewport.scale
    } : null,
    surfaceIds,
    surfaceAvailability: surfaceIds.map((surfaceId) => ({
      surfaceId,
      mounted: mountedSurfaceIds.has(surfaceId),
      hostCount: surfaceMeasurements.filter((surface) => surface.surfaceId === surfaceId).length
    })),
    sample: { raw: sampleRawFromDom(), technicalInfo },
    variants: variantsReport,
    surfaces: surfaceMeasurements,
    mobileWorkspace: collectMobileWorkspaceDiagnostics(),
    interactiveOverlaps: overlapReport,
    note: 'Only geometry, CSS and non-sensitive element labels are included. No storage, cookies, tokens or form values are collected.'
  };
}

function sampleRawFromDom(): string {
  return document.querySelector<HTMLElement>('.icon-lab-sample code')?.textContent?.slice(0, 240) ?? '';
}

export function IconScaleLab({ sampleRaw, sampleTitle, renderSampleIcon, technicalInfo, surfaceIds = [] }: IconScaleLabProps) {
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [centerErrors, setCenterErrors] = useState<Record<string, { x: number; y: number }>>({});
  const [reportText, setReportText] = useState('');
  const [reportStatus, setReportStatus] = useState('');

  const collectReport = () => buildDiagnosticReport(surfaceIds, technicalInfo);

  const reportAsText = () => JSON.stringify(collectReport(), null, 2);

  const showReport = () => {
    setShowDiagnostics(true);
    setReportText(reportAsText());
    setReportStatus('Отчёт собран');
  };

  const downloadReport = () => {
    const text = reportAsText();
    setReportText(text);
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `cubixrecipes-icon-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setReportStatus('JSON подготовлен для скачивания');
  };

  const copyReport = async () => {
    const text = reportAsText();
    setReportText(text);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        throw new Error('clipboard API unavailable');
      }
      setReportStatus('Отчёт скопирован');
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      setReportStatus(copied ? 'Отчёт скопирован' : 'Не удалось получить доступ к буферу обмена');
    }
  };

  useLayoutEffect(() => {
    if (!showDiagnostics) {
      setCenterErrors({});
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => {
      const next: Record<string, { x: number; y: number }> = {};
      document.querySelectorAll<HTMLElement>('[data-icon-lab-variant]').forEach((card) => {
        const preview = card.querySelector<HTMLElement>('.icon-lab-preview');
        const content = card.querySelector<HTMLElement>('.icon-lab-content');
        const sprite = content?.firstElementChild as HTMLElement | null;
        if (!preview || !content || !sprite) return;
        const contentRect = content.getBoundingClientRect();
        const spriteRect = sprite.getBoundingClientRect();
        next[card.dataset.iconLabVariant ?? ''] = {
          x: Math.abs(contentRect.left + contentRect.width / 2 - (spriteRect.left + spriteRect.width / 2)),
          y: Math.abs(contentRect.top + contentRect.height / 2 - (spriteRect.top + spriteRect.height / 2))
        };
        preview.classList.add('is-diagnostic');
      });
      setCenterErrors(next);
      setReportText(JSON.stringify(collectReport(), null, 2));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showDiagnostics]);

  return (
    <section className="icon-scale-lab" aria-label="icon-scale-lab">
      <div className="settings-section-title">
        <h3>Лаборатория иконок</h3>
        <span>64 варианта уменьшения и центрирования одной реальной иконки. Выбери номер, который выглядит ровно.</span>
      </div>
      <div className="icon-lab-sample">
        <strong>{sampleTitle}</strong>
        <code>{sampleRaw}</code>
        <div className="icon-lab-diagnostic-actions">
          <label className="icon-lab-diagnostic-toggle"><input type="checkbox" checked={showDiagnostics} onChange={(event) => setShowDiagnostics(event.target.checked)} /> Показывать границы и ошибку центрирования</label>
          <button type="button" className="secondary-button" onClick={showReport}>Автоматическая диагностика</button>
          <button type="button" className="ghost-button" onClick={downloadReport}>Скачать JSON</button>
          <button type="button" className="ghost-button" onClick={() => void copyReport()}>Скопировать отчёт</button>
        </div>
        {reportStatus ? <span className="icon-lab-report-status" role="status">{reportStatus}</span> : null}
        {technicalInfo ? <dl className="icon-lab-technical-info">{Object.entries(technicalInfo).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl> : null}
      </div>
      {reportText ? <details className="icon-lab-report" open><summary>Отчёт диагностики</summary><pre>{reportText}</pre></details> : null}
      <div className="icon-lab-grid">
        {variants.map((variant, index) => {
          const style = {
            '--lab-cell': `${variant.cell}px`,
            '--lab-icon': `${variant.icon}px`,
            '--lab-scale': `${variant.icon / 32}`
          } as CSSProperties;

          return (
            <article
              key={variant.id}
              className={`icon-lab-card icon-lab-mode-${variant.mode}`}
              data-icon-lab-variant={variant.id}
              aria-label={`icon-lab-variant-${index + 1}`}
            >
                <div className={`icon-lab-preview${showDiagnostics ? ' is-diagnostic' : ''}`} style={style}>
                <span className="icon-lab-content">
                  {renderSampleIcon()}
                </span>
              </div>
              <div className="icon-lab-meta">
                <strong>#{index + 1}</strong>
                <span>{variant.cell}px / {variant.icon}px</span>
                <code>{variant.label}</code>
                {showDiagnostics && centerErrors[variant.id] ? <small>Δ {centerErrors[variant.id].x.toFixed(2)} / {centerErrors[variant.id].y.toFixed(2)} px</small> : null}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
