import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import { App } from './App';
import { StoreProvider } from './state/StoreContext';
import { ToastProvider } from './components/Toasts';
import { ConfirmProvider } from './components/Confirm';
import { registerServiceWorker } from './core/offline';

const container = document.getElementById('root');
if (!container) throw new Error('No #root element in the page');

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <ToastProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ToastProvider>
    </StoreProvider>
  </StrictMode>,
);

registerServiceWorker();
