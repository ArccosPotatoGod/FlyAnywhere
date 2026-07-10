import { useEffect, useRef } from 'react';
import { HashRouter, Routes, Route, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { App } from '@capacitor/app';
import ConversationPage from './features/conversation/ConversationPage';
import ChatDetailPage from './features/chat_detail/ChatDetailPage';
import SettingsPage from './features/settings/SettingsPage';
import FavoritePage from './features/favorites/FavoritePage';
import Sidebar from './features/sidebar/Sidebar';
import TopTabs from './components/TopTabs';
import TaskPoller from './services/TaskPoller';
import Overlay from './components/Overlay';
import { useSessionStore } from './store/sessionStore';
import { useThemeStore, applyThemeToDOM } from './store/themeStore';
import { Menu } from 'lucide-react';

function BackButtonHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  const lastBackPress = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    let handle: { remove: () => void } | null = null;

    App.addListener('backButton', () => {
      if (cancelled) return;
      const overlayEl = document.querySelector('.overlay');
      if (overlayEl) {
        (overlayEl as HTMLElement).click();
        return;
      }

      // If on a sub-page, go back to home
      if (location.pathname !== '/' && location.pathname !== '/favorites') {
        navigate('/', { replace: true });
        return;
      }

      // On home/favorites page: double-press to exit
      const now = Date.now();
      if (now - lastBackPress.current < 2000) {
        App.exitApp();
      } else {
        lastBackPress.current = now;
        window.dispatchEvent(new CustomEvent('toast', { detail: { message: '再按一次返回键退出应用' } }));
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => {
          lastBackPress.current = 0;
        }, 2000);
      }
    }).then((h) => {
      if (!cancelled) handle = h;
    });

    return () => {
      cancelled = true;
      handle?.remove();
    };
  }, [location.pathname, navigate]);

  return null;
}

function MainLayout() {
  const sidebarOpen = useSessionStore((s) => s.sidebarOpen);
  const setSidebarOpen = useSessionStore((s) => s.setSidebarOpen);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <header className="app-bar">
        <button className="icon-btn" onClick={() => setSidebarOpen(true)}>
          <Menu size={22} />
        </button>
        <TopTabs />
        <div style={{ width: 36 }} />
      </header>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <Outlet />
      </div>
      {sidebarOpen && (
        <>
          <Overlay onClick={() => setSidebarOpen(false)} />
          <Sidebar onClose={() => setSidebarOpen(false)} />
        </>
      )}
    </div>
  );
}

export default function AppRoot() {
  const themeConfig = useThemeStore((s) => s.config);

  useEffect(() => {
    applyThemeToDOM(themeConfig);
  }, []);

  return (
    <div data-theme={themeConfig.themeMode} style={{ height: '100%' }}>
      <HashRouter>
        <TaskPoller />
        <BackButtonHandler />
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<ConversationPage />} />
            <Route path="/favorites" element={<FavoritePage />} />
          </Route>
          <Route path="/chat/:groupId" element={<ChatDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </HashRouter>
    </div>
  );
}
