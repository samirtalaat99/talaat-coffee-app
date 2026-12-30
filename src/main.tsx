import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker gracefully; never throw unhandled permission errors in restricted iframes
try {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Service worker registration blocked or unsupported; app still runs cleanly with local storage
    },
  });
} catch {
  // Safe ignore
}

createRoot(document.getElementById('root')!).render(<App />);
