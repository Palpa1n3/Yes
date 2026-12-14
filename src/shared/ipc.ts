/** Single source of truth for renderer <-> main communication.
 *  Both the preload bridge and main handlers import from here. */
import type { ModKeyId, ModKeyStatus } from './mod-keys';
import type { CanonicalCommand, CommandResult } from './commands';
import type { WeatherData, WeatherPlace } from './weather';
import type {
  AiStatus,
  AiTestResult,
  ToolOutcome,
  TimerInfo,
  RoutineProgress,
  AppCommand,
  AppEntry,
  AppInfo,
  FolderInfo,
  DownloadItem,
  FolderSize,
  InstalledApp,
  LatencyResult,
  NetworkDetails,
  UserFolder,
  StoredMessage,
  AssistantResponse,
  Settings,
  StreamChunk,
  SystemInfo,
  SystemStats,
  TelemetryDetail,
  UserMessage,
  WindowStatePayload,
} from './types';
import type { Routine } from './routines';
import type { FishKeyResult, VoiceStatus } from './voice';
import type { ChatMeta, ChatsState } from './chats';
import type { NotesOp, NotesState } from './notes';
import type { NowPlaying } from './media';
import type { CleanupId, CleanupResult, CleanupScan } from './cleanup';
import type { GamingStatus, DownloadStatus } from './gaming';
import type { LinkPreview } from './preview';
import type { ClipItem } from './clipboard';
import type { HealthAlert } from './health';
import type { EmailConnectResult, EmailState } from './email';
import type { UpdateState } from './updates';
import type { AgentStatus } from './agent';
import type { UsageSummary } from './usage';
import type { CountAction, CountResult, LightsResult, LightsStatus } from './lights';
import type { HardwareStatus, PerfMode } from './hardware';
import type { ProjectAction, TaskAction, WorkResult, WorkState } from './work';
import type { Suggestion } from './initiative';
import type { ActionRecord } from './audit';
import type { EndTaskResult, TaskList } from './tasks';
import type { CalEvent, CalendarState, CalendarUrlResult } from './calendar';

export const IPC = {
  desk: {
    get: 'desk:get',
    action: 'desk:action',
    hits: 'desk:hits',
    resize: 'desk:resize',
    onSnapshot: 'desk:snapshot',
    displays: 'desk:displays',
    wallpapers: 'desk:wallpapers',
    setWallpaper: 'desk:set-wallpaper',
  },
  keys: {
    status: 'keys:status',
    set: 'keys:set',
    clear: 'keys:clear',
  },
  mods: {
    status: 'mods:status',
    list: 'mods:list',
    setKey: 'mods:set-key',
    clearKey: 'mods:clear-key',
    openKeyPage: 'mods:key-page',
    check: 'mods:check',
    update: 'mods:update',
    updateAll: 'mods:update-all',
    open: 'mods:open',
    diagnose: 'mods:diagnose',
    cancel: 'mods:cancel',
    loadOrder: 'mods:load-order',
    setOrder: 'mods:set-order',
    resetOrder: 'mods:reset-order',
    fixes: 'mods:fixes',
    autofix: 'mods:autofix',
    undoFix: 'mods:undo-fix',
    setAutoFix: 'mods:set-auto-fix',
    outdated: 'mods:outdated',
    remove: 'mods:remove',
    restore: 'mods:restore',
    vortexState: 'mods:vortex-state',
    vortexSync: 'mods:vortex-sync',
    recommend: 'mods:recommend',
    hideRec: 'mods:hide-rec',
    install: 'mods:install',
    setShowAdult: 'mods:show-adult',
    deps: 'mods:deps',
    installDeps: 'mods:install-deps',
  },
  minecraft: {
    profiles: 'minecraft:profiles',
    scan: 'minecraft:scan',
    checkUpdates: 'minecraft:check-updates',
    setEnabled: 'minecraft:set-enabled',
    update: 'minecraft:update',
    updateAll: 'minecraft:update-all',
    addMissing: 'minecraft:add-missing',
    fixAll: 'minecraft:fix-all',
    history: 'minecraft:history',
    undo: 'minecraft:undo',
  },
  smarthome: {
    status: 'smarthome:status',
    set: 'smarthome:set',
    clear: 'smarthome:clear',
  },
  discord: {
    status: 'discord:status',
    set: 'discord:set',
    clear: 'discord:clear',
  },
  approval: {
    answer: 'approval:answer',
    onRequest: 'approval:request',
    onResolved: 'approval:resolved',
  },
  remote: {
    status: 'remote:status',
    newCode: 'remote:new-code',
    forget: 'remote:forget',
    reply: 'remote:reply',
    progress: 'remote:progress',
  },
  initiative: {
    onSuggest: 'initiative:suggest',
  },
  agent: {
    status: 'agent:status',
    start: 'agent:start',
    stop: 'agent:stop',
    pause: 'agent:pause',
    answer: 'agent:answer',
    interrupted: 'agent:interrupted',
    resume: 'agent:resume',
    dismissInterrupted: 'agent:dismiss-interrupted',
    onChange: 'agent:changed',
  },
  window: {
    minimize: 'window:minimize',
    toggleMaximize: 'window:toggle-maximize',
    close: 'window:close',
    setAlwaysOnTop: 'window:set-always-on-top',
    setCompact: 'window:set-compact',
    peek: 'window:peek',
    getState: 'window:get-state',
    onState: 'window:state',
  },
  system: {
    getStats: 'system:get-stats',
    getInfo: 'system:get-info',
    setDetail: 'system:set-detail',
    onStats: 'system:stats',
  },
  assistant: {
    send: 'assistant:send',
    cancel: 'assistant:cancel',
    toolResult: 'assistant:tool-result',
    reset: 'assistant:reset',
    rewind: 'assistant:rewind',
    onStream: 'assistant:stream',
  },
  commands: {
    execute: 'commands:execute',
  },
  settings: {
    get: 'settings:get',
    set: 'settings:set',
    onChange: 'settings:changed',
  },
  apps: {
    list: 'apps:list',
    installed: 'apps:installed',
    save: 'apps:save',
    remove: 'apps:remove',
    folders: 'apps:folders',
    openFolder: 'apps:open-folder',
  },
  weather: {
    get: 'weather:get',
    refresh: 'weather:refresh',
    search: 'weather:search',
    onChange: 'weather:changed',
  },
  previews: {
    get: 'previews:get',
  },
  updates: {
    state: 'updates:state',
    check: 'updates:check',
    install: 'updates:install',
    rollback: 'updates:rollback',
    onChange: 'updates:changed',
  },
  email: {
    state: 'email:state',
    refresh: 'email:refresh',
    connect: 'email:connect',
    disconnect: 'email:disconnect',
    onChange: 'email:changed',
  },
  clipboard: {
    list: 'clipboard:list',
    copy: 'clipboard:copy',
    remove: 'clipboard:remove',
    clear: 'clipboard:clear',
    read: 'clipboard:read',
    onChange: 'clipboard:changed',
    onHealth: 'clipboard:health-alert',
  },
  gaming: {
    status: 'gaming:status',
    start: 'gaming:start',
    stop: 'gaming:stop',
    onChange: 'gaming:changed',
    download: 'gaming:download',
    downloadStatus: 'gaming:download-status',
    onDownload: 'gaming:download-changed',
  },
  cleanup: {
    scan: 'cleanup:scan',
    run: 'cleanup:run',
    openWindowsTool: 'cleanup:open-windows-tool',
  },
  media: {
    get: 'media:get',
    onChange: 'media:changed',
  },
  notes: {
    state: 'notes:state',
    apply: 'notes:apply',
    shifts: 'notes:shifts',
    onChange: 'notes:changed',
  },
  calendar: {
    get: 'calendar:get',
    refresh: 'calendar:refresh',
    setUrl: 'calendar:set-url',
    clearUrl: 'calendar:clear-url',
    onChange: 'calendar:changed',
    onReminder: 'calendar:reminder',
  },
  tasks: {
    list: 'tasks:list',
    end: 'tasks:end',
  },
  voice: {
    status: 'voice:status',
    setFishKey: 'voice:set-fish-key',
    clearFishKey: 'voice:clear-fish-key',
    speak: 'voice:speak',
    transcribe: 'voice:transcribe',
    prepare: 'voice:prepare',
    onStatus: 'voice:status-changed',
  },
  routines: {
    list: 'routines:list',
    save: 'routines:save',
    remove: 'routines:remove',
    history: 'routines:history',
    restore: 'routines:restore',
    check: 'routines:check',
    share: 'routines:share',
    openShared: 'routines:open-shared',
    stop: 'routines:stop',
    startup: 'routines:startup',
    onChange: 'routines:changed',
    onProgress: 'routines:progress',
  },
  skyrim: {
    status: 'skyrim:status',
    play: 'skyrim:play',
    openVortex: 'skyrim:open-vortex',
    getSkse: 'skyrim:get-skse',
    listFind: 'skyrim:list-find',
    listChoose: 'skyrim:list-choose',
    listStart: 'skyrim:list-start',
    listCancel: 'skyrim:list-cancel',
    listView: 'skyrim:list-view',
    checkUpdates: 'skyrim:check-updates',
    pickFolder: 'skyrim:pick-folder',
    describe: 'skyrim:describe',
    pluginPlan: 'skyrim:plugin-plan',
    fixPlugin: 'skyrim:fix-plugin',
  },
  search: {
    query: 'search:query',
  },
  library: {
    state: 'library:state',
    refresh: 'library:refresh',
    add: 'library:add',
    remove: 'library:remove',
    openFolder: 'library:open-folder',
    onChange: 'library:on-change',
  },
  sorter: {
    status: 'sorter:status',
    switchAccount: 'sorter:switch-account',
    importPasted: 'sorter:import-pasted',
    artistSongs: 'sorter:artist-songs',
    connect: 'sorter:connect',
    disconnect: 'sorter:disconnect',
    playlists: 'sorter:playlists',
    start: 'sorter:start',
    resume: 'sorter:resume',
    save: 'sorter:save',
    discard: 'sorter:discard',
    suggest: 'sorter:suggest',
    create: 'sorter:create',
    play: 'sorter:play',
    openPlaylist: 'sorter:open-playlist',
    image: 'sorter:image',
  },
  clean: {
    games: 'clean:games',
    scan: 'clean:scan',
    prepare: 'clean:prepare',
    quarantine: 'clean:quarantine',
    history: 'clean:history',
    restore: 'clean:restore',
  },
  installed: {
    view: 'installed:view',
    checkup: 'installed:checkup',
    checkUpdates: 'installed:check-updates',
    switchOff: 'installed:switch-off',
    switchOn: 'installed:switch-on',
    takeOut: 'installed:take-out',
    update: 'installed:update',
    rdr2Remove: 'installed:rdr2-remove',
  },
  browse: {
    games: 'browse:games',
    search: 'browse:search',
    details: 'browse:details',
    compat: 'browse:compat',
    find: 'browse:find',
    basket: 'browse:basket',
    basketGet: 'browse:basket-get',
    image: 'browse:image',
    open: 'browse:open',
    download: 'browse:download',
    downloads: 'browse:downloads',
    cancel: 'browse:cancel',
    retry: 'browse:retry',
    forget: 'browse:forget',
    showFile: 'browse:show-file',
    onDownloads: 'browse:on-downloads',
    plan: 'browse:plan',
    choose: 'browse:choose',
    install: 'browse:install',
    cancelPlan: 'browse:cancel-plan',
  },
  sotf: {
    status: 'sotf:status',
    toggle: 'sotf:toggle',
    find: 'sotf:find',
    openPage: 'sotf:open-page',
    pickFolder: 'sotf:pick-folder',
    listFind: 'sotf:list-find',
    listChoose: 'sotf:list-choose',
    listStart: 'sotf:list-start',
    listCancel: 'sotf:list-cancel',
    listView: 'sotf:list-view',
    listInstall: 'sotf:list-install',
    checkUpdates: 'sotf:check-updates',
  },
  rdr2: {
    status: 'rdr2:status',
    toggle: 'rdr2:toggle',
    online: 'rdr2:online',
    pickFolder: 'rdr2:pick-folder',
    openFolder: 'rdr2:open-folder',
    fromNexus: 'rdr2:from-nexus',
    fromDownloads: 'rdr2:from-downloads',
    pickFile: 'rdr2:pick-file',
    install: 'rdr2:install',
    cancel: 'rdr2:cancel',
    installed: 'rdr2:installed',
    remove: 'rdr2:remove',
    progress: 'rdr2:progress',
    scriptHookInfo: 'rdr2:scripthook-info',
    getScriptHook: 'rdr2:get-scripthook',
    allowWrites: 'rdr2:allow-writes',
    listFind: 'rdr2:list-find',
    listChoose: 'rdr2:list-choose',
    listStart: 'rdr2:list-start',
    listCancel: 'rdr2:list-cancel',
    listView: 'rdr2:list-view',
    listInstall: 'rdr2:list-install',
    checkUpdates: 'rdr2:check-updates',
    describe: 'rdr2:describe',
  },
  life: {
    state: 'life:state',
    save: 'life:save',
    remove: 'life:remove',
    addShift: 'life:add-shift',
    readRota: 'life:read-rota',
    addShifts: 'life:add-shifts',
  },
  work: {
    state: 'work:state',
    add: 'work:add',
    task: 'work:task',
    project: 'work:project',
    startProject: 'work:start-project',
    pickFiles: 'work:pick-files',
    openFolder: 'work:open-folder',
  },
  hardware: {
    status: 'hardware:status',
    mode: 'hardware:mode',
    plan: 'hardware:plan',
    gpuPower: 'hardware:gpu-power',
    pcMode: 'hardware:pc-mode',
  },
  lights: {
    status: 'lights:status',
    act: 'lights:act',
    priority: 'lights:priority',
    zoneSize: 'lights:zone-size',
    count: 'lights:count',
  },
  timers: {
    list: 'timers:list',
    add: 'timers:add',
    cancel: 'timers:cancel',
    snooze: 'timers:snooze',
    onChange: 'timers:changed',
    onRing: 'timers:ring',
  },
  ai: {
    status: 'ai:status',
    setKey: 'ai:set-key',
    clearKey: 'ai:clear-key',
    test: 'ai:test',
    localModels: 'ai:local-models',
    usage: 'ai:usage',
  },
  network: {
    details: 'network:details',
    latency: 'network:latency',
  },
  storage: {
    downloads: 'storage:downloads',
    scan: 'storage:scan',
    reveal: 'storage:reveal',
    openSpecial: 'storage:open-special',
  },
  chats: {
    state: 'chats:state',
    open: 'chats:open',
    create: 'chats:create',
    save: 'chats:save',
    rename: 'chats:rename',
    setPinned: 'chats:set-pinned',
    setResearch: 'chats:set-research',
    remove: 'chats:remove',
    search: 'chats:search',
    exportMd: 'chats:export',
    onChange: 'chats:changed',
  },
  app: {
    reportState: 'app:report-state',
    onCommand: 'app:command',
    openUrl: 'app:open-url',
    getInfo: 'app:get-info',
    openPath: 'app:open-path',
    resetSettings: 'app:reset-settings',
    pickSourceDir: 'app:pick-source-dir',
    logs: 'app:logs',
    history: 'app:history',
    clearHistory: 'app:clear-history',
    backups: 'app:backups',
    backupNow: 'app:backup-now',
    restore: 'app:restore',
    plugins: 'app:plugins',
  },
  offsite: {
    status: 'offsite:status',
    pickFolder: 'offsite:pick-folder',
    run: 'offsite:run',
    newCode: 'offsite:new-code',
    restore: 'offsite:restore',
    turnOff: 'offsite:turn-off',
  },
} as const;

/** Request/response channels (ipcRenderer.invoke <-> ipcMain.handle). */
export interface InvokeMap {
  [IPC.window.getState]: { args: []; result: WindowStatePayload };
  [IPC.system.getStats]: { args: []; result: SystemStats };
  [IPC.system.getInfo]: { args: []; result: SystemInfo };
  [IPC.assistant.send]: { args: [msg: UserMessage]; result: AssistantResponse };
  [IPC.commands.execute]: { args: [cmd: CanonicalCommand]; result: CommandResult };
  [IPC.settings.get]: { args: []; result: Settings };
  [IPC.settings.set]: { args: [patch: Partial<Settings>]; result: undefined };
  [IPC.chats.state]: { args: []; result: ChatsState };
  [IPC.chats.open]: { args: [id: string]; result: StoredMessage[] };
  [IPC.chats.create]: { args: [research: boolean]; result: ChatMeta };
  [IPC.chats.rename]: { args: [id: string, title: string]; result: ChatsState };
  [IPC.chats.setPinned]: { args: [id: string, pinned: boolean]; result: ChatsState };
  [IPC.chats.setResearch]: { args: [id: string, research: boolean]; result: ChatsState };
  [IPC.chats.remove]: { args: [id: string]; result: ChatsState };
  [IPC.chats.search]: { args: [query: string]; result: string[] };
  [IPC.chats.exportMd]: { args: [id: string]; result: { ok: boolean; message: string } };
  [IPC.ai.status]: { args: []; result: AiStatus };
  [IPC.timers.list]: { args: []; result: TimerInfo[] };
  [IPC.lights.status]: { args: []; result: LightsStatus };
  [IPC.hardware.status]: { args: []; result: HardwareStatus };
  [IPC.skyrim.status]: { args: []; result: import('./skyrim').SkyrimStatus };
  [IPC.skyrim.play]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.skyrim.openVortex]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.skyrim.getSkse]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.skyrim.listFind]: { args: [text: string]; result: import('./rdr2').BatchView };
  [IPC.skyrim.listChoose]: {
    args: [key: string, pick: { modId?: number } | 'install' | 'skip'];
    result: import('./rdr2').BatchView;
  };
  [IPC.skyrim.listStart]: { args: []; result: import('./rdr2').BatchView };
  [IPC.skyrim.listCancel]: { args: []; result: import('./rdr2').BatchView };
  [IPC.skyrim.listView]: { args: []; result: import('./rdr2').BatchView };
  [IPC.skyrim.checkUpdates]: { args: []; result: import('./rdr2').BatchView };
  [IPC.skyrim.pickFolder]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.skyrim.describe]: { args: []; result: Record<string, string> };
  [IPC.skyrim.pluginPlan]: { args: []; result: import('./skyrim').PluginFix[] };
  [IPC.skyrim.fixPlugin]: {
    args: [folder: string, action: 'update' | 'off'];
    result: import('./rdr2').Rdr2Result;
  };
  [IPC.sotf.status]: { args: []; result: import('./sotf').SotfStatus };
  [IPC.sotf.toggle]: { args: [id: string, on: boolean]; result: import('./rdr2').Rdr2Result };
  [IPC.sotf.find]: { args: [name: string]; result: import('./rdr2').Rdr2Result };
  [IPC.sotf.openPage]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.sotf.pickFolder]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.sotf.listFind]: { args: [text: string]; result: import('./rdr2').BatchView };
  [IPC.sotf.listChoose]: {
    args: [key: string, pick: { modId?: number; repo?: string } | 'install' | 'skip'];
    result: import('./rdr2').BatchView;
  };
  [IPC.sotf.listStart]: { args: []; result: import('./rdr2').BatchView };
  [IPC.sotf.listCancel]: { args: []; result: import('./rdr2').BatchView };
  [IPC.sotf.listView]: { args: []; result: import('./rdr2').BatchView };
  [IPC.sotf.listInstall]: {
    args: [];
    result: { result: import('./rdr2').Rdr2Result; view: import('./rdr2').BatchView };
  };
  [IPC.sotf.checkUpdates]: { args: []; result: import('./rdr2').BatchView };
  [IPC.search.query]: { args: [q: string]; result: import('./search').DataHit[] };
  [IPC.library.state]: { args: []; result: import('./game-library').LibraryState };
  [IPC.library.refresh]: { args: []; result: import('./game-library').LibraryState };
  [IPC.library.add]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.library.remove]: { args: [key: string]; result: import('./rdr2').Rdr2Result };
  [IPC.library.openFolder]: { args: [key: string]; result: import('./rdr2').Rdr2Result };
  [IPC.installed.view]: { args: []; result: import('./mod-install').InstalledView };
  [IPC.installed.checkup]: { args: []; result: import('./mod-checkup').GameCheck[] };
  [IPC.installed.checkUpdates]: { args: []; result: import('./mod-install').InstalledView };
  [IPC.installed.switchOff]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.installed.switchOn]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.installed.takeOut]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.installed.update]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.installed.rdr2Remove]: { args: [name: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.games]: { args: []; result: import('./mod-sources').BrowseGame[] };
  [IPC.browse.search]: {
    args: [
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      text: string,
      sort: import('./mod-sources').BrowseSort,
      page: number,
    ];
    result: import('./mod-sources').BrowseResult;
  };
  [IPC.browse.details]: {
    args: [gameKey: string, source: import('./mod-sources').ModSourceId, id: string];
    result: import('./mod-sources').ModDetails;
  };
  [IPC.browse.find]: {
    args: [gameKey: string, wish: string];
    result: import('./mod-finder').FindResult;
  };
  [IPC.browse.basket]: {
    args: [gameKey: string, items: import('./basket').BasketItem[]];
    result: import('./basket').BasketPlan;
  };
  [IPC.browse.basketGet]: {
    args: [gameKey: string, entries: import('./basket').BasketEntry[]];
    result: import('./rdr2').Rdr2Result;
  };
  [IPC.browse.compat]: {
    args: [gameKey: string, source: import('./mod-sources').ModSourceId, id: string];
    result: import('./compat').CompatReport;
  };
  [IPC.browse.image]: { args: [url: string]; result: string | null };
  [IPC.browse.open]: { args: [url: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.download]: {
    args: [
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      modId: string,
      fileId: string,
      modName: string,
    ];
    result: import('./rdr2').Rdr2Result;
  };
  [IPC.browse.downloads]: { args: []; result: import('./mod-downloads').ModDownload[] };
  [IPC.browse.cancel]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.retry]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.forget]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.showFile]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.plan]: { args: [downloadId: string]; result: import('./mod-install').ModInstallPlan };
  [IPC.browse.choose]: {
    args: [planId: string, choice?: string];
    result: import('./mod-install').ModInstallPlan;
  };
  [IPC.browse.install]: { args: [planId: string]; result: import('./rdr2').Rdr2Result };
  [IPC.browse.cancelPlan]: { args: [planId: string]; result: undefined };
  [IPC.rdr2.describe]: { args: []; result: Record<string, string> };
  [IPC.rdr2.status]: { args: []; result: import('./rdr2').Rdr2Status };
  [IPC.rdr2.toggle]: { args: [id: string, on: boolean]; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.online]: { args: [ready: boolean]; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.pickFolder]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.openFolder]: { args: []; result: undefined };
  [IPC.rdr2.fromNexus]: { args: [input: string]; result: import('./rdr2').Rdr2Prepared };
  [IPC.rdr2.fromDownloads]: { args: []; result: import('./rdr2').Rdr2Prepared };
  [IPC.rdr2.pickFile]: { args: []; result: import('./rdr2').Rdr2Prepared };
  [IPC.rdr2.install]: { args: [id: string]; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.cancel]: { args: [id: string]; result: undefined };
  [IPC.rdr2.installed]: { args: []; result: import('./rdr2').Rdr2Installed[] };
  [IPC.rdr2.remove]: { args: [name: string]; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.progress]: { args: []; result: { name: string; pct: number } | null };
  [IPC.rdr2.scriptHookInfo]: { args: []; result: import('./rdr2').ScriptHookInfo };
  [IPC.rdr2.getScriptHook]: { args: []; result: import('./rdr2').Rdr2Prepared };
  [IPC.rdr2.allowWrites]: { args: []; result: import('./rdr2').Rdr2Result };
  [IPC.rdr2.listFind]: { args: [text: string]; result: import('./rdr2').BatchView };
  [IPC.rdr2.listChoose]: {
    args: [key: string, pick: { modId?: number; repo?: string } | 'install' | 'skip'];
    result: import('./rdr2').BatchView;
  };
  [IPC.rdr2.listStart]: { args: []; result: import('./rdr2').BatchView };
  [IPC.rdr2.listCancel]: { args: []; result: import('./rdr2').BatchView };
  [IPC.rdr2.listView]: { args: []; result: import('./rdr2').BatchView };
  [IPC.rdr2.listInstall]: {
    args: [];
    result: { result: import('./rdr2').Rdr2Result; view: import('./rdr2').BatchView };
  };
  [IPC.rdr2.checkUpdates]: { args: []; result: import('./rdr2').BatchView };
  [IPC.sorter.status]: { args: []; result: import('./playlist-sorter').SorterStatus };
  [IPC.sorter.connect]: {
    args: [clientId?: string, another?: boolean];
    result: { ok: boolean; message: string };
  };
  [IPC.sorter.disconnect]: {
    args: [accountId?: string];
    result: import('./playlist-sorter').SorterStatus;
  };
  [IPC.sorter.switchAccount]: {
    args: [accountId: string];
    result: import('./playlist-sorter').SorterStatus;
  };
  [IPC.sorter.artistSongs]: {
    args: [artist: string, count?: number];
    result: { ok: boolean; message: string; tracks: import('./playlist-sorter').SpTrack[] };
  };
  [IPC.sorter.importPasted]: {
    args: [text: string];
    result: { ok: boolean; message: string; tracks: import('./playlist-sorter').SpTrack[] };
  };
  [IPC.sorter.playlists]: {
    args: [];
    result: { ok: boolean; message: string; playlists: import('./playlist-sorter').SpPlaylist[] };
  };
  [IPC.sorter.start]: {
    args: [
      sources: Array<{ id: string; name: string; account?: string }>,
      newName: string,
      pasted?: string,
    ];
    result: {
      ok: boolean;
      message: string;
      session: import('./playlist-sorter').SorterSession | null;
    };
  };
  [IPC.sorter.resume]: { args: []; result: import('./playlist-sorter').SorterSession | null };
  [IPC.sorter.save]: {
    args: [session: import('./playlist-sorter').SorterSession];
    result: boolean;
  };
  [IPC.sorter.discard]: { args: []; result: undefined };
  [IPC.sorter.suggest]: {
    args: [session: import('./playlist-sorter').SorterSession, mode: 'both' | 'same' | 'new'];
    result: { ok: boolean; message: string; found: import('./playlist-sorter').SpTrack[] };
  };
  [IPC.sorter.create]: {
    args: [session: import('./playlist-sorter').SorterSession, accountId?: string];
    result: { ok: boolean; message: string; url: string };
  };
  [IPC.sorter.play]: { args: [uri: string]; result: boolean };
  [IPC.sorter.openPlaylist]: { args: [url: string]; result: boolean };
  [IPC.sorter.image]: { args: [url: string]; result: string | null };
  [IPC.clean.games]: { args: []; result: import('./clean-mods').CleanGame[] };
  [IPC.clean.scan]: { args: [gameKey: string]; result: import('./clean-mods').CleanScan };
  [IPC.clean.prepare]: {
    args: [gameKey: string, paths: string[]];
    result: import('./clean-mods').CleanPrepared;
  };
  [IPC.clean.quarantine]: {
    args: [token: string, typedName: string];
    result: import('./clean-mods').CleanResult;
  };
  [IPC.clean.history]: { args: []; result: import('./clean-mods').QuarantineBatch[] };
  [IPC.clean.restore]: { args: [id: string]; result: import('./clean-mods').CleanResult };
  [IPC.life.state]: { args: []; result: import('./life-edit').LifeState };
  [IPC.life.save]: {
    args: [
      collection: import('./life-edit').EditableCollection,
      item: unknown,
      previousKey?: string,
    ];
    result: import('./life-edit').LifeResult;
  };
  [IPC.life.remove]: {
    args: [collection: import('./life-sync').Collection, key: string];
    result: import('./life-edit').LifeResult;
  };
  [IPC.life.addShift]: {
    args: [day: string, from: string, to: string, title: string, location: string];
    result: import('./life-edit').LifeResult;
  };
  [IPC.life.readRota]: { args: []; result: import('./life-edit').RotaRead };
  [IPC.life.addShifts]: {
    args: [shifts: import('./shifts').Shift[]];
    result: import('./life-edit').LifeResult;
  };
  [IPC.work.state]: { args: []; result: WorkState };
  [IPC.work.add]: {
    args: [goal: string, specialist?: import('./specialists').SpecialistId];
    result: WorkResult;
  };
  [IPC.work.task]: { args: [id: string, action: TaskAction, value?: string]; result: WorkResult };
  [IPC.work.project]: { args: [id: string, action: ProjectAction]; result: WorkResult };
  [IPC.work.openFolder]: { args: [id: string]; result: WorkResult };
  [IPC.work.startProject]: {
    args: [goal: string, everyHours: number, days: number, build?: boolean, filesId?: string];
    result: WorkResult;
  };
  [IPC.work.pickFiles]: {
    args: [];
    result: {
      id: string;
      files: import('./project-sources').PickedSource[];
      left: string[];
    } | null;
  };
  [IPC.hardware.mode]: { args: [mode: PerfMode]; result: LightsResult };
  [IPC.hardware.plan]: { args: [guid: string]; result: LightsResult };
  [IPC.hardware.gpuPower]: { args: [watts: number | 'default']; result: LightsResult };
  [IPC.hardware.pcMode]: {
    args: [action: 'state' | 'enter' | 'exit', mode?: import('./pc-modes').PcMode];
    result: { state: import('./pc-modes').PcModeState; result?: LightsResult };
  };
  [IPC.lights.act]: { args: [command: Record<string, unknown>]; result: LightsResult };
  [IPC.lights.priority]: { args: [on: boolean]; result: LightsResult };
  [IPC.lights.count]: {
    args: [action: CountAction, device?: string, zone?: string | number];
    result: CountResult;
  };
  [IPC.lights.zoneSize]: {
    args: [device: string, zone: string, leds: number];
    result: LightsResult;
  };
  [IPC.routines.list]: { args: []; result: Routine[] };
  [IPC.routines.history]: { args: []; result: import('./routines').RoutineVersion[] };
  [IPC.voice.status]: { args: []; result: VoiceStatus };
  [IPC.tasks.list]: { args: []; result: TaskList };
  [IPC.calendar.get]: { args: []; result: CalendarState };
  [IPC.notes.state]: { args: []; result: NotesState };
  [IPC.notes.shifts]: { args: []; result: import('./shifts').Shift[] };
  [IPC.media.get]: { args: []; result: NowPlaying | null };
  [IPC.cleanup.scan]: { args: []; result: CleanupScan };
  [IPC.gaming.status]: { args: []; result: GamingStatus };
  [IPC.previews.get]: { args: [urls: string[]]; result: LinkPreview[] };
  [IPC.clipboard.list]: { args: []; result: ClipItem[] };
  [IPC.clipboard.read]: { args: []; result: string };
  [IPC.email.state]: { args: []; result: EmailState };
  [IPC.updates.state]: { args: []; result: UpdateState };
  [IPC.agent.status]: { args: []; result: AgentStatus };
  [IPC.desk.get]: { args: []; result: import('./desk').DeskSnapshot };
  [IPC.desk.displays]: {
    args: [];
    result: Array<{ id: number; label: string; primary: boolean }>;
  };
  [IPC.desk.wallpapers]: { args: []; result: import('./wallpapers').Wallpaper[] };
  [IPC.desk.setWallpaper]: { args: [path: string]; result: { ok: boolean; error?: string } };
  [IPC.mods.status]: { args: []; result: ModsStatus };
  [IPC.mods.diagnose]: { args: []; result: LaunchCheck };
  [IPC.mods.cancel]: { args: []; result: boolean };
  [IPC.mods.loadOrder]: { args: []; result: LoadOrderReport };
  [IPC.mods.setOrder]: {
    args: [change: { kind: 'suggested' } | { kind: 'prefer'; archive: string; over: string }];
    result: { ok: boolean; message: string };
  };
  [IPC.mods.resetOrder]: { args: []; result: { ok: boolean; message: string } };
  [IPC.mods.fixes]: { args: []; result: FixesState };
  [IPC.mods.autofix]: { args: []; result: { message: string; state: FixesState } };
  [IPC.mods.undoFix]: { args: [id: string]; result: { ok: boolean; message: string } };
  [IPC.mods.setAutoFix]: { args: [on: boolean]; result: FixesState };
  [IPC.mods.outdated]: { args: []; result: OutdatedReport };
  [IPC.mods.remove]: { args: [folders: string[]]; result: { ok: boolean; message: string } };
  [IPC.mods.restore]: { args: [folders: string[]]; result: { ok: boolean; message: string } };
  [IPC.mods.vortexState]: { args: []; result: VortexSyncState };
  [IPC.mods.vortexSync]: { args: []; result: { ok: boolean; message: string } };
  [IPC.mods.recommend]: { args: [fresh?: boolean]; result: RecReport };
  [IPC.mods.hideRec]: { args: [modId: number]; result: boolean };
  [IPC.mods.install]: { args: [modId: number]; result: { ok: boolean; message: string } };
  [IPC.mods.setShowAdult]: { args: [on: boolean]; result: boolean };
  [IPC.mods.deps]: { args: [fresh?: boolean]; result: DepsReport };
  [IPC.mods.installDeps]: { args: []; result: { ok: boolean; message: string } };
  [IPC.mods.list]: { args: []; result: import('./cpmods').CpMod[] };
  [IPC.mods.setKey]: { args: [key: string]; result: { ok: boolean; message: string } };
  [IPC.mods.clearKey]: { args: []; result: boolean };
  [IPC.mods.openKeyPage]: { args: []; result: boolean };
  [IPC.mods.check]: { args: []; result: ModsStatus };
  [IPC.mods.update]: { args: [modId: number]; result: { ok: boolean; message: string } };
  [IPC.mods.updateAll]: { args: []; result: { ok: boolean; message: string } };
  [IPC.mods.open]: {
    args: [what: 'folder' | 'page' | 'game' | 'vortex' | 'removed', modId?: number];
    result: string;
  };
  [IPC.minecraft.profiles]: { args: []; result: McProfile[] };
  [IPC.minecraft.scan]: { args: [profile: string]; result: McReport };
  [IPC.minecraft.checkUpdates]: { args: [profile: string]; result: McReport };
  [IPC.minecraft.setEnabled]: {
    args: [profile: string, file: string, on: boolean];
    result: { ok: boolean; message: string };
  };
  [IPC.minecraft.update]: {
    args: [profile: string, file: string];
    result: { ok: boolean; message: string };
  };
  [IPC.minecraft.updateAll]: { args: [profile: string]; result: { ok: boolean; message: string } };
  [IPC.minecraft.addMissing]: {
    args: [profile: string, modId: string];
    result: { ok: boolean; message: string };
  };
  [IPC.minecraft.fixAll]: { args: [profile: string]; result: { ok: boolean; message: string } };
  [IPC.minecraft.history]: { args: []; result: McChange[] };
  [IPC.minecraft.undo]: { args: [id: string]; result: { ok: boolean; message: string } };
  [IPC.smarthome.status]: { args: []; result: boolean };
  [IPC.smarthome.set]: { args: [token: string]; result: { ok: boolean; message: string } };
  [IPC.smarthome.clear]: { args: []; result: boolean };
  [IPC.keys.status]: { args: []; result: ModKeyStatus };
  [IPC.keys.set]: {
    args: [id: ModKeyId, key: string, path?: string];
    result: { ok: boolean; message: string };
  };
  [IPC.keys.clear]: { args: [id: ModKeyId]; result: ModKeyStatus };
  [IPC.discord.status]: { args: []; result: boolean };
  [IPC.discord.set]: { args: [url: string]; result: { ok: boolean; message: string } };
  [IPC.discord.clear]: { args: []; result: boolean };
  [IPC.remote.status]: { args: []; result: RemoteInfo };
  [IPC.remote.newCode]: { args: []; result: RemoteInfo };
  [IPC.remote.forget]: { args: []; result: RemoteInfo };
  [IPC.agent.start]: { args: [task: string]; result: AgentStatus };
  [IPC.agent.interrupted]: { args: []; result: import('./agent').SavedAgentTask | null };
  [IPC.agent.resume]: { args: []; result: AgentStatus };
  [IPC.agent.dismissInterrupted]: { args: []; result: boolean };
  [IPC.updates.check]: { args: []; result: UpdateState };
  [IPC.updates.install]: { args: []; result: boolean };
  [IPC.updates.rollback]: { args: []; result: { ok: boolean; message: string } };
  [IPC.email.refresh]: { args: []; result: EmailState };
  [IPC.email.connect]: {
    args: [user: string, password: string, server?: string];
    result: EmailConnectResult;
  };
  [IPC.email.disconnect]: { args: []; result: EmailState };
  [IPC.clipboard.copy]: { args: [id: string]; result: boolean };
  [IPC.clipboard.remove]: { args: [id: string]; result: ClipItem[] };
  [IPC.clipboard.clear]: { args: []; result: ClipItem[] };
  [IPC.gaming.start]: { args: []; result: GamingStatus };
  [IPC.gaming.stop]: { args: []; result: GamingStatus };
  [IPC.gaming.download]: {
    args: [on: boolean, then?: DownloadStatus['then']];
    result: DownloadStatus | { error: string };
  };
  [IPC.gaming.downloadStatus]: { args: []; result: DownloadStatus };
  [IPC.cleanup.run]: { args: [ids: CleanupId[], downloads: string[]]; result: CleanupResult };
  [IPC.notes.apply]: { args: [op: NotesOp]; result: NotesState };
  [IPC.calendar.refresh]: { args: []; result: CalendarState };
  [IPC.calendar.setUrl]: { args: [url: string]; result: CalendarUrlResult };
  [IPC.calendar.clearUrl]: { args: []; result: CalendarState };
  [IPC.tasks.end]: { args: [name: string, force: boolean]; result: EndTaskResult };
  [IPC.voice.setFishKey]: { args: [key: string]; result: FishKeyResult };
  [IPC.voice.clearFishKey]: { args: []; result: VoiceStatus };
  [IPC.voice.speak]: {
    args: [text: string, prosody?: { speed: number; volume: number }];
    result: Uint8Array;
  };
  [IPC.voice.transcribe]: {
    args: [samples: Float32Array, raw?: boolean, quick?: boolean];
    result: string;
  };
  [IPC.routines.save]: { args: [routine: Routine]; result: Routine[] };
  [IPC.routines.remove]: { args: [id: string]; result: Routine[] };
  [IPC.routines.restore]: { args: [key: number]; result: Routine[] };
  [IPC.routines.check]: {
    args: [id: string];
    result: import('./routine-check').RoutineCheck | null;
  };
  [IPC.routines.share]: { args: [id: string]; result: string };
  [IPC.routines.openShared]: {
    args: [];
    result: { preview: import('./routine-share').RoutinePreview } | { error: string } | null;
  };
  [IPC.routines.startup]: { args: []; result: Routine[] };
  [IPC.weather.get]: { args: []; result: WeatherState };
  [IPC.weather.refresh]: { args: []; result: WeatherState };
  [IPC.weather.search]: { args: [query: string]; result: WeatherPlace[] };
  [IPC.timers.add]: {
    args: [minutes: number, label: string, kind?: 'focus'];
    result: TimerInfo[];
  };
  [IPC.ai.setKey]: { args: [key: string]; result: AiTestResult };
  [IPC.ai.clearKey]: { args: []; result: AiStatus };
  [IPC.ai.test]: { args: []; result: AiTestResult };
  [IPC.ai.localModels]: { args: []; result: string[] | null };
  [IPC.ai.usage]: { args: []; result: UsageSummary };
  [IPC.network.details]: { args: []; result: NetworkDetails };
  [IPC.network.latency]: { args: []; result: LatencyResult[] };
  [IPC.storage.downloads]: { args: []; result: DownloadItem[] };
  [IPC.storage.scan]: { args: []; result: FolderSize[] };
  [IPC.apps.list]: { args: []; result: AppEntry[] };
  [IPC.apps.installed]: { args: []; result: InstalledApp[] };
  [IPC.apps.save]: { args: [entry: AppEntry]; result: AppEntry[] };
  [IPC.apps.remove]: { args: [id: string]; result: AppEntry[] };
  [IPC.apps.folders]: { args: []; result: FolderInfo[] };
  [IPC.app.getInfo]: { args: []; result: AppInfo };
  [IPC.app.resetSettings]: { args: []; result: Settings };
  [IPC.app.pickSourceDir]: { args: []; result: string };
  [IPC.app.logs]: { args: []; result: string[] };
  [IPC.app.history]: { args: []; result: ActionRecord[] };
  [IPC.app.clearHistory]: { args: []; result: ActionRecord[] };
  [IPC.app.backups]: { args: []; result: BackupInfo[] };
  [IPC.app.backupNow]: { args: []; result: BackupInfo[] };
  [IPC.app.restore]: { args: [name: string]; result: boolean };
  [IPC.offsite.status]: { args: []; result: OffsiteStatus };
  [IPC.offsite.pickFolder]: {
    args: [];
    result: { status: OffsiteStatus; result: OffsiteResult | null };
  };
  [IPC.offsite.run]: { args: []; result: { status: OffsiteStatus; result: OffsiteResult } };
  [IPC.offsite.newCode]: { args: []; result: { status: OffsiteStatus; result: OffsiteResult } };
  [IPC.offsite.restore]: { args: [file: string, code?: string]; result: OffsiteResult };
  [IPC.offsite.turnOff]: { args: []; result: OffsiteStatus };
  [IPC.app.plugins]: { args: []; result: PluginInfo[] };
}

/** Fire-and-forget channels (ipcRenderer.send -> ipcMain.on). */
export interface SendMap {
  [IPC.desk.action]: [action: DeskAction];
  [IPC.desk.hits]: [rects: import('./desk').HitRect[]];
  [IPC.desk.resize]: [height: number];
  [IPC.app.reportState]: [state: string];
  [IPC.window.minimize]: [];
  [IPC.window.toggleMaximize]: [];
  [IPC.window.close]: [];
  [IPC.window.setAlwaysOnTop]: [value: boolean];
  [IPC.window.setCompact]: [value: boolean];
  [IPC.window.peek]: [];
  [IPC.system.setDetail]: [detail: TelemetryDetail];
  [IPC.chats.save]: [id: string, messages: StoredMessage[]];
  [IPC.cleanup.openWindowsTool]: [];
  [IPC.agent.stop]: [];
  [IPC.approval.answer]: [id: string, ok: boolean];
  [IPC.remote.reply]: [id: string, text: string];
  [IPC.remote.progress]: [id: string, progress: RemoteProgress];
  [IPC.agent.pause]: [on: boolean];
  [IPC.agent.answer]: [id: string, answer: string | boolean];
  [IPC.app.openUrl]: [url: string];
  [IPC.timers.cancel]: [id: string];
  [IPC.routines.stop]: [];
  [IPC.voice.prepare]: [];
  [IPC.timers.snooze]: [id: string, minutes: number];
  [IPC.storage.reveal]: [downloadName: string];
  [IPC.storage.openSpecial]: [target: 'temp' | 'recycleBin'];
  [IPC.apps.openFolder]: [folder: UserFolder];
  [IPC.app.openPath]: [target: OpenTarget];
  [IPC.assistant.cancel]: [];
  [IPC.assistant.toolResult]: [responseId: string, toolUseId: string, outcome: ToolOutcome];
  [IPC.assistant.reset]: [];
  [IPC.assistant.rewind]: [chatId: string];
}

/** Push channels (webContents.send -> ipcRenderer.on). */
export interface EventMap {
  [IPC.desk.onSnapshot]: import('./desk').DeskSnapshot;
  [IPC.window.onState]: WindowStatePayload;
  [IPC.system.onStats]: SystemStats;
  [IPC.assistant.onStream]: StreamChunk;
  [IPC.settings.onChange]: Settings;
  [IPC.app.onCommand]: AppCommand;
  [IPC.timers.onChange]: TimerInfo[];
  [IPC.weather.onChange]: WeatherState;
  [IPC.library.onChange]: import('./game-library').LibraryState;
  [IPC.browse.onDownloads]: import('./mod-downloads').ModDownload[];
  [IPC.timers.onRing]: TimerInfo;
  [IPC.routines.onChange]: Routine[];
  [IPC.routines.onProgress]: RoutineProgress;
  [IPC.voice.onStatus]: VoiceStatus;
  [IPC.chats.onChange]: ChatsState;
  [IPC.calendar.onChange]: CalendarState;
  [IPC.notes.onChange]: NotesState;
  [IPC.media.onChange]: NowPlaying | null;
  [IPC.gaming.onChange]: GamingStatus;
  [IPC.gaming.onDownload]: DownloadStatus;
  [IPC.clipboard.onChange]: ClipItem[];
  [IPC.email.onChange]: EmailState;
  [IPC.updates.onChange]: UpdateState;
  [IPC.agent.onChange]: AgentStatus;
  [IPC.approval.onRequest]: ApprovalRequest;
  [IPC.approval.onResolved]: string;
  [IPC.initiative.onSuggest]: Suggestion;
  [IPC.clipboard.onHealth]: HealthAlert;
  [IPC.calendar.onReminder]: { event: CalEvent; minutes: number };
}

export type InvokeChannel = keyof InvokeMap;
export type SendChannel = keyof SendMap;
export type EventChannel = keyof EventMap;

export type Unsubscribe = () => void;

/** The API exposed to the renderer as `window.arc`. */
export interface ArcAPI {
  window: {
    minimize(): void;
    toggleMaximize(): void;
    close(): void;
    setAlwaysOnTop(v: boolean): void;
    /** Collapse to (or expand from) the 420×120 always-on-top pill. */
    setCompact(v: boolean): void;
    /** Show ARC if it's hidden, without stealing focus (wake word). */
    peek(): void;
    getState(): Promise<WindowStatePayload>;
    onState(cb: (s: WindowStatePayload) => void): Unsubscribe;
  };
  system: {
    getStats(): Promise<SystemStats>;
    getInfo(): Promise<SystemInfo>;
    /** Turn expensive extras (process list) on only while they're on screen. */
    setDetail(detail: TelemetryDetail): void;
    onStats(cb: (s: SystemStats) => void): Unsubscribe;
  };
  assistant: {
    /** Streams via onStream (responseId = responseIdFor(msg.id)); resolves with the full text. */
    send(msg: UserMessage): Promise<AssistantResponse>;
    /** Stop the in-flight response. */
    cancel(): void;
    /** Report an action's outcome to the model that requested it. */
    toolResult(responseId: string, toolUseId: string, outcome: ToolOutcome): void;
    /** Cancel and forget the conversation history held for the provider. */
    reset(): void;
    /** The chat's messages were changed (regenerate / edit): rebuild Claude's context from them. */
    rewind(chatId: string): void;
    onStream(cb: (chunk: StreamChunk) => void): Unsubscribe;
  };
  commands: { execute(cmd: CanonicalCommand): Promise<CommandResult> };
  settings: {
    get(): Promise<Settings>;
    set(patch: Partial<Settings>): Promise<void>;
    /** Fires when settings change elsewhere (e.g. tray "Mute voice"). */
    onChange(cb: (s: Settings) => void): Unsubscribe;
  };
  apps: {
    /** Entries from apps.json. */
    list(): Promise<AppEntry[]>;
    /** Installed apps (Windows Start menu); [] elsewhere. */
    installed(): Promise<InstalledApp[]>;
    save(entry: AppEntry): Promise<AppEntry[]>;
    remove(id: string): Promise<AppEntry[]>;
    folders(): Promise<FolderInfo[]>;
    openFolder(folder: UserFolder): void;
  };
  weather: {
    get(): Promise<WeatherState>;
    refresh(): Promise<WeatherState>;
    /** Find towns by name (Open-Meteo geocoding). */
    search(query: string): Promise<WeatherPlace[]>;
    onChange(cb: (s: WeatherState) => void): Unsubscribe;
  };
  desk: {
    /** What the desktop widget and taskbar strip show (pushed again on every change). */
    get(): Promise<import('./desk').DeskSnapshot>;
    action(a: DeskAction): void;
    /** Where the widget's clickable tiles are; everywhere else, clicks pass through. Main checks
     *  the cursor against these a few times a second (no mouse hook, so the cursor never waits). */
    hits(rects: import('./desk').HitRect[]): void;
    /** The widget's content height, so its window fits. */
    resize(height: number): void;
    onSnapshot(cb: (s: import('./desk').DeskSnapshot) => void): Unsubscribe;
    /** The screens, for choosing where the widget sits. */
    displays(): Promise<Array<{ id: number; label: string; primary: boolean }>>;
    /** Windows desktop wallpapers: the user's previous ones and Windows' own, with previews. */
    wallpapers(): Promise<import('./wallpapers').Wallpaper[]>;
    setWallpaper(path: string): Promise<{ ok: boolean; error?: string }>;
  };
  mods: {
    /** Cyberpunk 2077 mods (Vortex) and updates (Nexus Mods). The API key never comes back. */
    status(): Promise<ModsStatus>;
    list(): Promise<import('./cpmods').CpMod[]>;
    setKey(key: string): Promise<{ ok: boolean; message: string }>;
    clearKey(): Promise<boolean>;
    openKeyPage(): Promise<boolean>;
    /** Ask Nexus which mods have newer versions (the first time: about a minute). */
    check(): Promise<ModsStatus>;
    /** Premium: Vortex downloads and installs it; free: opens the mod's Files page. */
    update(modId: number): Promise<{ ok: boolean; message: string }>;
    updateAll(): Promise<{ ok: boolean; message: string }>;
    open(what: 'folder' | 'page' | 'game' | 'vortex' | 'removed', modId?: number): Promise<string>;
    /** Why won't the game start? (reads its launch logs) */
    diagnose(): Promise<LaunchCheck>;
    /** Stop "Update all" (ones already sent carry on in Vortex). */
    cancel(): Promise<boolean>;
    /** Archive clashes (first loaded wins), suggested moves and the last REDmod deploy. */
    loadOrder(): Promise<LoadOrderReport>;
    /** Writes archive\\pc\\mod\\modlist.txt: the suggested order, or one archive made to win. */
    setOrder(
      change: { kind: 'suggested' } | { kind: 'prefer'; archive: string; over: string },
    ): Promise<{ ok: boolean; message: string }>;
    resetOrder(): Promise<{ ok: boolean; message: string }>;
    /** Launch fixes Alton has made (newest first) and whether it fixes things by itself. */
    fixes(): Promise<FixesState>;
    /** Fix the last launch's problem now (switch off a crashing plugin, redeploy REDmod…). */
    autofix(): Promise<{ message: string; state: FixesState }>;
    undoFix(id: string): Promise<{ ok: boolean; message: string }>;
    setAutoFix(on: boolean): Promise<FixesState>;
    /** Mods with evidence they don't work on this game version, and ones already removed. */
    outdated(): Promise<OutdatedReport>;
    /** Move these Vortex mods' files out of the game folder (kept, so they can be put back). */
    remove(folders: string[]): Promise<{ ok: boolean; message: string }>;
    restore(folders: string[]): Promise<{ ok: boolean; message: string }>;
    /** What Alton last changed in Vortex (mods switched off/on, conflicts settled). */
    vortexState(): Promise<VortexSyncState>;
    /** Bring Vortex in step now (only while Vortex and the game are closed). */
    vortexSync(): Promise<{ ok: boolean; message: string }>;
    /** Recommended mods (Nexus trending / updated / new and your tracked mods, not installed). */
    recommend(fresh?: boolean): Promise<RecReport>;
    /** Not interested: never recommend it again. */
    hideRec(modId: number): Promise<boolean>;
    /** Premium: Vortex downloads and installs it; free: opens its Files page. */
    install(modId: number): Promise<{ ok: boolean; message: string }>;
    setShowAdult(on: boolean): Promise<boolean>;
    /** Requirements (Nexus) of your mods that aren't installed. */
    deps(fresh?: boolean): Promise<DepsReport>;
    /** Install every missing dependency (Premium: through Vortex; saved ones put back). */
    installDeps(): Promise<{ ok: boolean; message: string }>;
  };
  minecraft: {
    /** Minecraft profiles with mods (Lunar Client and .minecraft). */
    profiles(): Promise<McProfile[]>;
    /** A profile's mods and problems (wrong version, missing, duplicates, crashes…). */
    scan(profile: string): Promise<McReport>;
    /** The same, plus Modrinth updates for its Minecraft version. */
    checkUpdates(profile: string): Promise<McReport>;
    /** Switch a mod off/on (".jar.disabled"). Refused while Minecraft runs. */
    setEnabled(
      profile: string,
      file: string,
      on: boolean,
    ): Promise<{ ok: boolean; message: string }>;
    update(profile: string, file: string): Promise<{ ok: boolean; message: string }>;
    updateAll(profile: string): Promise<{ ok: boolean; message: string }>;
    /** Add a mod another one needs, from Modrinth. */
    addMissing(profile: string, modId: string): Promise<{ ok: boolean; message: string }>;
    /** Fix what's safe: duplicates off, missing mods added, wrong-version mods updated or off. */
    fixAll(profile: string): Promise<{ ok: boolean; message: string }>;
    history(): Promise<McChange[]>;
    undo(id: string): Promise<{ ok: boolean; message: string }>;
  };
  smarthome: {
    /** Is a SmartThings token saved (the token itself never comes back)? */
    status(): Promise<boolean>;
    /** Checks the token with SmartThings, then stores it encrypted. */
    set(token: string): Promise<{ ok: boolean; message: string }>;
    clear(): Promise<boolean>;
  };
  keys: {
    status(): Promise<ModKeyStatus>;
    /** Check a CurseForge or mod.io key, then store it encrypted. It never comes back. */
    set(id: ModKeyId, key: string, path?: string): Promise<{ ok: boolean; message: string }>;
    clear(id: ModKeyId): Promise<ModKeyStatus>;
  };
  discord: {
    /** Is a webhook saved (the link itself never comes back)? */
    status(): Promise<boolean>;
    set(url: string): Promise<{ ok: boolean; message: string }>;
    clear(): Promise<boolean>;
  };
  approval: {
    answer(id: string, ok: boolean): void;
    /** Alton asking before a risky step (moving files, posting…). */
    onRequest(cb: (r: ApprovalRequest) => void): Unsubscribe;
    onResolved(cb: (id: string) => void): Unsubscribe;
  };
  remote: {
    /** Phone companion: on/off, its addresses, the pairing code and paired phones. */
    status(): Promise<RemoteInfo>;
    newCode(): Promise<RemoteInfo>;
    /** Unpair every phone. */
    forget(): Promise<RemoteInfo>;
    /** The reply to a message that came from the phone. */
    reply(id: string, text: string): void;
    /** A phone message's reply so far (streams to the phone app). */
    progress(id: string, p: RemoteProgress): void;
  };
  initiative: {
    /** Alton offering help unprompted (see Settings › Smart features). */
    onSuggest(cb: (s: Suggestion) => void): Unsubscribe;
  };
  agent: {
    status(): Promise<AgentStatus>;
    /** Agent Mode: Alton uses the mouse and keyboard to do the task (Esc stops it). */
    start(task: string): Promise<AgentStatus>;
    stop(): void;
    /** Pause after the current step (true) or carry on (false). */
    pause(on: boolean): void;
    /** Answer the agent's question (text) or risky-step check (true = approve). */
    answer(id: string, answer: string | boolean): void;
    /** A task cut off by a restart (saved as it ran), if there is one. */
    interrupted(): Promise<import('./agent').SavedAgentTask | null>;
    /** Carry on with the interrupted task (it checks the screen and skips what's done). */
    resume(): Promise<AgentStatus>;
    dismissInterrupted(): Promise<boolean>;
    onChange(cb: (s: AgentStatus) => void): Unsubscribe;
  };
  updates: {
    state(): Promise<UpdateState>;
    check(): Promise<UpdateState>;
    /** Restart now and install the downloaded update. */
    install(): Promise<boolean>;
    /** Go back to the version this one was updated from (and the data from just before). */
    rollback(): Promise<{ ok: boolean; message: string }>;
    onChange(cb: (s: UpdateState) => void): Unsubscribe;
  };
  email: {
    state(): Promise<EmailState>;
    refresh(): Promise<EmailState>;
    /** Connect any email account (server worked out from the address, or `server` by hand). */
    connect(user: string, password: string, server?: string): Promise<EmailConnectResult>;
    disconnect(): Promise<EmailState>;
    onChange(cb: (s: EmailState) => void): Unsubscribe;
  };
  clipboard: {
    /** Recent copied text, newest first (memory only). */
    list(): Promise<ClipItem[]>;
    /** The text on the clipboard now ('' if none). */
    read(): Promise<string>;
    /** Put an earlier copy back on the clipboard. */
    copy(id: string): Promise<boolean>;
    remove(id: string): Promise<ClipItem[]>;
    clear(): Promise<ClipItem[]>;
    onChange(cb: (list: ClipItem[]) => void): Unsubscribe;
    /** PC health heads-ups (heat, full drives…). */
    onHealth(cb: (a: HealthAlert) => void): Unsubscribe;
  };
  previews: {
    /** Picture cards (title, image, site, price) for links in an answer. */
    get(urls: string[]): Promise<LinkPreview[]>;
  };
  gaming: {
    status(): Promise<GamingStatus>;
    /** Turn gaming mode on/off by hand. */
    start(): Promise<GamingStatus>;
    stop(): Promise<GamingStatus>;
    onChange(cb: (s: GamingStatus) => void): Unsubscribe;
    /** Download mode: give Steam the connection (then = what to do when it finishes). */
    download(
      on: boolean,
      then?: DownloadStatus['then'],
    ): Promise<DownloadStatus | { error: string }>;
    downloadStatus(): Promise<DownloadStatus>;
    onDownload(cb: (s: DownloadStatus) => void): Unsubscribe;
  };
  cleanup: {
    /** Size the known-safe places to clear, plus big/old Downloads files. */
    scan(): Promise<CleanupScan>;
    /** Clear the chosen categories; Downloads files go to the Recycle Bin. */
    run(ids: CleanupId[], downloads: string[]): Promise<CleanupResult>;
    /** Windows Disk Cleanup, for system files that need admin rights. */
    openWindowsTool(): void;
  };
  media: {
    /** What's playing (Windows media controls); null when nothing is. */
    get(): Promise<NowPlaying | null>;
    onChange(cb: (n: NowPlaying | null) => void): Unsubscribe;
  };
  notes: {
    state(): Promise<NotesState>;
    apply(op: NotesOp): Promise<NotesState>;
    /** Upcoming work shifts synced from the phone app. */
    shifts(): Promise<import('./shifts').Shift[]>;
    onChange(cb: (s: NotesState) => void): Unsubscribe;
  };
  calendar: {
    get(): Promise<CalendarState>;
    refresh(): Promise<CalendarState>;
    /** Check a private iCal address (fetch + parse), then store it encrypted. */
    setUrl(url: string): Promise<CalendarUrlResult>;
    clearUrl(): Promise<CalendarState>;
    onChange(cb: (s: CalendarState) => void): Unsubscribe;
    onReminder(cb: (r: { event: CalEvent; minutes: number }) => void): Unsubscribe;
  };
  tasks: {
    /** Every running app/process, grouped by name (tasks is null on the first call). */
    list(): Promise<TaskList>;
    /** End task: a polite close, or (force) taskkill /F after the user confirms. */
    end(name: string, force: boolean): Promise<EndTaskResult>;
  };
  voice: {
    status(): Promise<VoiceStatus>;
    /** Check a Fish Audio key (by making a one-word clip), then store it encrypted. */
    setFishKey(key: string): Promise<FishKeyResult>;
    clearFishKey(): Promise<VoiceStatus>;
    /** MP3 audio of the text in the chosen Fish Audio voice. */
    /** A Fish Audio clip; `prosody` sets its pace and loudness (shared/voice-style.ts). */
    speak(text: string, prosody?: { speed: number; volume: number }): Promise<Uint8Array>;
    /** 16 kHz mono samples → text (local Whisper). */
    /** raw: exactly what the speech model heard (no learnt fixes), for voice training. */
    /** quick: a fast first listen with a small model (the wake word's screening). */
    transcribe(samples: Float32Array, raw?: boolean, quick?: boolean): Promise<string>;
    /** Download/load the speech model ahead of first use. */
    prepare(): void;
    onStatus(cb: (s: VoiceStatus) => void): Unsubscribe;
  };
  routines: {
    list(): Promise<Routine[]>;
    /** Create (unknown id) or update a routine. */
    save(routine: Routine): Promise<Routine[]>;
    remove(id: string): Promise<Routine[]>;
    /** Earlier and deleted versions of routines, newest first. */
    history(): Promise<import('./routines').RoutineVersion[]>;
    restore(key: number): Promise<Routine[]>;
    /** Save one routine to a file you choose. Returns what happened, or '' if you cancelled. */
    check(id: string): Promise<import('./routine-check').RoutineCheck | null>;
    share(id: string): Promise<string>;
    /** Pick a routine file and see what's in it. Adds nothing; null if you cancelled. */
    openShared(): Promise<
      { preview: import('./routine-share').RoutinePreview } | { error: string } | null
    >;
    /** Stop the running routine after its current step. */
    stop(): void;
    /** Routines due to run now that ARC has started (marked as run once started). */
    startup(): Promise<Routine[]>;
    onChange(cb: (list: Routine[]) => void): Unsubscribe;
    onProgress(cb: (p: RoutineProgress) => void): Unsubscribe;
  };
  skyrim: {
    /** Skyrim Special Edition: the game, Vortex's mods, SKSE, what's wrong and why. */
    status(): Promise<import('./skyrim').SkyrimStatus>;
    /** Start Skyrim through SKSE (mods load). */
    play(): Promise<import('./rdr2').Rdr2Result>;
    openVortex(): Promise<import('./rdr2').Rdr2Result>;
    /** Get SKSE from Nexus into Vortex. */
    getSkse(): Promise<import('./rdr2').Rdr2Result>;
    /** A mod list: find each on Nexus, skip what Vortex has, then get them into Vortex. */
    listFind(text: string): Promise<import('./rdr2').BatchView>;
    listChoose(
      key: string,
      pick: { modId?: number } | 'install' | 'skip',
    ): Promise<import('./rdr2').BatchView>;
    listStart(): Promise<import('./rdr2').BatchView>;
    listCancel(): Promise<import('./rdr2').BatchView>;
    listView(): Promise<import('./rdr2').BatchView>;
    checkUpdates(): Promise<import('./rdr2').BatchView>;
    pickFolder(): Promise<import('./rdr2').Rdr2Result>;
    /** What each mod Vortex has does (Nexus summaries), by Vortex folder name. */
    describe(): Promise<Record<string, string>>;
    /** Mods whose SKSE plugins won't load, with advice for each. */
    pluginPlan(): Promise<import('./skyrim').PluginFix[]>;
    /** Update that mod from Nexus, or switch it off in Vortex (Vortex closed; backed up). */
    fixPlugin(folder: string, action: 'update' | 'off'): Promise<import('./rdr2').Rdr2Result>;
  };
  sorter: {
    status(): Promise<import('./playlist-sorter').SorterStatus>;
    /** Opens Spotify's own sign-in page in the browser (no password goes through Alton).
     *  another = add a second account (Spotify asks which one to use). */
    connect(clientId?: string, another?: boolean): Promise<{ ok: boolean; message: string }>;
    /** Forget one account's sign-in (default: the one in use). */
    disconnect(accountId?: string): Promise<import('./playlist-sorter').SorterStatus>;
    /** Songs by one artist (search, since Spotify closed the artist's own song list to apps). */
    artistSongs(
      artist: string,
      count?: number,
    ): Promise<{ ok: boolean; message: string; tracks: import('./playlist-sorter').SpTrack[] }>;
    switchAccount(accountId: string): Promise<import('./playlist-sorter').SorterStatus>;
    /** Songs from pasted song links or "Title - Artist" lines (a friend's playlist). */
    importPasted(
      text: string,
    ): Promise<{ ok: boolean; message: string; tracks: import('./playlist-sorter').SpTrack[] }>;
    playlists(): Promise<{
      ok: boolean;
      message: string;
      playlists: import('./playlist-sorter').SpPlaylist[];
    }>;
    start(
      sources: Array<{ id: string; name: string; account?: string }>,
      newName: string,
      pasted?: string,
    ): Promise<{
      ok: boolean;
      message: string;
      session: import('./playlist-sorter').SorterSession | null;
    }>;
    resume(): Promise<import('./playlist-sorter').SorterSession | null>;
    save(session: import('./playlist-sorter').SorterSession): Promise<boolean>;
    discard(): Promise<void>;
    suggest(
      session: import('./playlist-sorter').SorterSession,
      mode: 'both' | 'same' | 'new',
    ): Promise<{ ok: boolean; message: string; found: import('./playlist-sorter').SpTrack[] }>;
    /** Makes a NEW private playlist from the kept songs. The only thing that changes Spotify. */
    create(
      session: import('./playlist-sorter').SorterSession,
      accountId?: string,
    ): Promise<{ ok: boolean; message: string; url: string }>;
    play(uri: string): Promise<boolean>;
    openPlaylist(url: string): Promise<boolean>;
    image(url: string): Promise<string | null>;
  };
  clean: {
    /** Installed games, and whether Clean Mods knows each one's folder layout. */
    games(): Promise<import('./clean-mods').CleanGame[]>;
    /** Sort the game folder's files. Changes nothing. */
    scan(gameKey: string): Promise<import('./clean-mods').CleanScan>;
    /** First check of the ticked files. Changes nothing. */
    prepare(gameKey: string, paths: string[]): Promise<import('./clean-mods').CleanPrepared>;
    /** Second check: the token from the first, and the game's name typed out. Moves the files to
     *  quarantine (never deletes). Only this screen can call it: not voice, agents or the phone. */
    quarantine(token: string, typedName: string): Promise<import('./clean-mods').CleanResult>;
    history(): Promise<import('./clean-mods').QuarantineBatch[]>;
    /** Put a batch back (never overwrites). */
    restore(id: string): Promise<import('./clean-mods').CleanResult>;
  };
  library: {
    /** Every installed game from every store, and what each store's scan found. */
    state(): Promise<import('./game-library').LibraryState>;
    /** Look at every store again. */
    refresh(): Promise<import('./game-library').LibraryState>;
    /** Add a game by choosing its folder. */
    add(): Promise<import('./rdr2').Rdr2Result>;
    /** Take a game you added (or an uninstalled one) off the list; files are untouched. */
    remove(key: string): Promise<import('./rdr2').Rdr2Result>;
    openFolder(key: string): Promise<import('./rdr2').Rdr2Result>;
    onChange(cb: (s: import('./game-library').LibraryState) => void): () => void;
  };
  installed: {
    /** Mods installed through Browse mods, and Red Dead's (each with its own records). */
    view(): Promise<import('./mod-install').InstalledView>;
    /** Check every game's mods for faults and clashes (read only). */
    checkup(): Promise<import('./mod-checkup').GameCheck[]>;
    /** Look for newer files on Nexus and Modrinth. */
    checkUpdates(): Promise<import('./mod-install').InstalledView>;
    /** Files move aside (checked first; changed files are left alone), never deleted. */
    switchOff(id: string): Promise<import('./rdr2').Rdr2Result>;
    switchOn(id: string): Promise<import('./rdr2').Rdr2Result>;
    /** Files move into "Alton disabled mods/removed"; replaced game files go back. */
    takeOut(id: string): Promise<import('./rdr2').Rdr2Result>;
    /** Download the newer file (then Install it from Browse mods, with a plan). */
    update(id: string): Promise<import('./rdr2').Rdr2Result>;
    /** Take out a mod the Red Dead tool set up (its own Remove). */
    rdr2Remove(name: string): Promise<import('./rdr2').Rdr2Result>;
  };
  browse: {
    /** Installed games that can be browsed, and where (Nexus, Modrinth, Workshop). */
    games(): Promise<import('./mod-sources').BrowseGame[]>;
    search(
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      text: string,
      sort: import('./mod-sources').BrowseSort,
      page: number,
    ): Promise<import('./mod-sources').BrowseResult>;
    /** Several mods at once: work out what they need and which file of each to get. */
    basket(
      gameKey: string,
      items: import('./basket').BasketItem[],
    ): Promise<import('./basket').BasketPlan>;
    /** Download everything in a worked-out basket (each still gets its own install plan). */
    basketGet(
      gameKey: string,
      entries: import('./basket').BasketEntry[],
    ): Promise<import('./rdr2').Rdr2Result>;
    /** "Find mods that…": Claude turns a wish into searches and picks the best matches. */
    find(gameKey: string, wish: string): Promise<import('./mod-finder').FindResult>;
    details(
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      id: string,
    ): Promise<import('./mod-sources').ModDetails>;
    /** Will it work? The mod against your game version and the mods Alton can see (Stage I). */
    compat(
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      id: string,
    ): Promise<import('./compat').CompatReport>;
    /** A mod picture as a data: URL (only from the sources' own image sites). */
    image(url: string): Promise<string | null>;
    /** Open a mod's page on its own site (other sites are refused). */
    open(url: string): Promise<import('./rdr2').Rdr2Result>;
    /** Download one file of a mod (Modrinth; Nexus with Premium, else its page opens). */
    download(
      gameKey: string,
      source: import('./mod-sources').ModSourceId,
      modId: string,
      fileId: string,
      modName: string,
    ): Promise<import('./rdr2').Rdr2Result>;
    downloads(): Promise<import('./mod-downloads').ModDownload[]>;
    cancel(id: string): Promise<import('./rdr2').Rdr2Result>;
    retry(id: string): Promise<import('./rdr2').Rdr2Result>;
    /** Take a download off the list (the file stays). */
    forget(id: string): Promise<import('./rdr2').Rdr2Result>;
    /** Show a downloaded file in its folder. */
    showFile(id: string): Promise<import('./rdr2').Rdr2Result>;
    onDownloads(cb: (list: import('./mod-downloads').ModDownload[]) => void): () => void;
    /** The install plan for a finished download (nothing in the game changes). */
    plan(downloadId: string): Promise<import('./mod-install').ModInstallPlan>;
    /** Pick a Minecraft profile, or (other games) choose the folder in the game. */
    choose(planId: string, choice?: string): Promise<import('./mod-install').ModInstallPlan>;
    /** Carry out a plan the owner has read. */
    install(planId: string): Promise<import('./rdr2').Rdr2Result>;
    cancelPlan(planId: string): Promise<undefined>;
  };
  search: {
    /** Search your data: notes, lists, goals, memories, Alton's work, chats, games and mods. */
    query(q: string): Promise<import('./search').DataHit[]>;
  };
  sotf: {
    /** Sons of the Forest (RedLoader): the mods, what each does, what's missing. */
    status(): Promise<import('./sotf').SotfStatus>;
    /** Switch a mod on or off (moved, never deleted; only while the game is closed). */
    toggle(id: string, on: boolean): Promise<import('./rdr2').Rdr2Result>;
    /** Open a Nexus search for a mod (a missing one, or RedLoader). */
    find(name: string): Promise<import('./rdr2').Rdr2Result>;
    /** Open a mod's own page (from its manifest). */
    openPage(id: string): Promise<import('./rdr2').Rdr2Result>;
    pickFolder(): Promise<import('./rdr2').Rdr2Result>;
    /** A mod list: find each (Nexus, GitHub, or by hand from sotf-mods.com), skip what's
     *  installed, get and plan them, then install them all after one yes. */
    listFind(text: string): Promise<import('./rdr2').BatchView>;
    listChoose(
      key: string,
      pick: { modId?: number; repo?: string } | 'install' | 'skip',
    ): Promise<import('./rdr2').BatchView>;
    listStart(): Promise<import('./rdr2').BatchView>;
    listCancel(): Promise<import('./rdr2').BatchView>;
    listView(): Promise<import('./rdr2').BatchView>;
    listInstall(): Promise<{
      result: import('./rdr2').Rdr2Result;
      view: import('./rdr2').BatchView;
    }>;
    checkUpdates(): Promise<import('./rdr2').BatchView>;
  };
  rdr2: {
    /** Red Dead Redemption 2: where it is, its loaders, script and LML mods, warnings. */
    status(): Promise<import('./rdr2').Rdr2Status>;
    /** Switch a mod on or off (moved, never deleted; only while the game is closed). */
    toggle(id: string, on: boolean): Promise<import('./rdr2').Rdr2Result>;
    /** true: move every loader and script out before Red Dead Online; false: put them back. */
    online(ready: boolean): Promise<import('./rdr2').Rdr2Result>;
    pickFolder(): Promise<import('./rdr2').Rdr2Result>;
    openFolder(): Promise<undefined>;
    /** Set a mod up: get it from Nexus (link or id), the newest download, or a chosen file.
     *  These only unpack and plan; nothing changes until install(id). */
    fromNexus(input: string): Promise<import('./rdr2').Rdr2Prepared>;
    fromDownloads(): Promise<import('./rdr2').Rdr2Prepared>;
    pickFile(): Promise<import('./rdr2').Rdr2Prepared>;
    /** Copy a planned mod in (anything it replaces is kept aside first). */
    install(id: string): Promise<import('./rdr2').Rdr2Result>;
    cancel(id: string): Promise<undefined>;
    /** Mods Alton set up, and taking one back out (moved aside, never deleted). */
    installed(): Promise<import('./rdr2').Rdr2Installed[]>;
    remove(name: string): Promise<import('./rdr2').Rdr2Result>;
    progress(): Promise<{ name: string; pct: number } | null>;
    /** Installed Script Hook RDR2 version and the newest on dev-c.com. */
    scriptHookInfo(): Promise<import('./rdr2').ScriptHookInfo>;
    /** Download the newest Script Hook from dev-c.com and plan it (install(id) to finish). */
    getScriptHook(): Promise<import('./rdr2').Rdr2Prepared>;
    /** One Windows prompt so Alton can change files in the RDR2 folder (only that folder). */
    allowWrites(): Promise<import('./rdr2').Rdr2Result>;
    /** A list of mods: find each (Nexus, GitHub, Script Hook's site), mark what you already
     *  have, get and plan them (listStart), then install them all after one yes (listInstall). */
    listFind(text: string): Promise<import('./rdr2').BatchView>;
    listChoose(
      key: string,
      pick: { modId?: number; repo?: string } | 'install' | 'skip',
    ): Promise<import('./rdr2').BatchView>;
    listStart(): Promise<import('./rdr2').BatchView>;
    listCancel(): Promise<import('./rdr2').BatchView>;
    listView(): Promise<import('./rdr2').BatchView>;
    listInstall(): Promise<{
      result: import('./rdr2').Rdr2Result;
      view: import('./rdr2').BatchView;
    }>;
    /** What's installed vs the newest on Nexus/GitHub (then listStart / listInstall). */
    checkUpdates(): Promise<import('./rdr2').BatchView>;
    /** What each mod in the game does (Nexus summaries), by the mod's id on the page. */
    describe(): Promise<Record<string, string>>;
  };
  life: {
    /** Life data shared with the phone: people, payslips, price watches, reminders, pay and
     *  sleep settings, the phone's payday working-out, and upcoming shifts. */
    state(): Promise<import('./life-edit').LifeState>;
    /** Add or change a person, reminder, or the pay or sleep settings (reaches the phone). */
    save(
      collection: import('./life-edit').EditableCollection,
      item: unknown,
      previousKey?: string,
    ): Promise<import('./life-edit').LifeResult>;
    /** Remove an item (by its sync key); the phone removes it too. */
    remove(
      collection: import('./life-sync').Collection,
      key: string,
    ): Promise<import('./life-edit').LifeResult>;
    /** Add a shift to the rota (reaches the phone on its next sync). */
    addShift(
      day: string,
      from: string,
      to: string,
      title: string,
      location: string,
    ): Promise<import('./life-edit').LifeResult>;
    /** Pick pictures of the rota; Claude reads the shifts for the user to check. */
    readRota(): Promise<import('./life-edit').RotaRead>;
    /** Add the shifts the user checked (shifts already on the rota stay). */
    addShifts(shifts: import('./shifts').Shift[]): Promise<import('./life-edit').LifeResult>;
  };
  work: {
    /** Background tasks and projects (the same ones the chat tools manage). */
    state(): Promise<WorkState>;
    /** Ask Alton to work on something in the background (research by default). */
    add(goal: string, specialist?: import('./specialists').SpecialistId): Promise<WorkResult>;
    task(id: string, action: TaskAction, value?: string): Promise<WorkResult>;
    project(id: string, action: ProjectAction): Promise<WorkResult>;
    openFolder(id: string): Promise<WorkResult>;
    startProject(
      goal: string,
      everyHours: number,
      days: number,
      build?: boolean,
      filesId?: string,
    ): Promise<WorkResult>;
    /** Choose text files for a bigger project; only their names come back. */
    pickFiles(): Promise<{
      id: string;
      files: import('./project-sources').PickedSource[];
      left: string[];
    } | null>;
  };
  hardware: {
    /** Graphics card figures, power plans, the current mode and what this PC can't do. */
    status(): Promise<HardwareStatus>;
    /** Silent / balanced / turbo (a Windows prompt if the GPU limit has to change). */
    mode(mode: PerfMode): Promise<LightsResult>;
    plan(guid: string): Promise<LightsResult>;
    /** Lower the GPU power limit (never above its default), or 'default'. */
    gpuPower(watts: number | 'default'): Promise<LightsResult>;
    /** The four PC modes: what's on, and entering or leaving one. */
    pcMode(
      action: 'state' | 'enter' | 'exit',
      mode?: import('./pc-modes').PcMode,
    ): Promise<{ state: import('./pc-modes').PcModeState; result?: LightsResult }>;
  };
  lights: {
    /** OpenRGB's devices, the remembered lighting and who has priority. */
    status(): Promise<LightsStatus>;
    /** A pc_lights command: { action: 'color', color: '#8000ff', brightness: 60 }, 'off', 'effect'… */
    act(command: Record<string, unknown>): Promise<LightsResult>;
    /** Give Alton priority over ASUS's lighting (a Windows admin prompt), or hand it back. */
    priority(on: boolean): Promise<LightsResult>;
    /** How many LEDs are on a light header (fans or a strip); 0 forgets it. */
    zoneSize(device: string, zone: string, leds: number): Promise<LightsResult>;
    /** Count a light header's LEDs: start (device, zone), state, stop, set (n as zone), save, cancel. */
    count(action: CountAction, device?: string, zone?: string | number): Promise<CountResult>;
  };
  timers: {
    list(): Promise<TimerInfo[]>;
    /** kind 'focus': a focus session (quiet suggestions and alerts). */
    add(minutes: number, label: string, kind?: 'focus'): Promise<TimerInfo[]>;
    /** Cancel a running timer, or dismiss a ringing one. */
    cancel(id: string): void;
    snooze(id: string, minutes: number): void;
    onChange(cb: (list: TimerInfo[]) => void): Unsubscribe;
    onRing(cb: (timer: TimerInfo) => void): Unsubscribe;
  };
  ai: {
    status(): Promise<AiStatus>;
    /** Validate and store an API key (encrypted by the OS). The key never comes back. */
    setKey(key: string): Promise<AiTestResult>;
    clearKey(): Promise<AiStatus>;
    /** Check the stored key and model without spending credit. */
    test(): Promise<AiTestResult>;
    /** Models installed in Ollama on this PC; null if Ollama isn't running. */
    localModels(): Promise<string[] | null>;
    /** Estimated Claude spending: today, this month, by feature. */
    usage(): Promise<UsageSummary>;
  };
  network: {
    details(): Promise<NetworkDetails>;
    /** Ping router + well-known hosts (slow-ish; call every ~15s at most). */
    latency(): Promise<LatencyResult[]>;
  };
  storage: {
    downloads(): Promise<DownloadItem[]>;
    /** Sizes of your main folders and Temp (time-boxed). */
    scan(): Promise<FolderSize[]>;
    /** Show a file from Downloads in Explorer (by name; never an arbitrary path). */
    reveal(downloadName: string): void;
    openSpecial(target: 'temp' | 'recycleBin'): void;
  };
  chats: {
    state(): Promise<ChatsState>;
    /** Switch to a chat; returns its messages. */
    open(id: string): Promise<StoredMessage[]>;
    create(research: boolean): Promise<ChatMeta>;
    save(id: string, messages: StoredMessage[]): void;
    rename(id: string, title: string): Promise<ChatsState>;
    setPinned(id: string, pinned: boolean): Promise<ChatsState>;
    setResearch(id: string, research: boolean): Promise<ChatsState>;
    remove(id: string): Promise<ChatsState>;
    /** Ids of chats whose title or messages match. */
    search(query: string): Promise<string[]>;
    /** Save a chat as a Markdown file (asks where). */
    exportMd(id: string): Promise<{ ok: boolean; message: string }>;
    onChange(cb: (s: ChatsState) => void): Unsubscribe;
  };
  /** Encrypted backups to another drive or folder (Settings › Privacy › Backups). */
  offsite: {
    status(): Promise<OffsiteStatus>;
    /** Choose the folder (then backs up straight away). */
    pickFolder(): Promise<{ status: OffsiteStatus; result: OffsiteResult | null }>;
    run(): Promise<{ status: OffsiteStatus; result: OffsiteResult }>;
    /** A new key and recovery code. */
    newCode(): Promise<{ status: OffsiteStatus; result: OffsiteResult }>;
    /** Check a copy and put it back, then restart (current data is backed up first). */
    restore(file: string, code?: string): Promise<OffsiteResult>;
    turnOff(): Promise<OffsiteStatus>;
  };
  app: {
    /** Tell main what Alton is doing (taskbar badge, desktop widget). */
    reportState(state: string): void;
    onCommand(cb: (c: AppCommand) => void): Unsubscribe;
    getInfo(): Promise<AppInfo>;
    /** Open one of ARC's own folders/files in Explorer (fixed set, never arbitrary paths). */
    openPath(target: OpenTarget): void;
    /** Open an http(s) link (e.g. a research source) in the default browser. */
    openUrl(url: string): void;
    resetSettings(): Promise<Settings>;
    /** Choose ARC's project folder (read-only access for self-debugging); '' if cancelled. */
    pickSourceDir(): Promise<string>;
    /** Recent errors and warnings. */
    logs(): Promise<string[]>;
    /** What Alton has done, newest first. */
    history(): Promise<ActionRecord[]>;
    clearHistory(): Promise<ActionRecord[]>;
    /** Daily copies of Alton's data (settings, notes, routines, chats), newest first. */
    backups(): Promise<BackupInfo[]>;
    backupNow(): Promise<BackupInfo[]>;
    /** Put a backup back and restart (current data is backed up first). */
    restore(name: string): Promise<boolean>;
    /** Installed plugins (JSON files in the plugins folder); also adds their routines. */
    plugins(): Promise<PluginInfo[]>;
  };
}

/** Latest weather (null until a town is set or the first fetch) plus any fetch error. */
export interface WeatherState {
  data: WeatherData | null;
  error: string | null;
}

export interface PluginInfo {
  file: string;
  name: string;
  description: string;
  routines: number;
  error: string | null;
}

export interface ApprovalRequest {
  id: string;
  title: string;
  detail: string;
}

export interface RemoteProgress {
  text: string;
  activity: string;
  done: boolean;
  error?: string;
  sources?: import('./chats').Source[];
}

/** Buttons on the desktop widget, taskbar strip, jump list and tray. */
export type DeskAction =
  | 'talk'
  | 'new-chat'
  | 'agent'
  | 'lock'
  | 'sleep'
  | 'widget'
  | 'phone'
  | 'reply'
  | 'play_pause'
  | 'next'
  | 'previous';

export interface RemoteInfo {
  running: boolean;
  /** e.g. http://192.168.1.20:47615 */
  urls: string[];
  code: string;
  paired: number;
  error: string | null;
  /** Network adapters' MAC addresses (for a Wake-on-LAN app). */
  macs: string[];
  /** The encrypted address (Tailscale HTTPS, e.g. https://pc.tail1234.ts.net), if set up. */
  secureUrl?: string | null;
  /** Unencrypted home-Wi-Fi connections allowed too. */
  plainLan?: boolean;
  /** This PC's Alton version, and the phone app's (when it has synced lately). */
  version?: string;
  phoneApp?: string | null;
}

/** An encrypted backup in the chosen folder. */
export interface OffsiteCopy {
  file: string;
  day: string;
  size: number;
}

export interface OffsiteResult {
  ok: boolean;
  message: string;
  copy?: OffsiteCopy;
  /** Only when a key is first made: write it down to restore on another PC. */
  recoveryCode?: string;
}

export interface OffsiteStatus {
  folder: string;
  /** On the same drive as Alton's data (doesn't protect against that drive failing). */
  sameDrive: boolean;
  problem: string | null;
  copies: OffsiteCopy[];
  last: { at: number; ok: boolean; message: string } | null;
}

/** A copy of Alton's data in userData/backups. */
export interface BackupInfo {
  name: string;
  at: number;
  size: number;
  /** Files that couldn't be read when the backup was made (never restored from it). */
  damaged?: string[];
}

export type OpenTarget =
  'userData' | 'appsJson' | 'settingsJson' | 'logs' | 'backups' | 'saveBackups' | 'plugins';

/** Cyberpunk 2077 mods (Mods tab). */
export interface ModsStatus {
  game: string | null;
  vortex: string | null;
  mods: number;
  files: { archives: number; cet: number; redscript: number; tweaks: number; red4ext: number };
  keySet: boolean;
  account: { name: string; premium: boolean } | null;
  checking: { done: number; total: number } | null;
  lastCheck: number;
  updates: Array<{
    modId: number;
    name: string;
    installed: string;
    latest: string;
    updatedAt: number;
    /** Where its update is up to (null = not started). */
    state: import('./cpmods').UpdateState | null;
    /** Download progress 0–100 while downloading. */
    progress: number | null;
    error: string;
  }>;
  /** "Update all" running in the background. */
  updating: { total: number; done: number; current: string } | null;
  /** Updates sent this session, newest first (installed ones stay for an hour). */
  jobs: Array<{
    modId: number;
    name: string;
    state: import('./cpmods').UpdateState;
    at: number;
    error: string;
  }>;
  dailyLeft: number;
  error: string;
}

/** Mods tab › Won't start?: the launch check plus the Vortex mod behind the culprit plugin. */
export type LaunchCheck = import('./cplaunch').LaunchReport & {
  vortexMod: { name: string; modId: number | null; version: string } | null;
  redmod: import('./cplaunch').RedmodReport | null;
  /** Crashes while playing (crash reports, quest/district, TweakXL rejections). */
  crash: import('./cpcrash').CrashSummary | null;
  /** The last script compile failed: what each mod needs (RedRequire's report). */
  scriptNeeds: import('./cpdeps').ScriptNeed[];
};

/** Mods tab › Load order. */
export interface LoadOrderReport {
  archives: number;
  /** archive\\pc\\mod\\modlist.txt: none (name order), Alton's, or another tool's. */
  modlist: 'none' | 'alton' | 'other';
  conflicts: Array<
    import('./loadorder').Conflict & { variants: boolean; winnerMod: string; loserMod: string }
  >;
  moves: import('./loadorder').Move[];
  redmod: import('./cplaunch').RedmodReport | null;
  error: string;
}

/** Mods tab › Won't start?: automatic fixes. */
export interface FixesState {
  auto: boolean;
  fixing: boolean;
  fixes: import('./cpfix').FixRecord[];
}

/** Mods tab › Outdated mods. */
export interface OutdatedReport {
  /** Shown above the list when the evidence looks unreliable. */
  warning?: string;
  mods: import('./cpoutdated').OutdatedMod[];
  removed: Array<{ folder: string; name: string; files: number; at: number }>;
  gameVersion: string;
  error: string;
}

/** Mods tab › Recommended. */
export interface RecReport {
  items: Array<import('./cprecommend').Recommendation & { thumb: string }>;
  error: string;
  showAdult: boolean;
}

/** Mods tab › Dependencies. */
export interface DepsReport {
  /** Mods whose requirements were read. */
  checked: number;
  at: number;
  missing: Array<import('./cpdeps').MissingDep & { savedFolder: string }>;
  error: string;
  premium: boolean;
  jobs: Array<{ modId: number; state: string; error: string }>;
}

/** Minecraft tab. */
export interface McProfile {
  id: string;
  name: string;
  launcher: 'Lunar Client' | 'Minecraft Launcher';
  gameVersion: string;
  loader: string;
  modsDir: string;
  mods: number;
  /** The profile Lunar has selected. */
  current: boolean;
}
export interface McUpdate {
  file: string;
  modId: string;
  name: string;
  from: string;
  to: string;
  url: string;
  filename: string;
  sha1: string;
}
export interface McReport {
  profile: McProfile | null;
  mods: import('./mcmods').McMod[];
  problems: import('./mcmods').McProblem[];
  log: string[];
  crash: { at: number; file: string; description: string; suspects: string[] } | null;
  updates: McUpdate[];
  error: string;
}
export interface McChange {
  id: string;
  at: number;
  profile: string;
  kind: 'disable' | 'enable' | 'update' | 'add';
  file: string;
  newFile?: string;
  note: string;
  undone: boolean;
}

/** Mods tab › Vortex. */
export interface VortexSyncState {
  vortexRunning: boolean;
  waiting: number;
  lastRun: { at: number; message: string; ok: boolean } | null;
  rulesAdded: Array<{ winner: string; loser: string; reason: string; at: number }>;
}
