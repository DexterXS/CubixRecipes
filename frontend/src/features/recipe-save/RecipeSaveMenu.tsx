import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import NeiContextMenu, { type NeiMenuAction } from '../nei/NeiContextMenu';
import type { SavePresets } from './savePresets';
import './RecipeSave.css';

type Props = {
  canLocal: boolean; canCloud: boolean; canDraft: boolean; canClear: boolean; canManage: boolean;
  presets: SavePresets; modFilename: string;
  onLocal: () => void; onCloud: (filename?: string) => void; onSaveAs: () => void;
  onDraft: () => void; onClear: () => void; onManage: () => void;
};

export function RecipeSaveMenu(p: Props) {
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const close = () => { setAnchor(null); button.current?.focus({ preventScroll: true }); };
  useEffect(() => {
    if (!anchor) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!root.current?.contains(target) && !button.current?.contains(target)) setAnchor(null);
    };
    const scroll = (e: Event) => { if (!root.current?.contains(e.target as Node)) setAnchor(null); };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', scroll, true);
    const surfaceChange = () => setAnchor(null);
    window.addEventListener('cubixrecipes:mobile-surface-change', surfaceChange);
    return () => { document.removeEventListener('pointerdown', outside, true); window.removeEventListener('scroll', scroll, true); window.removeEventListener('cubixrecipes:mobile-surface-change', surfaceChange); }; 
  }, [anchor]);
  const defaultPreset = p.presets.presets.find(x => x.id === p.presets.defaultId);
  const pinned: NeiMenuAction[] = p.presets.presets.map(preset => ({ id: `preset-${preset.id}`, label: preset.name, icon: preset.emoji || '📌', detail: preset.id === p.presets.defaultId ? '⭐' : undefined, help: `Добавить крафт в ${preset.filename}, не удаляя существующие рецепты`, disabled: !p.canCloud, onSelect: () => p.onCloud(preset.filename) }));
  const actions: NeiMenuAction[] = [
    { id: 'save-cloud', ariaLabel: 'save-cloud', icon: '☁️', label: 'Сохранить в облако', help: `Предложить ${defaultPreset?.filename ?? p.modFilename}. Перед записью покажет место сохранения.`, disabled: !p.canCloud, onSelect: () => p.onCloud() },
    { id: 'save-as', icon: '📝', label: 'Сохранить как…', help: 'Выбрать своё имя .zs файла и добавить крафт.', disabled: !p.canCloud, onSelect: p.onSaveAs },
    { id: 'presets', icon: '📌', label: 'Шаблоны сохранения', detail: p.presets.presets.length ? String(p.presets.presets.length) : undefined, help: 'Закреплённые файлы и шаблон по умолчанию', children: [
      { id: 'mod-save', icon: '📦', label: 'По названию мода', help: `Добавить крафт в ${p.modFilename}`, disabled: !p.canCloud, onSelect: () => p.onCloud(p.modFilename) },
      ...pinned,
      { id: 'manage-save-presets', icon: '⚙️', label: 'Настроить шаблоны…', help: 'Создать, закрепить, выбрать шаблон по умолчанию или открепить', separatorBefore: true, onSelect: p.onManage }
    ], disabled: !p.canManage },
    { id: 'save-local', ariaLabel: 'save-local', icon: '💾', label: 'Сохранить локально', help: 'Скачать .zs или добавить крафт в загруженный локальный файл.', separatorBefore: true, disabled: !p.canLocal, onSelect: p.onLocal },
    { id: 'save-draft-template', ariaLabel: 'save-draft-template', icon: '🗂️', label: 'Сохранить в черновик', help: 'Сохранить черновик без записи в файлы рецептов.', disabled: !p.canDraft, onSelect: p.onDraft },
    { id: 'clear', icon: '🧹', label: 'Очистить', help: 'Очистить сетку текущего редактора, не удаляя сохранённые крафты.', danger: true, separatorBefore: true, disabled: !p.canClear, onSelect: p.onClear }
  ];
  return <div className="recipe-actions-menu recipe-save-trigger" data-craft-control>
    <button ref={button} type="button" className="ghost-button" title="Сохранение, экспорт и действия с текущим крафтом" aria-haspopup="menu" aria-expanded={Boolean(anchor)} onClick={() => {
      if (anchor) { close(); return; }
      const rect = button.current!.getBoundingClientRect(); setAnchor({ x: Math.max(8, rect.right - 248), y: rect.bottom + 5 });
    }}>Действия</button>
    {anchor && createPortal(<div ref={root}><NeiContextMenu {...anchor} raw="Действия с крафтом" actions={actions} onClose={close} /></div>, document.body)}
  </div>;
}
