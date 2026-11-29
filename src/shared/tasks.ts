/** The built-in Task Manager: processes grouped by app, like Windows Task Manager. */

/** app: has a window; background: your own apps without one (tray apps like Steam or WhatsApp);
 *  service: runs for the whole PC (session 0); windows: part of Windows. */
export type TaskKind = 'app' | 'background' | 'service' | 'windows';

export interface TaskInfo {
  /** Process name without .exe (the group key, and what End task closes). */
  name: string;
  /** Friendly name for well-known programs ("chrome" → "Google Chrome"). */
  label: string;
  count: number;
  /** % of the whole machine (all threads), like Task Manager. */
  cpu: number;
  mem: number;
  kind: TaskKind;
  /** False when a window has stopped responding ("Not responding"). */
  responding: boolean;
  /** Part of Windows or ARC: can't be ended from here. */
  protected: boolean;
  /** Helper processes grouped in with this app (e.g. steamwebhelper under Steam). */
  parts?: string[];
}

export interface TaskList {
  /** null while the first CPU sample is being measured (CPU% needs two). */
  tasks: TaskInfo[] | null;
  at: number;
}

export interface EndTaskResult {
  ok: boolean;
  message: string;
  /** The polite close didn't work; offering Force end makes sense. */
  canForce?: boolean;
}

/** One process from the OS (cumulative CPU seconds; Windows extras when available). */
export interface ProcSample {
  pid: number;
  name: string;
  cpuSec: number;
  mem: number;
  window?: boolean;
  responding?: boolean;
  /** Already a CPU% (sources that report it directly instead of cumulative seconds). */
  cpuPct?: number;
  /** Windows session: 0 = services, 1+ = the signed-in user. */
  session?: number;
  /** The main window's title. */
  title?: string;
}

const FRIENDLY: Record<string, string> = {
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  opera: 'Opera',
  opera_gx: 'Opera GX',
  brave: 'Brave',
  explorer: 'Windows Explorer',
  spotify: 'Spotify',
  discord: 'Discord',
  steam: 'Steam',
  steamwebhelper: 'Steam (web helper)',
  code: 'Visual Studio Code',
  winword: 'Microsoft Word',
  excel: 'Microsoft Excel',
  powerpnt: 'Microsoft PowerPoint',
  outlook: 'Outlook',
  olk: 'Outlook',
  ms_teams: 'Microsoft Teams',
  teams: 'Microsoft Teams',
  onedrive: 'OneDrive',
  notepad: 'Notepad',
  vlc: 'VLC media player',
  epicgameslauncher: 'Epic Games Launcher',
  battle_net: 'Battle.net',
  'battle.net': 'Battle.net',
  obs64: 'OBS Studio',
  whatsapp: 'WhatsApp',
  zoom: 'Zoom',
  slack: 'Slack',
  taskmgr: 'Task Manager',
  systemsettings: 'Settings',
  xboxpcapp: 'Xbox',
  socialclubhelper: 'Rockstar Games Launcher',
  robloxplayerbeta: 'Roblox',
  armourycrate: 'Armoury Crate',
  'superhuman.webui': 'Grammarly',
  razerappengine: 'Razer Synapse',
  crosshairx: 'Crosshair X',
  snippingtool: 'Snipping Tool',
  'whatsapp.root': 'WhatsApp',
  'tailscale-ipn': 'Tailscale',
  claude: 'Claude',
  msmpeng: 'Microsoft Defender',
  searchhost: 'Windows Search',
  svchost: 'Windows services host',
  dwm: 'Desktop Window Manager',
  audiodg: 'Windows audio',
  nvcontainer: 'NVIDIA Container',
  'nvidia share': 'NVIDIA Overlay',
  powershell: 'Windows PowerShell',
  cmd: 'Command Prompt',
  windowsterminal: 'Windows Terminal',
  node: 'Node.js',
  electron: 'ARC (Electron)',
  arc: 'ARC',
};

/** Core Windows processes shown under "Windows processes", like Task Manager does. */
const WINDOWS = new Set([
  'system',
  'registry',
  'smss',
  'csrss',
  'wininit',
  'winlogon',
  'services',
  'lsass',
  'svchost',
  'dwm',
  'fontdrvhost',
  'sihost',
  'ctfmon',
  'taskhostw',
  'runtimebroker',
  'searchhost',
  'searchindexer',
  'startmenuexperiencehost',
  'shellexperiencehost',
  'textinputhost',
  'securityhealthservice',
  'msmpeng',
  'spoolsv',
  'audiodg',
  'lsaiso',
  'memory compression',
  'conhost',
  'dllhost',
  'wudfhost',
  'smartscreen',
  'secure system',
]);

export function friendlyName(name: string): string {
  const key = name.toLowerCase().replace(/\.exe$/, '');
  return FRIENDLY[key] ?? name.replace(/\.exe$/i, '');
}

/** Windows' frame for Store apps (Settings, Calculator…): its window shows another app. */
const FRAME_HOST = 'applicationframehost';
/** Never grouped under another app (WebView2 belongs to whichever app uses it). */
const NEVER_PART = new Set(['msedgewebview2', 'crashpad_handler']);
/** What follows an app's own name in its helpers' names (steam → steamwebhelper). */
const HELPER_REST =
  /^([^a-z0-9]|(web|system|app)?(helper|service|tray|ft|updater?|update|crash(handler|reporter)|launcher|host|agent|engine|monitor|renderer|gpu|broker))/i;

/** Whether `child` looks like a helper of the app called `app` (by name). */
export function isHelperOf(child: string, app: string): boolean {
  const c = child.toLowerCase();
  const a = app.toLowerCase();
  if (a.length < 4 || c === a || !c.startsWith(a) || NEVER_PART.has(c)) return false;
  return HELPER_REST.test(c.slice(a.length));
}

/** Group a sample by process name, with CPU% from the change since the previous sample; then
 *  helpers go under their app, a Store app's frame shows the app's name, and your own windowless
 *  apps (tray apps) are kept apart from services, like Windows Task Manager. */
export function groupTasks(
  prev: ProcSample[],
  cur: ProcSample[],
  elapsedSec: number,
  threads: number,
  isProtected: (name: string) => boolean,
): TaskInfo[] {
  const before = new Map(prev.map((p) => [p.pid, p.cpuSec]));
  const groups = new Map<string, TaskInfo & { title?: string }>();
  for (const p of cur) {
    if (p.pid === 0 || /^(idle|system idle process)$/i.test(p.name)) continue;
    const name = p.name.replace(/\.exe$/i, '');
    const delta = Math.max(0, p.cpuSec - (before.get(p.pid) ?? p.cpuSec));
    const pct =
      p.cpuPct ?? (elapsedSec > 0 ? (delta / elapsedSec / Math.max(1, threads)) * 100 : 0);
    const key = name.toLowerCase();
    const g = groups.get(key);
    if (g) {
      g.cpu += pct;
      g.mem += p.mem;
      g.count += 1;
      if (p.window) g.kind = g.kind === 'windows' ? 'windows' : 'app';
      else if (g.kind === 'service' && p.session !== undefined && p.session > 0)
        g.kind = 'background';
      if (p.window && p.responding === false) g.responding = false;
      if (p.window && p.title && !g.title) g.title = p.title;
    } else {
      groups.set(key, {
        name,
        label: friendlyName(name),
        count: 1,
        cpu: pct,
        mem: p.mem,
        kind: WINDOWS.has(key)
          ? 'windows'
          : p.window
            ? 'app'
            : p.session === 0
              ? 'service'
              : 'background',
        responding: !(p.window && p.responding === false),
        protected: isProtected(name),
        ...(p.window && p.title ? { title: p.title } : {}),
      });
    }
  }

  // Helpers under their app: steamwebhelper → Steam, XboxPcAppFT → Xbox, opera_crashreporter → Opera.
  const keys = [...groups.keys()].sort((x, y) => x.length - y.length);
  for (const k of keys) {
    const child = groups.get(k);
    if (!child || child.kind === 'windows') continue;
    const parentKey = keys.find(
      (a) => a !== k && groups.has(a) && groups.get(a)?.kind !== 'windows' && isHelperOf(k, a),
    );
    const parent = parentKey ? groups.get(parentKey) : undefined;
    if (!parent) continue;
    parent.cpu += child.cpu;
    parent.mem += child.mem;
    parent.count += child.count;
    parent.parts = [...(parent.parts ?? []), child.name, ...(child.parts ?? [])];
    if (child.kind === 'app') parent.kind = 'app';
    else if (child.kind === 'background' && parent.kind === 'service') parent.kind = 'background';
    if (!child.responding) parent.responding = false;
    if (!parent.title && child.title) parent.title = child.title;
    groups.delete(k);
  }

  // A Store app's frame: show the app it holds, or fold it away if that app is already listed.
  const frame = groups.get(FRAME_HOST);
  if (frame?.title) {
    const shown = [...groups.values()].some(
      (g) =>
        g !== frame &&
        g.kind === 'app' &&
        (g.label.toLowerCase() === frame.title?.toLowerCase() ||
          g.title?.toLowerCase() === frame.title?.toLowerCase()),
    );
    if (shown) frame.kind = 'windows';
    else frame.label = frame.title;
  }

  return [...groups.values()].map((g) => {
    const out: TaskInfo & { title?: string } = {
      ...g,
      cpu: Math.round(Math.min(100, g.cpu) * 10) / 10,
    };
    delete out.title; // only used for grouping
    return out;
  });
}

export type TaskSort = 'name' | 'cpu' | 'mem';

export function sortTasks(list: TaskInfo[], by: TaskSort, desc: boolean): TaskInfo[] {
  const dir = desc ? -1 : 1;
  return [...list].sort((a, b) => {
    const v =
      by === 'name'
        ? a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })
        : by === 'cpu'
          ? a.cpu - b.cpu || a.mem - b.mem
          : a.mem - b.mem;
    return v * dir || a.label.localeCompare(b.label);
  });
}
