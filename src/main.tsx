import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { restoreFromPreferences, backupToPreferences } from './store/storage';

async function bootstrap() {
  // Restore from Preferences if localStorage was wiped (fresh install / update)
  await restoreFromPreferences();
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
  // Back up to Preferences after React mounts (Capacitor plugins available)
  backupToPreferences();
  // Also back up periodically (every 30s)
  setInterval(backupToPreferences, 30000);
}

bootstrap();
