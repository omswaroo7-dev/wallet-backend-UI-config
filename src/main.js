import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { applyTypographyTokens, normalizeTypographyPreference, TYPOGRAPHY_DEFAULT } from './lib/typographyEngine.js';
import { applyThemeTokens } from './lib/themeEngine.js';
import { themeBridge } from './lib/bridge.js';
import { desktopBridge } from './platform/desktopBridge.ts';
import { runtimeConfig } from './config/runtime.ts';
import './styles.css';

console.info('[WALLET_BOOT] renderer entry loaded');

const safeErrorMessage = (error) => error instanceof Error ? error.message : 'Unknown renderer error.';

class WalletRenderBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    window.__walletRendererError = true;
    console.error(`[WALLET] Renderer error: ${safeErrorMessage(error)}`, info?.componentStack || '');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return React.createElement('main', { className: 'wallet-render-failure', role: 'alert' },
      React.createElement('section', null,
        React.createElement('strong', null, 'WALLET could not render this screen.'),
        React.createElement('p', null, 'The development console has the renderer error. Your WALLET data was not modified.'),
        React.createElement('button', { type: 'button', onClick: () => window.location.reload() }, 'Reload WALLET'),
      ),
    );
  }
}

const bootstrapStatus = document.getElementById('wallet-bootstrap-status');
const setBootstrapStatus = (message) => {
  if (!bootstrapStatus) return;
  const text = bootstrapStatus.querySelector('[data-wallet-bootstrap-text]');
  if (text) text.textContent = message;
};

const applyBootTheme = () => {
  try {
    const preference = themeBridge.loadSync();
    const safePreference = preference && typeof preference === 'object' ? preference : {};
    applyThemeTokens(safePreference);
  } catch (error) {
    console.warn(`[WALLET] Saved theme could not be applied during startup; using built-in colors. ${safeErrorMessage(error)}`);
  }
};


const applyBootTypography = () => {
  try { const prefs=JSON.parse(window.localStorage.getItem('wallet-ui-preferences-v1')||'{}'); applyTypographyTokens(normalizeTypographyPreference(prefs.typography)); }
  catch { applyTypographyTokens(TYPOGRAPHY_DEFAULT); }
};


function RendererReadyReporter({ rootElement }) {
  React.useLayoutEffect(() => {
    document.documentElement.dataset.walletRendererMounted = 'true';
    console.info('[WALLET_BOOT] React commit confirmed');
  }, []);

  React.useEffect(() => {
    void reportRendererReady(rootElement);
  }, [rootElement]);

  return null;
}

async function reportRendererReady(rootElement) {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const hasUi = rootElement.childElementCount > 0;
  if (!hasUi) {
    window.__walletRendererError = true;
    setBootstrapStatus('WALLET renderer did not mount. Check the startup terminal.');
  }
  const desktop = desktopBridge();
  console.info(`[WALLET_BOOT] preload bridge ${desktop?.runtime?.rendererReady ? 'ready' : 'missing'}`);
  if (desktop?.runtime?.rendererReady) {
    try {
      console.info('[WALLET_BOOT] sending renderer-ready IPC');
      await desktop.runtime.rendererReady({
        state: window.__walletRendererError ? 'error' : 'ready',
        hasUi,
        href: window.location.href.slice(0, 2048),
      });
      console.info('[WALLET_BOOT] renderer-ready IPC accepted');
    } catch (error) {
      window.__walletRendererError = true;
      setBootstrapStatus('WALLET renderer handshake failed. Check the startup terminal.');
      console.error(`[WALLET] Renderer readiness handshake failed. ${safeErrorMessage(error)}`);
    }
  }
  if (!window.__walletRendererError && hasUi) bootstrapStatus?.remove();
}

applyBootTheme();
applyBootTypography();
const desktop = desktopBridge();
if (desktop?.autopay) void desktop.autopay.configure(runtimeConfig.apiBaseUrl).catch(() => {});
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('WALLET root element was not found.');

try {
  console.info('[WALLET_BOOT] React root found; requesting render');
  createRoot(rootElement).render(
    React.createElement(WalletRenderBoundary, null,
      React.createElement(React.Fragment, null,
        React.createElement(RendererReadyReporter, { rootElement }),
        React.createElement(HashRouter, { future: { v7_startTransition: true, v7_relativeSplatPath: true } }, React.createElement(App)),
      ),
    ),
  );
  console.info('[WALLET_BOOT] React render requested');
} catch (error) {
  window.__walletRendererError = true;
  setBootstrapStatus('WALLET renderer failed to initialize. Check the startup terminal.');
  console.error(`[WALLET] Renderer initialization failed. ${safeErrorMessage(error)}`);
}
