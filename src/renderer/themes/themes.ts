import type { ThemeId } from '@shared/types';
import { THEME_TOKENS, hexToChannels, themeColors, type ThemeMode } from '@shared/design-tokens';

// The palettes live in shared (the phone uses them too); re-exported for existing imports.
export * from '@shared/design-tokens';

/** Swaps CSS variables only — components never change. */
export function applyTheme(
  id: ThemeId,
  root: HTMLElement = document.documentElement,
  mode: ThemeMode = 'dark',
): void {
  const systemDark =
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
  const colors = themeColors(id, mode, systemDark);
  for (const token of THEME_TOKENS) {
    root.style.setProperty(`--${token}`, hexToChannels(colors[token]));
  }
  root.dataset['theme'] = id;
  root.dataset['mode'] = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;
}
