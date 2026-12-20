import { useEffect, useState } from 'react';

export type SpecialWorkspace = 'cubixcraft' | 'itemdb';

export function currentSpecialWorkspace(): SpecialWorkspace | null {
  const value = new URLSearchParams(window.location.search).get('workspace');
  return value === 'cubixcraft' || value === 'itemdb' ? value : null;
}

export function setSpecialWorkspace(workspace: SpecialWorkspace | null) {
  const url = new URL(window.location.href);
  if (workspace) url.searchParams.set('workspace', workspace);
  else url.searchParams.delete('workspace');
  window.history.pushState({}, '', url.toString());
  window.dispatchEvent(new CustomEvent('app-workspace-change', { detail: { workspace } }));
  window.dispatchEvent(new CustomEvent('cubixcraft-workspace-change', { detail: { active: workspace === 'cubixcraft' } }));
}

export function useSpecialWorkspace(): SpecialWorkspace | null {
  const [workspace, setWorkspace] = useState<SpecialWorkspace | null>(() => currentSpecialWorkspace());

  useEffect(() => {
    const syncFromUrl = () => setWorkspace(currentSpecialWorkspace());
    const handleWorkspaceChange = (event: Event) => {
      const detail = (event as CustomEvent<{ workspace?: SpecialWorkspace | null }>).detail;
      setWorkspace(detail && 'workspace' in detail ? detail.workspace ?? null : currentSpecialWorkspace());
    };
    const handleLegacyCubixCraftChange = (event: Event) => {
      const detail = (event as CustomEvent<{ active?: boolean }>).detail;
      if (detail?.active) setWorkspace('cubixcraft');
      else syncFromUrl();
    };

    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('app-workspace-change', handleWorkspaceChange as EventListener);
    window.addEventListener('cubixcraft-workspace-change', handleLegacyCubixCraftChange as EventListener);
    syncFromUrl();
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('app-workspace-change', handleWorkspaceChange as EventListener);
      window.removeEventListener('cubixcraft-workspace-change', handleLegacyCubixCraftChange as EventListener);
    };
  }, []);

  return workspace;
}
