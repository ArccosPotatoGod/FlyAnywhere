import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { initStorage } from './store/storage';

async function bootstrap() {
  // Load persisted data from Capacitor Preferences before first render
  await initStorage();
  ReactDOM.createRoot(document.getElementById('root')!).render(<App />);
}

bootstrap();
