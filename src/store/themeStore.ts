import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { ThemeConfig } from '../types';
import { dualStorage, registerRehydrateCallback } from '../services/externalStorage';

const defaultLight: ThemeConfig = {
  name: 'Default Light',
  themeMode: 'light',
  primaryColor: '#4A90D9',
  backgroundColor: '#ffffff',
  surfaceColor: '#f5f5f5',
  textColor: '#1a1a2e',
  secondaryTextColor: '#999999',
  dividerColor: '#eeeeee',
  queuedColor: '#f5a623',
  loadingColor: '#4A90D9',
  successColor: '#4caf50',
  timeoutColor: '#ffc107',
  failedColor: '#f44336',
  userBubbleBg: '#4A90D9',
  userBubbleText: '#ffffff',
  assistantBubbleBg: '#f5f5f5',
  assistantBubbleText: '#1a1a2e',
  inputBg: '#ffffff',
  inputBorder: '#cccccc',
  sendButtonBg: '#4A90D9',
  sendButtonFg: '#ffffff',
  sidebarBg: '#f8f9fa',
  sidebarItemSelected: '#e8f0fe',
};

interface ThemeState {
  config: ThemeConfig;
  setTheme: (config: ThemeConfig) => void;
  applyPreset: (name: string) => void;
  exportJSON: () => string;
  importJSON: (json: string) => void;
}

const THEME_KEY = 'fly-anytime-theme';

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      config: defaultLight,

      setTheme: (config) => {
        set({ config });
        applyThemeToDOM(config);
      },

      applyPreset: (name) => {
        const config: ThemeConfig = name === 'dark'
          ? { ...defaultLight, name: 'Default Dark', themeMode: 'dark', primaryColor: '#6DB3F8' }
          : defaultLight;
        set({ config });
        applyThemeToDOM(config);
      },

      exportJSON: () => JSON.stringify(get().config, null, 2),

      importJSON: (json) => {
        try {
          const config = JSON.parse(json) as ThemeConfig;
          set({ config });
          applyThemeToDOM(config);
        } catch { /* invalid JSON, ignore */ }
      },
    }),
    { name: THEME_KEY, storage: createJSONStorage(() => dualStorage) }
  )
);
registerRehydrateCallback(() => { useThemeStore.persist.rehydrate(); });

export function applyThemeToDOM(config: ThemeConfig) {
  const root = document.documentElement;
  root.setAttribute('data-theme', config.themeMode);
  root.style.setProperty('--primary', config.primaryColor);
  root.style.setProperty('--bg', config.backgroundColor);
  root.style.setProperty('--surface', config.surfaceColor);
  root.style.setProperty('--text', config.textColor);
  root.style.setProperty('--text-secondary', config.secondaryTextColor);
  root.style.setProperty('--divider', config.dividerColor);
  root.style.setProperty('--queued', config.queuedColor);
  root.style.setProperty('--loading', config.loadingColor);
  root.style.setProperty('--success', config.successColor);
  root.style.setProperty('--timeout', config.timeoutColor);
  root.style.setProperty('--failed', config.failedColor);
  root.style.setProperty('--user-bubble-bg', config.userBubbleBg);
  root.style.setProperty('--user-bubble-text', config.userBubbleText);
  root.style.setProperty('--assistant-bubble-bg', config.assistantBubbleBg);
  root.style.setProperty('--assistant-bubble-text', config.assistantBubbleText);
  root.style.setProperty('--input-bg', config.inputBg);
  root.style.setProperty('--input-border', config.inputBorder);
  root.style.setProperty('--send-btn-bg', config.sendButtonBg);
  root.style.setProperty('--send-btn-fg', config.sendButtonFg);
  root.style.setProperty('--sidebar-bg', config.sidebarBg);
  root.style.setProperty('--sidebar-selected', config.sidebarItemSelected);
}
