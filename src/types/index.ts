// ===== Task Status =====
export type TaskStatus = 'queued' | 'loading' | 'success' | 'timeout' | 'failed' | 'cancelled';

// ===== Data Models =====
export type SeedBehavior = 'fixed' | 'random' | 'increment' | 'decrement';

export interface Session {
  id: string;
  workflowId: string;
  workflowName: string;
  displayName: string;
  seedBehavior: SeedBehavior;
  lastSeed: number;
  latentSettings: LatentSettings;
  createdAt: number;
  updatedAt: number;
}

export type ChatMessage =
  | { id: string; kind: 'text'; text: string; timestamp: number }
  | { id: string; kind: 'image'; imagePath: string; filename: string; timestamp: number };

export interface TaskGroup {
  id: string;
  sessionId: string;
  promptText: string;
  componentId: string;
  componentTitle: string;
  status: TaskStatus;
  queuePosition: number | null;
  createdAt: number;
  completedAt: number | null;
  messages: ChatMessage[];
}

/// A single entry in the global ComfyUI task queue
export interface QueueEntry {
  comfyuiTaskId: string;
  groupId: string;
  enqueuedAt: number;
}

// ===== Favorites =====

export interface FavoriteFolder {
  id: string;
  name: string;
  type: 'conversation' | 'image';
  isDefault: boolean;
  createdAt: number;
}

export interface FavoriteEntry {
  id: string;
  folderId: string;
  targetId: string; // TaskGroup.id or ChatMessage.id
  createdAt: number;
}

export interface FavoriteCounter {
  conversation: number;
  image: number;
}

// ===== ComfyUI Types =====
export interface WorkflowInfo {
  id: string;
  name: string;
  nodeCount: number;
  size?: number;
  rawJson?: Record<string, unknown> | null;
}

export interface ComponentInfo {
  id: string;
  title: string;
  type: string;
  widgetValues: unknown[];
}

// ===== Latent Settings =====
export interface LatentSettings {
  width: number;
  height: number;
  batch_size: number;
}

export const defaultLatentSettings: LatentSettings = {
  width: 1080,
  height: 1920,
  batch_size: 3,
};

// ===== Config =====
export interface AppConfig {
  serverHost: string;
  serverPort: number;
  timeoutMinutes: number;
  componentBlacklist: string[];
  componentWhitelist: string[];
  seedBlacklist: string[];
  imageColumns: number;
}

export const defaultConfig: AppConfig = {
  serverHost: '127.0.0.1',
  serverPort: 8188,
  timeoutMinutes: 10,
  componentBlacklist: [],
  componentWhitelist: [],
  seedBlacklist: [],
  imageColumns: 2,
};

// ===== Theme =====
export interface ThemeConfig {
  name: string;
  themeMode: 'light' | 'dark';
  primaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  secondaryTextColor: string;
  dividerColor: string;
  queuedColor: string;
  loadingColor: string;
  successColor: string;
  timeoutColor: string;
  failedColor: string;
  userBubbleBg: string;
  userBubbleText: string;
  assistantBubbleBg: string;
  assistantBubbleText: string;
  inputBg: string;
  inputBorder: string;
  sendButtonBg: string;
  sendButtonFg: string;
  sidebarBg: string;
  sidebarItemSelected: string;
}
