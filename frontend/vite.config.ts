import { defineConfig, loadEnv, type Plugin } from 'vite';
import { randomUUID } from 'node:crypto';
import react from '@vitejs/plugin-react';

function staticBuildManifest(version: string): Plugin {
  return {
    name: 'cubix-static-build-manifest',
    apply: 'build',
    generateBundle() {
      // Emitted in the same Rollup output as the bundle containing this ID.
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version }) + '\n'
      });
    }
  };
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backendTarget = env.VITE_BACKEND_TARGET || 'http://127.0.0.1:8000';
  const port = Number(env.VITE_PORT || 5173);

  // Unique for every production artifact (including rebuilding one Git
  // revision with different configuration). The optional Git prefix simply
  // makes it easier to correlate a bundle with a deployment.
  const revision = process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? '';
  const prefix = /^[a-fA-F0-9]{7,64}$/.test(revision) ? revision.slice(0, 12) + '-' : '';
  const buildId = command === 'build' ? prefix + randomUUID() : 'dev';

  return {
    plugins: [react(), staticBuildManifest(buildId)],
    define: { __CUBIX_BUILD_ID__: JSON.stringify(buildId) },
    cacheDir: './.vite_cache',
    server: {
      port,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true
        }
      }
    },
    test: {
      environment: 'jsdom'
    }
  };
});
