import { proseName } from '@shared/names';
import { useSettingsStore } from '@renderer/stores/settingsStore';

/** The assistant's name for interface text ("Alton"), from Settings › General. Read when the
 *  text renders; the screens that show it re-render when settings change. */
export const an = (): string => proseName(useSettingsStore.getState().settings.assistantName);
