import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { ensureStoragePermission } from './services/externalStorage';

async function bootstrap() {
  // Request storage permissions early so external backup writes won't silently fail.
  // Don't block render if permission request fails (bridge may not be ready yet);
  // writeExternalBackup will retry on first state write.
  ensureStoragePermission().catch(() => {});
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
}

bootstrap();
