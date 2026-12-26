import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import App from './pages/App';
import './styles.css';
import './styles/nei.css';
import './styles/mobile.css';
import './styles/mobile-craft-icons.css';
import './styles/mobile-shell.css';
import './styles/item-database.css';
import './styles/icon-placement.css';
import { installConsoleCapture } from './services/debugLog';
import { AuthGate } from './auth/AuthGate';
import { ServerSelect } from './auth/ServerSelect';
import { VersionReloadBanner } from './components/VersionReloadBanner';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { ItemDatabasePage } from './features/item-database/ItemDatabasePage';
import { useSpecialWorkspace } from './app/specialWorkspace';
import { AuthUser } from './types';
import { restoreBestiaryRouteAfterLogin, readBestiaryRoute } from './features/bestiary/routes';
import { can } from './auth/permissions';
import { isFirstPartyApp } from './config/runtime';

installConsoleCapture();
restoreBestiaryRouteAfterLogin();
function installAtlasPageCacheWorker() {
  // No root-scope service worker on the API host: API access stays direct.
  if (isFirstPartyApp() || !('serviceWorker' in navigator)) return;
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
  const itemDatabaseOpen = specialWorkspace === 'itemdb' && can(authUser,'tab:itemdb');

  useEffect(() => {
    document.body.classList.toggle('itemdb-integrated', itemDatabaseOpen);
    return () => {
      document.body.classList.remove('itemdb-integrated');
    };
  }, [itemDatabaseOpen]);

  const handleSelectServer = (serverId: string) => {
    window.localStorage.setItem('active_server_id', serverId);
    setSelectedServer(serverId);
  };

  const handleResetServer = () => {
    window.localStorage.removeItem('active_server_id');
    setSelectedServer(null);
  };

  if (!selectedServer) {
    const requested=readBestiaryRoute(window.location.search);
    return <ServerSelect authUser={authUser} onSelect={handleSelectServer} requestedServerId={requested?.kind==='valid'?requested.server:undefined} />;
  }

  return (
    <>
      <App
        key={JSON.stringify([authUser.id,authUser.email,authUser.role,authUser.is_root_admin,authUser.permissions,selectedServer])}
        authUser={authUser}
        onLogout={onLogout}
        onResetServer={handleResetServer}
        activeServerId={selectedServer}
      />
      {itemDatabaseOpen ? (
        <div className="item-db-embedded">
          <ItemDatabasePage activeServerId={selectedServer} canEdit={can(authUser, 'resources:edit')} canManagePrices={can(authUser, 'prices:manage')} />
        </div>
      ) : null}
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <VersionReloadBanner />
    <AppErrorBoundary>
      <AuthGate>
        {(user, onLogout) => <ServerGate authUser={user} onLogout={onLogout} />}
      </AuthGate>
    </AppErrorBoundary>
  </React.StrictMode>
);
