// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ItemPricesPanel } from './ItemPricesPanel';

const api = vi.hoisted(() => ({ preview: vi.fn(), import: vi.fn() }));
vi.mock('../../services/api/itemPrices', async () => {
  const actual = await vi.importActual<typeof import('../../services/api/itemPrices')>('../../services/api/itemPrices');
  return { ...actual, previewMinimumItemPricesImport: api.preview, importMinimumItemPrices: api.import };
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

test('requires a preview before import and confirms replacement with the diff', async () => {
  api.preview.mockResolvedValue({ revision: 3, current_count: 2, incoming_count: 1, added: 0, updated: 1, unchanged: 0, removed: 1, final_count: 1 });
  api.import.mockResolvedValue({ revision: 4, updated_at: 'now', prices: [{ registryName: 'minecraft:stone', price: 64 }], added: 0, updated: 1, unchanged: 0, removed: 1, final_count: 1 });
  const onImported = vi.fn();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<ItemPricesPanel canManage current={{ revision: 3, updated_at: null, prices: [{ registryName: 'minecraft:stone', price: 32 }, { registryName: 'minecraft:dirt', price: 4 }] }} onRefresh={vi.fn()} onImported={onImported} />);

  const file = new File([JSON.stringify({ successful: true, data: { prices: [{ registryName: 'minecraft:stone', price: 64 }] } })], 'prices.json', { type: 'application/json' });
  fireEvent.change(screen.getByLabelText('JSON с ценами'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByText('Проверено правил: 1')).toBeTruthy());
  fireEvent.change(screen.getByLabelText('Режим'), { target: { value: 'replace' } });

  expect(screen.getByRole('button', { name: 'Импортировать' }).hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Показать изменения' }));
  await waitFor(() => expect(screen.getByLabelText('item-prices-diff').textContent).toContain('Удалено: 1'));
  fireEvent.click(screen.getByRole('button', { name: 'Импортировать' }));
  await waitFor(() => expect(api.import).toHaveBeenCalledWith(expect.objectContaining({ expected_revision: 3, mode: 'replace' })));
  expect(onImported).toHaveBeenCalledTimes(1);
});
