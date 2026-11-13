import { useEffect, useState } from 'react';
import { useThemeStore } from '@/lib/theme-store';
import { useAuth } from '@/lib/auth-context';

export function ThemeManager() {
  const { theme, setTheme } = useThemeStore();
  const { profile } = useAuth();
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Sync profile theme to store on login
  useEffect(() => {
    // Only accept a theme object; a stray string would corrupt the store.
    if (profile?.theme && typeof profile.theme === 'object') {
      setTheme(profile.theme);
    }
  }, [profile?.uid, profile?.theme, setTheme]);

  useEffect(() => {

    const root = document.documentElement;

    // "System" follows the same light/dark surface and accent pair as Android.
    const prefersDark = systemDark;
    const activeTheme = theme.id === 'system' && prefersDark
      ? {
          ...theme,
          background: '#070A10',
          primary: darkSystemAccent(theme.primary),
          button: darkSystemAccent(theme.button),
          userBubble: darkSystemAccent(theme.userBubble),
          secondary: '#0D1119',
          bubble: '#0D1119',
          aiBubble: '#0D1119',
        }
      : theme;

    // Set custom properties
    root.style.setProperty('--background', activeTheme.background.startsWith('#') ? hexToOklch(activeTheme.background) : activeTheme.background);
    root.style.setProperty('--primary', activeTheme.primary.startsWith('#') ? hexToOklch(activeTheme.primary) : activeTheme.primary);
    root.style.setProperty('--secondary', activeTheme.secondary.startsWith('#') ? hexToOklch(activeTheme.secondary) : activeTheme.secondary);
    root.style.setProperty('--card', activeTheme.bubble.startsWith('#') ? hexToOklch(activeTheme.bubble) : activeTheme.bubble);
    root.style.setProperty('--popover', activeTheme.bubble.startsWith('#') ? hexToOklch(activeTheme.bubble) : activeTheme.bubble);

    // Add custom vars for chat bubbles
    root.style.setProperty('--user-bubble', activeTheme.userBubble.startsWith('#') ? hexToOklch(activeTheme.userBubble) : activeTheme.userBubble);
    root.style.setProperty('--ai-bubble', activeTheme.aiBubble.startsWith('#') ? hexToOklch(activeTheme.aiBubble) : activeTheme.aiBubble);
    root.style.setProperty('--radius', theme.id === 'custom' ? '1rem' : '0.75rem');

    // Resolve the actual appearance before first paint and on every theme change.
    const isDark =
      theme.id === 'system' ? prefersDark
      : theme.id === 'light' ? false
      : theme.id === 'dark' || theme.id === 'amoled' ? true
      : isDarkHex(theme.background); // Named palettes and custom colors follow their actual surface tone
    root.classList.toggle('dark', isDark);
    root.dataset.theme = isDark ? 'dark' : 'light';
    root.style.colorScheme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#000000' : '#ffffff');


    // Wallpaper logic
    const body = document.body;
    if (activeTheme.wallpaper) {
      body.style.backgroundImage = `url(${activeTheme.wallpaper})`;
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center';
      body.style.backgroundAttachment = 'fixed';
      body.style.backgroundRepeat = 'no-repeat';
      
      // Filter layer for brightness and blur would ideally be a pseudo-element or overlay div
      // but for simplicity we can use filter on body if it doesn't affect children too much,
      // or set a background color with opacity on a main wrapper.
    } else {
      body.style.backgroundImage = 'none';
    }
  }, [theme, systemDark]);

  return null;
}

function darkSystemAccent(lightHex: string): string {
  const palette: Record<string, string> = {
    '#1565c0': '#64b5f6',
    '#3949ab': '#9fa8da',
    '#6a1b9a': '#ce93d8',
    '#00695c': '#80cbc4',
    '#2e7d32': '#a5d6a7',
    '#8a4b00': '#ffd180',
    '#455a64': '#b0bec5',
  };
  return palette[lightHex.toLowerCase()] ?? lightHex;
}

// Simple hex to oklch converter for CSS vars
// This is a rough approximation as exact conversion is complex
// In a real app, we'd use a color library or pre-defined palette
function hexToOklch(hex: string): string {
  // If it's already oklch, return as is
  if (hex.startsWith('oklch')) return hex;
  
  // For the BQ Sqwad AI implementation, we'll use oklch directly in themes
  // but if a user picks a hex, we'll wrap it or just use it as is if CSS allows.
  // Tailwind v4 uses oklch by default, but standard hex still works in vars.
  return hex;
}


function isDarkHex(color: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) +
    0.0722 * (n & 255)) / 255;
  return lum < 0.5;
}
