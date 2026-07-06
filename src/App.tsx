import React, { useEffect, useRef } from 'react';
import { HashRouter, Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import { App } from '@capacitor/app';
import ConversationPage from './features/conversation/ConversationPage';
import ChatDetailPage from './features/chat_detail/ChatDetailPage';
import SettingsPage from './features/settings/SettingsPage';
import { useThemeStore } from './store/themeStore';

function BackButtonHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  const lastBackPress = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handler = App.addListener('backButton', ({ canGoBack }) => {
      // Check if overlays are open (sidebar, workflow-selector, component-picker)
      // ConversationPage dispatches a custom event with overlay state
      const overlayEl = document.querySelector('.overlay');
      if (overlayEl) {
        // Dismiss overlay by clicking it
        (overlayEl as HTMLElement).click();
        return;
      }

      // If on a sub-page, go back to home
      if (location.pathname !== '/') {
        navigate('/', { replace: true });
        return;
      }

      // On home page: double-press to exit
      const now = Date.now();
      if (now - lastBackPress.current < 2000) {
        App.exitApp();
      } else {
        lastBackPress.current = now;
        // Show toast via a custom event
        window.dispatchEvent(new CustomEvent('toast', { detail: { message: '再按一次返回键退出应用' } }));
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => {
          lastBackPress.current = 0;
        }, 2000);
      }
    });

    return () => {
      handler.remove();
    };
  }, [location.pathname, navigate]);

  return null;
}

export default function AppRoot() {
  const themeMode = useThemeStore((s) => s.config.themeMode);

  return (
    <div data-theme={themeMode} style={{ height: '100vh' }}>
      <HashRouter>
        <BackButtonHandler />
        <Routes>
          <Route path="/" element={<ConversationPage />} />
          <Route path="/chat/:groupId" element={<ChatDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </HashRouter>
    </div>
  );
}
