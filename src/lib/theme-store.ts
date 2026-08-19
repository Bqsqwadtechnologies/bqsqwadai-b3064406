import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type AppTheme = {
  id: string;
  background: string;
  primary: string;
  secondary: string;
  bubble: string;
  userBubble: string;
  aiBubble: string;
  button: string;
  wallpaper: string | null;
  opacity: number;
  brightness: number;
  blur: number;
  overlay: number;
};

export const DEFAULT_THEME: AppTheme = {
  id: 'dark',
  background: '#000000',
  primary: '#3B82F6',
  secondary: '#1E293B',
  bubble: '#1E293B',
  userBubble: '#3B82F6',
  aiBubble: '#1E293B',
  button: '#3B82F6',
  wallpaper: null,
  opacity: 1,
  brightness: 1,
  blur: 0,
  overlay: 0.5,
};

interface ThemeState {
  theme: AppTheme;
  setTheme: (theme: Partial<AppTheme>) => void;
  resetTheme: () => void;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: DEFAULT_THEME,
      setTheme: (newTheme: Partial<AppTheme>) =>
        set((state: ThemeState) => ({ theme: { ...state.theme, ...newTheme } })),
      resetTheme: () => set({ theme: DEFAULT_THEME }),
    }),
    {
      name: 'bq-theme-storage',
      storage: createJSONStorage(() => (typeof window !== 'undefined' ? localStorage : (null as any))),
      // Account isolation: The store is cleared on logout by AuthProvider
      // via localStorage.clear(), ensuring User A's theme doesn't leak to B.
    }
  )
);
