import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import App from './pages/App';
import './styles.css';
import './styles/nei.css';
import './styles/mobile.css';
import './styles/mobile-craft-icons.css';
import './styles/mobile-shell.css';
import './styles/cubixcraft.css';
import './styles/cubixcraft-stability.css';
import './styles/item-database.css';
import './styles/icon-placement.css';
import { installConsoleCapture } from './services/debugLog';
import { AuthGate } from './auth/AuthGate';
import { ServerSelect } from './auth/ServerSelect';
import { VersionReloadBanner } from './components/VersionReloadBanner';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { CubixCraftWorkspace } from './features/cubixcraft/CubixCraftWorkspace';
import { ItemDatabasePage } from './features/item-database/ItemDatabasePage';
import { installCubixCraftActiveStarClickFix } from './features/cubixcraft/activeStarClickFix';
import { installCubixCraftArchivedPositionFix } from './features/cubixcraft/archivedPositionFix';
import { installCubixCraftActiveVariants } from './features/cubixcraft/activeVariantOverlay';
import { installCubixCraftDraftVariants } from './features/cubixcraft/draftVariantOverlay';
import { installCompactCubixAmounts } from './features/cubixcraft/compactAmountOverlay';
import { installCubixVariantInteractionFix } from './features/cubixcraft/variantInteractionFix';
import { installCubixCraftVariantDelete } from './features/cubixcraft/variantDeleteOverlay';
import { installCubixCraftHeldCursorFix } from './features/cubixcraft/heldCursorFix';
import { useSpecialWorkspace } from './app/specialWorkspace';
import { AuthUser } from './types';

installConsoleCapture();
installCubixCraftActiveStarClickFix();
installCubixCraftArchivedPositionFix();
installCubixCraftActiveVariants();
installCubixCraftDraftVariants();
installCompactCubixAmounts();
installCubixVariantInteractionFix();
installCubixCraftVariantDelete();
installCubixCraftHeldCursorFix();

function installAtlasPageCacheWorker() {
  if (!('serviceWorker' in navigator)) return;
  const supportedProtocol = window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (!supportedProtocol) return;
  void navigator.serviceWorker.register('/atlas-cache-sw.js', { scope: '/' }).catch(() => {
    // Cache Storage is an optimization and must never block the application.
  });
}

installAtlasPageCacheWorker();

interface ServerGateProps {
  authUser: AuthUser;
  onLogout: () => Promise<void>;
}

function ServerGate({ authUser, onLogout }: ServerGateProps) {
  const [selectedServer, setSelectedServer] = useState<string | null>(() =>
    window.localStorage.getItem('active_server_id')
  );
  const specialWorkspace = useSpecialWorkspace();
  const cubixCraftOpen = specialWorkspace === 'cubixcraft';
  const itemDatabaseOpen = specialWorkspace === 'itemdb';

  useEffect(() => {
    document.body.classList.toggle('cubixcraft-integrated', cubixCraftOpen);
    document.body.classList.toggle('itemdb-integrated', itemDatabaseOpen);
    return () => {
      document.body.classList.remove('cubixcraft-integrated');
      document.body.classList.remove('itemdb-integrated');
    };
  }, [cubixCraftOpen, itemDatabaseOpen]);

  const handleSelectServer = (serverId: string) => {
    window.localStorage.setItem('active_server_id', serverId);
    setSelectedServer(serverId);
  };

  const handleResetServer = () => {
    window.localStorage.removeItem('active_server_id');
    setSelectedServer(null);
  };

  if (!selectedServer) {
    return <ServerSelect authUser={authUser} onSelect={handleSelectServer} />;
  }

  return (
    <>
      <VersionReloadBanner />
      {!cubixCraftOpen ? (
        <App
          authUser={authUser}
          onLogout={onLogout}
          onResetServer={handleResetServer}
          activeServerId={selectedServer}
        />
      ) : null}
      {cubixCraftOpen ? (
        <div className="cubixcraft-embedded">
          <CubixCraftWorkspace />
        </div>
      ) : null}
      {itemDatabaseOpen ? (
        <div className="item-db-embedded">
          <ItemDatabasePage activeServerId={selectedServer} />
        </div>
      ) : null}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <AuthGate>
        {(user, onLogout) => <ServerGate authUser={user} onLogout={onLogout} />}
      </AuthGate>
    </AppErrorBoundary>
  </React.StrictMode>
);
