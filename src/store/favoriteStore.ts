import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { FavoriteFolder, FavoriteEntry, FavoriteCounter } from '../types';
import { v4 as uuid } from 'uuid';
import { dualStorage, registerRehydrateCallback } from '../services/externalStorage';

interface FavoriteState {
  folders: FavoriteFolder[];
  entries: Record<string, FavoriteEntry[]>;
  counter: FavoriteCounter;

  createFolder: (type: 'conversation' | 'image', name?: string) => FavoriteFolder;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;

  addEntry: (folderId: string, targetId: string) => void;
  removeEntry: (targetId: string) => void;
  isFavorited: (targetId: string) => boolean;
  getFoldersByType: (type: 'conversation' | 'image') => FavoriteFolder[];

  removeEntriesForConversation: (groupId: string) => void;
}

const FAVORITES_KEY = 'fly-anytime-favorites';

function ensureDefaults(folders: FavoriteFolder[], counter: FavoriteCounter) {
  const result = [...folders];
  let c = { ...counter };
  if (!result.find((f) => f.type === 'conversation' && f.isDefault)) {
    result.push({ id: uuid(), name: '默认', type: 'conversation', isDefault: true, createdAt: Date.now() });
  }
  if (!result.find((f) => f.type === 'image' && f.isDefault)) {
    result.push({ id: uuid(), name: '默认', type: 'image', isDefault: true, createdAt: Date.now() });
  }
  if (!c.conversation) c.conversation = 1;
  if (!c.image) c.image = 1;
  return { folders: result, counter: c };
}

// Create initial default folders
const defaultConversationFolder: FavoriteFolder = { id: uuid(), name: '默认', type: 'conversation', isDefault: true, createdAt: Date.now() };
const defaultImageFolder: FavoriteFolder = { id: uuid(), name: '默认', type: 'image', isDefault: true, createdAt: Date.now() };

export const useFavoriteStore = create<FavoriteState>()(
  persist(
    (set, get) => ({
      folders: [defaultConversationFolder, defaultImageFolder],
      entries: {},
      counter: { conversation: 1, image: 1 },

      createFolder: (type, name) => {
        const state = get();
        const c = state.counter;
        const num = type === 'conversation' ? c.conversation : c.image;
        const folder: FavoriteFolder = {
          id: uuid(),
          name: name ?? `收藏夹${num}`,
          type,
          isDefault: false,
          createdAt: Date.now(),
        };
        set({
          folders: [...state.folders, folder],
          counter: {
            ...c,
            [type]: num + 1,
          },
        });
        return folder;
      },

      renameFolder: (id, name) => {
        set((s) => ({
          folders: s.folders.map((f) => (f.id === id ? { ...f, name } : f)),
        }));
      },

      deleteFolder: (id) => {
        set((s) => {
          const { [id]: _, ...rest } = s.entries;
          return {
            folders: s.folders.filter((f) => f.id !== id),
            entries: rest,
          };
        });
      },

      addEntry: (folderId, targetId) => {
        // Remove from any existing folder first (one target can only be in one folder)
        set((s) => {
          const newEntries = { ...s.entries };
          for (const fid of Object.keys(newEntries)) {
            newEntries[fid] = newEntries[fid].filter((e) => e.targetId !== targetId);
          }
          const entry: FavoriteEntry = { id: uuid(), folderId, targetId, createdAt: Date.now() };
          newEntries[folderId] = [...(newEntries[folderId] ?? []), entry];
          return { entries: newEntries };
        });
      },

      removeEntry: (targetId) => {
        set((s) => {
          const newEntries = { ...s.entries };
          for (const fid of Object.keys(newEntries)) {
            newEntries[fid] = newEntries[fid].filter((e) => e.targetId !== targetId);
          }
          return { entries: newEntries };
        });
      },

      isFavorited: (targetId) => {
        for (const entries of Object.values(get().entries)) {
          if (entries.some((e) => e.targetId === targetId)) return true;
        }
        return false;
      },

      getFoldersByType: (type) => get().folders.filter((f) => f.type === type),

      removeEntriesForConversation: (groupId) => {
        set((s) => {
          const newEntries = { ...s.entries };
          for (const fid of Object.keys(newEntries)) {
            newEntries[fid] = newEntries[fid].filter((e) => e.targetId !== groupId);
          }
          return { entries: newEntries };
        });
      },
    }),
    {
      name: FAVORITES_KEY,
      storage: createJSONStorage(() => dualStorage),
      merge: (persisted, current) => {
        const p = persisted as Partial<FavoriteState>;
        const { folders, counter } = ensureDefaults(p.folders ?? [], p.counter ?? { conversation: 1, image: 1 });
        return { ...current, ...p, folders, counter };
      },
    }
  )
);
registerRehydrateCallback(() => { useFavoriteStore.persist.rehydrate(); });
