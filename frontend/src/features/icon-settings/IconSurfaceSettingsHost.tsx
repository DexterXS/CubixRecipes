import type { CSSProperties, ReactNode } from 'react';
import type { IconSurfaceId } from './iconSurfaces';
import { useIconSurfaceSettings } from './IconSurfaceSettingsContext';

type Props = {
  surfaceId: IconSurfaceId;
  children?: ReactNode;
  className?: string;
  title?: string;
  placement?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  size?: 'default' | 'compact';
  trigger?: 'overlay' | 'none';
};

type TriggerProps = {
  surfaceId: IconSurfaceId;
  title?: string;
  size?: 'default' | 'compact';
  variant?: 'overlay' | 'inline' | 'menu';
  className?: string;
};

function cssSurfaceKey(surfaceId: IconSurfaceId): string {
  return surfaceId.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

export function IconSurfaceSettingsHost({ surfaceId, children, className, title, placement = 'top-right', size = 'default', trigger = 'overlay' }: Props) {
  const settings = useIconSurfaceSettings();
  const prefix = `--icon-${cssSurfaceKey(surfaceId)}`;
  const style = {
    '--icon-surface-padding': `var(${prefix}-padding, 0px)`,
    '--icon-surface-border-width': `var(${prefix}-border-width, 0px)`,
    '--icon-surface-overflow': `var(${prefix}-overflow, visible)`,
    '--icon-surface-smoothing': `var(${prefix}-smoothing, pixelated)`,
    '--icon-surface-gap-x': `var(${prefix}-gap-x, var(${prefix}-gap, 0px))`,
    '--icon-surface-gap-y': `var(${prefix}-gap-y, var(${prefix}-gap, 0px))`,
    '--icon-surface-group-row-gap': `var(${prefix}-group-row-gap, 0px)`,
    '--icon-surface-group-column-gap': `var(${prefix}-group-column-gap, 0px)`,
    '--icon-surface-atlas-render-position': `var(${prefix}-atlas-render-position, relative)`,
    '--icon-surface-atlas-render-left': `var(${prefix}-atlas-render-left, auto)`,
    '--icon-surface-atlas-render-top': `var(${prefix}-atlas-render-top, auto)`,
    '--icon-surface-atlas-render-width': `var(${prefix}-atlas-render-width, 32px)`,
    '--icon-surface-atlas-render-height': `var(${prefix}-atlas-render-height, 32px)`,
    '--icon-surface-atlas-render-transform': `var(${prefix}-atlas-render-transform, none)`
  } as CSSProperties;

  return (
    <div className={`icon-settings-surface icon-settings-placement-${placement} ${size === 'compact' ? 'icon-settings-compact' : ''} ${className ?? ''}`.trim()} data-icon-surface={surfaceId} style={style}>
      {settings.canEdit && trigger !== 'none' ? <IconSurfaceSettingsTrigger surfaceId={surfaceId} title={title} size={size} variant="overlay" /> : null}
      {children}
    </div>
  );
}

export function IconSurfaceSettingsTrigger({ surfaceId, title, size = 'default', variant = 'inline', className }: TriggerProps) {
  const settings = useIconSurfaceSettings();
  if (!settings.canEdit) return null;
  const accessibleTitle = title ?? `Настроить иконки: ${surfaceId}`;
  return (
    <button
      type="button"
      className={['icon-settings-trigger', variant === 'inline' ? 'icon-settings-trigger-inline' : variant === 'menu' ? 'icon-settings-trigger-menu' : 'icon-settings-trigger-overlay', size === 'compact' ? 'icon-settings-compact' : '', className].filter(Boolean).join(' ')}
      aria-label={accessibleTitle}
      aria-expanded={settings.activeSurfaceId === surfaceId}
      title={accessibleTitle}
      onClick={(event) => {
        event.stopPropagation();
        settings.openSurface(surfaceId, event.currentTarget);
      }}
    >
      ⚙️
    </button>
  );
}
