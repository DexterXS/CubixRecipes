import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles.css';
import './styles/nei.css';
import './styles/mobile.css';
import './styles/mobile-craft-icons.css';
import './styles/mobile-shell.css';
import './styles/item-database.css';
import './styles/icon-placement.css';
import { installConsoleCapture } from './services/debugLog';
import { AuthGate } from './auth/AuthGate';
import { ServerGate } from './auth/ServerGate';
import { VersionReloadBanner } from './components/VersionReloadBanner';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { restoreBestiaryRouteAfterLogin } from './features/bestiary/routes';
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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <VersionReloadBanner />
    <AppErrorBoundary>
      <AuthGate>
        {(user, onLogout, verifySession) => <ServerGate authUser={user} onLogout={onLogout} verifySession={verifySession}/>}
      </AuthGate>
    </AppErrorBoundary>
  </React.StrictMode>
);
