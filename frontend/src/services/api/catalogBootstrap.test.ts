import { beforeEach, expect, test, vi } from 'vitest';
import { request } from './client';
import { bootstrapItemIntelligence, catalogBootstrapPending } from './itemIntelligence';

vi.mock('./client', () => ({ apiPath: (path: string) => path, request: vi.fn() }));

const catalog = Array.from({ length: 1001 }, (_, meta) => ({ key: 'demo:item', meta }));
const server = 'hitech-mobile';

beforeEach(() => {
  localStorage.clear();
  vi.mocked(request).mockReset().mockImplementation(async (_, init) => {
    const body = JSON.parse(String(init?.body));
    return { processed: body.items.length, created: body.items.length, updated: 0, evidence_created: 0, server_id: body.server_id };
  });
});

test('sends bounded batches to the selected server', async () => {
  const result = await bootstrapItemIntelligence(catalog, server);
  const batches = vi.mocked(request).mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
  expect(batches.map(batch => batch.items.length)).toEqual([500, 500, 1]);
  expect(batches.every(batch => batch.server_id === server)).toBe(true);
  expect(result.created).toBe(1001);
  expect(catalogBootstrapPending(server)).toBe(false);
});

test('retains a per-server retry marker after partial failure', async () => {
  vi.mocked(request).mockResolvedValueOnce({ processed: 500, created: 500, updated: 0, evidence_created: 0, server_id: server })
    .mockRejectedValueOnce(new Error('offline'));
  await expect(bootstrapItemIntelligence(catalog, server)).rejects.toThrow('offline');
  expect(catalogBootstrapPending(server)).toBe(true);
  expect(catalogBootstrapPending('hitech')).toBe(false);
  await bootstrapItemIntelligence(catalog, server);
  expect(catalogBootstrapPending(server)).toBe(false);
});
