import { afterEach, describe, expect, it, vi } from 'vitest';
const {logFrontendEvent} = vi.hoisted(() => ({logFrontendEvent: vi.fn()}));
vi.mock('../debugLog', () => ({logFrontendEvent}));
import {request} from './client';

describe('machine API payload privacy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    logFrontendEvent.mockClear();
  });

  it('does not log catalog or generated scripts in API request/response details', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({code: 'private-response-script'}), {
      headers: {'Content-Type':'application/json'}
    })));
    await request('/api/machines');
    await request('/api/machines/preview', {method:'POST', body: 'private-request-script'});
    const logs = JSON.stringify(logFrontendEvent.mock.calls);
    expect(logs).toContain('[machines payload redacted]');
    expect(logs).not.toContain('private-response-script');
    expect(logs).not.toContain('private-request-script');
  });

  it('redacts malformed raw machine responses from diagnostics', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('private-non-json-response', {
      headers: {'Content-Type':'text/plain'}
    })));
    await expect(request('/api/machines')).rejects.toThrow('[machines payload redacted]');
    expect(JSON.stringify(logFrontendEvent.mock.calls)).not.toContain('private-non-json-response');
  });
});
