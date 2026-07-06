import React from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import ConversationPage from './features/conversation/ConversationPage';
import ChatDetailPage from './features/chat_detail/ChatDetailPage';
import SettingsPage from './features/settings/SettingsPage';
import { useThemeStore } from './store/themeStore';

export default function App() {
  const themeMode = useThemeStore((s) => s.config.themeMode);

  return (
    <div data-theme={themeMode} style={{ height: '100vh' }}>
      <HashRouter>
        <Routes>
          <Route path="/" element={<ConversationPage />} />
          <Route path="/chat/:groupId" element={<ChatDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </HashRouter>
    </div>
  );
}
