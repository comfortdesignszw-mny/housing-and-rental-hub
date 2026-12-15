import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/common/ErrorBoundary.tsx';
import {initializeDatabase} from './db/db';
import {firebaseSyncService} from './services/firebaseSync';
import './index.css';

// Eagerly open offline IndexedDB and start live cloud sync before first render for instant data display
void initializeDatabase();
firebaseSyncService.startPublicSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
