import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ItemDatabasePage } from './ItemDatabasePage';
import { getItemCatalog, searchItemIntelligence, getBasicEnrichmentStatus } from '../../services/api';

vi.mock('../../services/api', () => ({
  getItemCatalog: vi.fn(async () => ({ entries: [] })),
  getItemIntelligenceSummary: async () => ({ items_total: 0 }),
  getItemIntelligenceSchema: async () => ({ groups: [] }),
  getItemPanelAtlas: async () => null,
  getModIconAtlasManifest: async () => null,
  getAtlasV2Index: async () => null,
  getBasicEnrichmentStatus: vi.fn(async () => null),
  searchItemIntelligence: vi.fn(async () => ({ items: [], total: 0, has_more: false })),
  getItemIntelligenceMods: async () => ({ mods: [] }),
  catalogBootstrapPending: () => false
}));

test('keeps archive read-only and seeds only the selected server', async () => {
  const view = render(<ItemDatabasePage activeServerId="mobile" />);
  const archive = screen.getByRole('button', { name: 'Архив production' }) as HTMLButtonElement;
  await waitFor(() => expect(archive.disabled).toBe(false));
  expect(getItemCatalog).toHaveBeenCalledWith('mobile');
  expect(getBasicEnrichmentStatus).toHaveBeenCalledWith('mobile');
  expect(searchItemIntelligence).toHaveBeenCalledWith(expect.objectContaining({ serverId: 'mobile' }));
  fireEvent.click(archive);
  await waitFor(() => expect(searchItemIntelligence).toHaveBeenCalledWith(expect.objectContaining({ serverId: 'production' })));
  expect(screen.getByText('Только чтение')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Загрузить цены/ })).toBeNull();
  expect(getItemCatalog).toHaveBeenCalledTimes(1);
  view.unmount();
});
