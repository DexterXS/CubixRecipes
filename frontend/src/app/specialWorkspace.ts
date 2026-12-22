import { useEffect, useState } from 'react';

/**
 * Item database is the only full-screen auxiliary workspace. CubixCraft is
 * edited in the regular recipe editor now, so it must not be a second route.
 */
export type SpecialWorkspace = 'itemdb';

export function currentSpecialWorkspace(): SpecialWorkspace | null {
  const value = new URLSearchParams(window.location.search).get('workspace');
  return value === 'itemdb' ? value : null;
}

export function setSpecialWorkspace(workspace: SpecialWorkspace | null) {
  const url = new URL(window.location.href);
  if (workspace) url.searchParams.set('workspace', workspace);
  else url.searchParams.delete('workspace');
  window.history.pushState({}, '', url.toString());
  window.dispatchEvent(new CustomEvent('app-workspace-change', { detail: { workspace } }));
}

export function useSpecialWorkspace(): SpecialWorkspace | null {
  const [workspace, setWorkspace] = useState<SpecialWorkspace | null>(() => currentSpecialWorkspace());

  useEffect(() => {
    const syncFromUrl = () => setWorkspace(currentSpecialWorkspace());
    const handleWorkspaceChange = (event: Event) => {
      const detail = (event as CustomEvent<{ workspace?: SpecialWorkspace | null }>).detail;
      setWorkspace(detail && 'workspace' in detail ? detail.workspace ?? null : currentSpecialWorkspace());
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('app-workspace-change', handleWorkspaceChange as EventListener);
    syncFromUrl();
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('app-workspace-change', handleWorkspaceChange as EventListener);
    };
  }, []);

  return workspace;
}
