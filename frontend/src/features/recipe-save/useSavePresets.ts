import { useEffect, useRef, useState } from 'react';
import { emptySavePresets, requestSavePresets, type SavePresets } from './savePresets';

export function useSavePresets(serverId: string, userKey: string, enabled: boolean) {
  const scope = `${serverId}:${userKey}`;
  const [state, setState] = useState<{ scope: string; value: SavePresets }>({ scope, value: emptySavePresets });
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const scoped = useRef(scope); scoped.current = scope;
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    requestSavePresets(serverId, undefined, controller.signal).then(value => {
      if (!controller.signal.aborted && scoped.current === scope) setState({ scope, value });
    }).catch(error => {
      if (!controller.signal.aborted && scoped.current === scope) setError(String(error.message ?? error));
    }).finally(() => { if (!controller.signal.aborted && scoped.current === scope) setLoading(false); });
    return () => controller.abort();
  }, [scope, serverId, enabled, reload]);
  const value = state.scope === scope ? state.value : emptySavePresets;
  async function save(next: SavePresets) {
    if (!enabled || loading || busy.current || scoped.current !== scope) return false;
    busy.current = true; setSaving(true); setError('');
    try {
      const updated = await requestSavePresets(serverId, next);
      if (scoped.current !== scope) return false;
      setState({ scope, value: updated });
      return true;
    } catch (error) {
      if (scoped.current === scope) setError(String((error as Error).message ?? error));
      return false;
    } finally { busy.current = false; setSaving(false); }
  }
  return { value, loading, saving, error, save, refresh: () => setReload(x => x + 1) };
}
