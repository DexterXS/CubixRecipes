import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

import { Panel } from '../../../components/Panel';
import { ItemSprite } from '../../icons/ItemSprite';
import { IconSurfaceSettingsHost, IconSurfaceSettingsTrigger } from '../../icon-settings/IconSurfaceSettingsHost';
import { IconSurfaceSettingsProvider } from '../../icon-settings/IconSurfaceSettingsContext';
import { defaultIconSurfaceSettings, defaultMobileIconSurfaceSettings, buildIconSurfaceCssVars } from '../../icon-settings/iconSurfaces';
import { collectMobileWorkspaceDiagnostics } from '../../icon-lab/mobileWorkspaceDiagnostics';
import { DraftsWorkspace, DraftsWorkspaceStateProvider, type DraftGroupSummary, type DraftItemSummary } from '../../drafts/DraftsWorkspace';
import { NeiModFilter } from '../../nei/NeiModFilter';
import { NeiModGroups } from '../../nei/NeiModGroups';
import { useNeiModFilter } from '../../nei/useNeiModFilter';
import type { NeiModEntryLike } from '../../nei/neiModUtils';
import { normalizeSpriteSourceRect, spriteStyle } from '../../../services/atlas/spriteGeometry';
import { MobileCraftsWorkspace } from './MobileCraftsWorkspace';
import type { RecipeDraftTemplate } from '../../../types';
import './MobileCraftsWorkspace.css';

type HarnessEntry = NeiModEntryLike & { id: number; iconIndex: number };

function makeAtlas(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const colors = ['#9a4f20', '#c4b432', '#31a85b', '#396fd6', '#ad3a9c', '#d98231', '#53b5b1', '#d34a4a'];
  for (let index = 0; index < 100; index += 1) {
    const x = (index % 10) * 32;
    const y = Math.floor(index / 10) * 32;
    context.fillStyle = colors[index % colors.length];
    const inset = index % 3 === 0 ? 2 : index % 3 === 1 ? 6 : 9;
    context.fillRect(x + inset, y + (index % 4), 32 - inset - (index % 5), 28 - (index % 4));
    context.fillStyle = '#111827';
    context.fillRect(x + 1, y + 1, 1, 1);
  }
  return canvas.toDataURL('image/png');
}

function makeEntries(): HarnessEntry[] {
  return Array.from({ length: 100 }, (_, index) => {
    const modId = index === 0 ? 'minecraft' : index === 1 ? 'energyadditions' : index === 2 ? 'betternether' : `testmod${index}`;
    return {
      id: index,
      key: `<${modId}:sample_${index}>`,
      displayRu: `${modId} item ${index}`,
      displayEn: `${modId} item ${index}`,
      iconIndex: index
    };
  });
}

function makeDraftEntries(): { entries: DraftItemSummary[]; groups: DraftGroupSummary[] } {
  const entries = Array.from({ length: 300 }, (_, index) => ({
    raw: `<minecraft:draft_${index}>`,
    draftCount: (index % 4) + 1,
    hasNbt: index % 7 === 0
  }));
  const groups = Array.from({ length: 30 }, (_, groupIndex) => ({
    name: `22.09.2026 · группа ${groupIndex + 1}`,
    key: `date-${groupIndex}`,
    items: entries.slice(groupIndex * 10, groupIndex * 10 + 10)
  }));
  return { entries, groups };
}

function HarnessNeiPanel({ atlasUrl }: { atlasUrl: string }) {
  const entries = useMemo(makeEntries, []);
  const filter = useNeiModFilter(entries, { serverId: 'visual-harness', userKey: 'visual-harness' });
  const groups = useMemo(() => {
    const byId = new Map<string, HarnessEntry[]>();
    filter.modFilteredEntries.forEach((entry) => {
      const id = entry.key.replace(/^<+/, '').split(':', 1)[0];
      const current = byId.get(id) ?? [];
      current.push(entry);
      byId.set(id, current);
    });
    return filter.availableMods
      .filter((mod) => filter.selectedIds.has(mod.id))
      .map((mod) => {
        const items = byId.get(mod.id) ?? [];
        return { id: mod.id, first: items[0] ?? mod.first, count: items.length, expanded: false, page: 0, pageCount: 1, items };
      });
  }, [filter.availableMods, filter.modFilteredEntries, filter.selectedIds]);
  const renderIcon = (entry: HarnessEntry): ReactNode => {
    if (entry.id % 17 === 0) {
      return <ItemSprite imageUrl={atlasUrl} imageClassName="harness-static-mod-icon" alt="" />;
    }
    const normalized = normalizeSpriteSourceRect({
      x: (entry.iconIndex % 10) * 32,
      y: Math.floor(entry.iconIndex / 10) * 32,
      w: 32,
      h: 32,
      atlasWidth: 320,
      atlasHeight: 320,
      imageUrl: atlasUrl
    });
    return <ItemSprite atlasStyle={spriteStyle(normalized!, 32)} atlasClassName="nei-mod-atlas" alt="" />;
  };

  return (
    <div className="workspace-panel-shell panel-nei">
      <Panel title="NEI предметы" subtitle="Реальные NeiModGroups + ItemSprite" className="nei-panel">
        <IconSurfaceSettingsHost surfaceId="nei" trigger="none">
          <div className="nei-search-row">
            <input aria-label="nei-search" placeholder="Поиск предмета" />
            <IconSurfaceSettingsTrigger surfaceId="nei" title="Настройки отображения NEI" size="compact" />
          </div>
          <NeiModFilter
            availableMods={filter.availableMods}
            filteredMods={filter.filteredMods}
            modFilterQuery={filter.modFilterQuery}
            setModFilterQuery={filter.setModFilterQuery}
            selection={filter.selection}
            selectedIds={filter.selectedIds}
            selectedCount={filter.selectedCount}
            isFilterActive={filter.isFilterActive}
            toggleMod={filter.toggleMod}
            selectOnly={filter.selectOnly}
            selectAll={filter.selectAll}
            clearAll={filter.clearAll}
            invertSelection={filter.invertSelection}
            resetFilter={filter.resetFilter}
            renderIcon={renderIcon}
          />
          <div className="nei-list" aria-label="nei-items">
            <NeiModGroups
              groups={groups}
              toggle={() => undefined}
              changePage={() => undefined}
              renderItem={(entry) => <div key={entry.id} className="nei-item" data-item-raw={entry.key}>{entry.key}</div>}
              renderIcon={renderIcon}
              english={false}
            />
          </div>
        </IconSurfaceSettingsHost>
      </Panel>
    </div>
  );
}

function makeDraftProps(atlasUrl: string, selectedDraftItemRaw: string | null, onSelectDraftItem: (raw: string) => void) {
  const { entries, groups } = makeDraftEntries();
  const icon = (raw: string) => {
    const index = Number(raw.match(/(\d+)>?$/)?.[1] ?? 0) % 100;
    const normalized = normalizeSpriteSourceRect({ x: (index % 10) * 32, y: Math.floor(index / 10) * 32, w: 32, h: 32, atlasWidth: 320, atlasHeight: 320, imageUrl: atlasUrl });
    return <ItemSprite atlasStyle={spriteStyle(normalized!, 30)} atlasClassName="nei-atlas-icon" alt="" />;
  };
  return {
    email: 'visual-harness@example.invalid',
    selectedDraftItemRaw,
    draftItemEntries: entries,
    groupedDraftItems: groups,
    draftItemSearchQuery: '',
    draftItemSortMode: 'date-desc',
    draftItemGroupMode: 'date',
    draftPreferencesStatus: undefined,
    collapsedDraftGroups: {},
    draftItemPage: 0,
    draftItemPageCount: 1,
    selectedDraftTemplates: [] as RecipeDraftTemplate[],
    itemPanelAtlas: null,
    draftPreviewAtlasUrl: '',
    heldItemRaw: null,
    displayMode: 'icons' as const,
    animationsEnabled: true,
    canManageCloudFiles: false,
    resolveCellTitle: (raw: string) => raw,
    renderDraftCatalogIcon: icon,
    renderCraftItemIcon: () => null,
    renderItemTooltip: () => null,
    resolveRecipeGridIconStyle: () => undefined,
    getRecipeAvailability: () => 'available' as const,
    onSelectDraftItem,
    onChangeDraftSearch: () => undefined,
    onChangeDraftSort: () => undefined,
    onChangeDraftGroup: () => undefined,
    onChangeDraftPage: () => undefined,
    onToggleDraftGroup: () => undefined,
    onOpenDraft: () => undefined,
    onOpenDraftContextMenu: () => undefined,
    onExportDrafts: () => undefined,
    onItemHover: () => undefined,
    region: 'items' as const
  };
}

export function MobileIntegrationHarness() {
  const [selectedDraftItemRaw, setSelectedDraftItemRaw] = useState<string | null>(null);
  const [atlasUrl] = useState(makeAtlas);
  const draftProps = useMemo(() => makeDraftProps(atlasUrl, selectedDraftItemRaw, setSelectedDraftItemRaw), [atlasUrl, selectedDraftItemRaw]);

  useEffect(() => {
    const target = window as Window & { __cubixIntegrationDiagnose?: () => unknown; __cubixIntegrationSelectDraft?: (raw: string) => void };
    target.__cubixIntegrationDiagnose = collectMobileWorkspaceDiagnostics;
    target.__cubixIntegrationSelectDraft = setSelectedDraftItemRaw;
    return () => {
      delete target.__cubixIntegrationDiagnose;
      delete target.__cubixIntegrationSelectDraft;
    };
  }, []);

  return (
    <IconSurfaceSettingsProvider
      desktopSettings={defaultIconSurfaceSettings}
      mobileSettings={defaultMobileIconSurfaceSettings}
      onLiveChange={() => undefined}
      onSave={async () => undefined}
      canEdit
    >
      <main
        className="app-shell theme-dark is-crafts-workspace"
        style={buildIconSurfaceCssVars(
          window.innerWidth <= 760 ? defaultMobileIconSurfaceSettings : defaultIconSurfaceSettings,
          { width: window.innerWidth, height: window.innerHeight },
          defaultMobileIconSurfaceSettings
        )}
      >
        <DraftsWorkspaceStateProvider email="visual-harness@example.invalid" selectedDraftItemRaw={selectedDraftItemRaw} selectedDraftTemplates={[]}>
          <MobileCraftsWorkspace
            mode="editor"
            recipeBuilder={<div className="harness-real-recipe">Recipe builder fixture</div>}
            recipeFiles={<div className="harness-real-files">Files fixture</div>}
            neiPanel={<HarnessNeiPanel atlasUrl={atlasUrl} />}
            draftItemsPanel={<DraftsWorkspace {...draftProps} />}
            draftTemplatesPanel={<div className="workspace-panel-shell"><Panel title="Рецепты выбранного предмета"><div>Template level fixture: {selectedDraftItemRaw ?? 'none'}</div></Panel></div>}
            selectedDraftItemRaw={selectedDraftItemRaw}
            onClearDraftSelection={() => setSelectedDraftItemRaw(null)}
          />
        </DraftsWorkspaceStateProvider>
      </main>
    </IconSurfaceSettingsProvider>
  );
}

const rootElement = document.querySelector('#root');
if (rootElement) createRoot(rootElement).render(<MobileIntegrationHarness />);
