// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ManualItemPriceDialog, parseManualPriceTarget } from './ManualItemPriceDialog';
import { mergeEffectiveItemPrices } from '../../services/api/manualItemPrices';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.clear(); });
const manualSnapshot = { revision: 5, updated_at: null, prices: [], changes: [] };
const result = { ...manualSnapshot, revision: 6 };

test('save exact meta and NBT on the pinned server through the real request client', async () => {
  window.localStorage.setItem('active_server_id', 'pc');
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => result });
  vi.stubGlobal('fetch', fetcher);
  const onSaved = vi.fn(), onClose = vi.fn();
  render(<ManualItemPriceDialog targetRaw={'<IC2:cell:3>.withTag({label:"A B"})'} serverId="pc" manualSnapshot={manualSnapshot} installedRules={[]} onSaved={onSaved} onClose={onClose}/>);
  fireEvent.change(screen.getByLabelText('Цена за 1 шт. (куб.)'), { target: { value: '12,5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить цену' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(result));
  expect(fetcher.mock.calls[0][0]).toMatch(/\/api\/admin\/manual-item-prices$/);
  expect(fetcher.mock.calls[0][1].headers['X-Server-Id']).toBe('pc');
  expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({registryName:'IC2:cell',meta:3,nbt:'{label:"A B"}',flags:['META','NBT'],price:12.5,expected_revision:5});
  expect(onClose).toHaveBeenCalledOnce();
});

test('rejects wildcard and prevents save after switching servers', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(parseManualPriceTarget('<IC2:cell:*>')).toBeNull();
  expect(parseManualPriceTarget('ore:ingotIron')).toBeNull();
  window.localStorage.setItem('active_server_id', 'mobile');
  render(<ManualItemPriceDialog targetRaw="<IC2:cell:3>" serverId="pc" manualSnapshot={manualSnapshot} installedRules={[]} onSaved={vi.fn()} onClose={vi.fn()}/>);
  fireEvent.change(screen.getByLabelText('Цена за 1 шт. (куб.)'), { target: { value: '5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить цену' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Сервер изменился'));
  expect(fetcher).not.toHaveBeenCalled();
});

test('manual NBT override only replaces same exact rule', () => {
  const rule = { registryName: 'IC2:cell', meta: 3, flags: ['META','NBT'] as ('META'|'NBT')[], nbt: '{text:"A B"}', price: 10 };
  expect(mergeEffectiveItemPrices([{...rule, price:2, nbt:'{text: "A B",}'},{...rule, price:3,nbt:'{text:"AB"}'},{...rule,price:4,flags:[],nbt:null}], [rule]).map(x=>x.price)).toEqual([3,4,10]);
});

test('revoke pending proposal with explicit local revision, not the imported price', async () => {
  const rule = { registryName: 'IC2:cell', meta: 3, nbt: null, flags: ['META'] as ('META'|'NBT')[], price: 4 };
  const existing = { ...manualSnapshot, prices:[rule], changes:[{id:'draft-id',rule,basePrice:null,baseRevision:1,createdAt:'now',updatedAt:'now'}] };
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => result });
  vi.stubGlobal('fetch', fetcher);
  const onSaved = vi.fn();
  render(<ManualItemPriceDialog targetRaw="<IC2:cell:3>" serverId="pc" manualSnapshot={existing} installedRules={[]} onSaved={onSaved} onClose={vi.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Отменить правку' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(result));
  expect(fetcher.mock.calls[0][0]).toMatch(/manual-item-prices\/draft-id\?expected_revision=5$/);
  expect(fetcher.mock.calls[0][1].method).toBe('DELETE');
});
