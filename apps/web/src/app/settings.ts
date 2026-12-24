import { create } from 'zustand';

export const SETTINGS = ['environment', 'project', 'app'] as const;
export type SettingsTab = (typeof SETTINGS)[number];

/**
 * What new projects start with, what the open one has of its own, and how the app looks.
 * Which of these are open, if any: whoever needs one of them can send people right there.
 */
export const useSettings = create<{ readonly tab: SettingsTab | null; show: (tab: SettingsTab | null) => void }>()((set) => ({
  tab: null,
  show: (tab) => set({ tab }),
}));
