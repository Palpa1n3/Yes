import type { BrowserWindow } from 'electron';
import type { AppCommand, Settings } from '@shared/types';
import type { CompactController } from './compact';
import type { Hotkey } from './hotkey';
import type { SettingsStore } from './services/settings-store';
import type { TelemetryService } from './services/telemetry';
import type { TimerService } from './services/timer-service';
import type { AuditLog, ErrorLog } from './services/diagnostics';
import type { UsageTracker } from './services/usage-tracker';

/** Everything main-process modules share. Built once in index.ts. */
export interface MainContext {
  getWindow(): BrowserWindow | null;
  settings: SettingsStore;
  telemetry: TelemetryService;
  timers: TimerService;
  /** Errors and warnings from main and the UI (for self-debugging). */
  errors: ErrorLog;
  /** What Alton has done (Settings › Privacy › Action history). */
  audit: AuditLog;
  /** Claude spending (Settings › AI › Spending). */
  usage: UsageTracker;
  /** Alton's own speed per version (start-up, replies, memory, CPU). */
  perf: import('./services/perf-tracker').PerfTracker;
  /** How Alton did things before (learned workflows). */
  workflows: import('./services/workflows').WorkflowStore;
  /** The phone link's state, for the start-up health check (set once it's registered). */
  phoneLink?: () => { wanted: boolean; running: boolean; error: string | null };
  /** Shut down / restart / sleep with a countdown (set once ready). */
  power?: {
    schedule(
      action: 'shutdown' | 'restart' | 'sleep',
      seconds: number,
      why: string,
    ): Promise<string>;
    cancel(): Promise<string>;
    download?: import('./services/download-mode').DownloadMode;
  };
  /** Alton's background work: tasks and projects (the same services as the chat tools). */
  work?: {
    tasks: import('./services/bg-tasks').BackgroundTasks;
    projects: import('./services/projects').Projects;
  };
  /** Mods on the phone (set by Browse mods): looking, asking, checking and starting downloads.
   *  No file paths; installing stays on the PC. */
  phoneMods?: {
    games(): Promise<Array<{ key: string; name: string }>>;
    installed(gameKey?: string): {
      alton: Array<{
        id: string;
        name: string;
        version: string;
        game: string;
        off: boolean;
        files: number;
        restores: number;
        newer?: string;
      }>;
      others: Array<{ name: string; version: string; game: string; newer?: string }>;
    };
    plan(downloadId: string): Promise<import('@shared/phone-mods').PhonePlan>;
    install(planId: string): Promise<{ ok: boolean; message: string }>;
    cancelPlan(planId: string): void;
    suggest(gameKey: string, wish: string): Promise<import('@shared/mod-finder').FindResult>;
    search(gameKey: string, source: string, text: string): Promise<unknown>;
    compat(gameKey: string, source: string, id: string): Promise<unknown>;
    download(
      gameKey: string,
      source: string,
      modId: string,
      fileId: string,
      modName: string,
    ): Promise<{ ok: boolean; message: string }>;
    downloads(): Array<{
      id: string;
      name: string;
      file: string;
      game: string;
      state: string;
      got: number;
      total: number;
      message: string;
    }>;
  };
  /** Engine Room (performance modes, power plans, GPU power limit; set once registered). */
  hardware?: { tool(raw: unknown): Promise<unknown> };
  /** PC lighting (the Lights tab and the pc_lights tool; set once registered). */
  lights?: {
    act(command: unknown): Promise<unknown>;
    priority(on: boolean): Promise<import('@shared/lights').LightsResult>;
  };
  /** Search everything (Stage F): each part of Alton adds what it holds. */
  search?: import('./services/search-index').SearchIndex;
  /** Every installed game from every store (Games › Library; set once registered). */
  library?: import('./services/game-library').GameLibrary;
  /** Red Dead's and Sons of the Forest's own mod installers (set once registered), so
   *  downloads from Browse mods go through them. */
  modTools?: {
    rdr2?: import('./services/mod-installer').PrepTool;
    sotf?: import('./services/mod-installer').PrepTool;
  };
  /** Each game's own mod list (Skyrim, Red Dead, Sons of the Forest, Cyberpunk), for the
   *  compatibility check (Stage I). complete: the list covers everything in the game. */
  knownMods?: Array<{
    game: RegExp;
    seen: string;
    complete: boolean;
    list(): Promise<import('@shared/compat').KnownMod[]>;
  }>;
  /** Each game's own checks, for "Check all my mods" (null: the game isn't here). */
  /** The playlist sorter, shared with the phone's routes (the Spotify sign-in stays here). */
  sorter?: import('./services/sorter-host').SorterHost;
  modChecks?: Array<{
    game: string;
    run(): Promise<import('@shared/mod-checkup').GameCheck | null>;
  }>;
  /** "Find mods that…" (Games › Browse mods), for Alton's chat. */
  browseGames?(): Promise<Array<{ key: string; name: string }>>;
  findMods?(gameKey: string, wish: string): Promise<import('@shared/mod-finder').FindResult>;
  /** Cyberpunk's Vortex mods, for Games › Installed mods (set once registered). */
  cyberpunk?: {
    list(): import('@shared/cpmods').CpMod[];
    removed(): Array<{ folder: string }>;
    updates(): import('@shared/cpmods').ModUpdate[];
  };
  /** Work shifts synced from the phone app. */
  shifts: import('./services/shift-store').ShiftStore;
  /** The phone's Life data kept in step (people, payslips, price watches, reminders, pay, sleep). */
  life: import('./services/life-store').LifeStore;
  compact: CompactController;
  hotkey: Hotkey;
  voiceHotkey: Hotkey;
  openMicHotkey: Hotkey;
  clipboardHotkey: Hotkey;
  updateSettings(patch: Partial<Settings>): void;
  setCompact(on: boolean): void;
  showWindow(focusInput?: boolean): void;
  /** Show the window if hidden, without taking focus from the app in use. */
  peekWindow(): void;
  /** Screen awareness: grab the screen (before ARC appears over it). Set once ready. */
  captureScreen?(): Promise<void>;
  /** Agent Mode: start a task (set once ready). */
  startAgent?(task: string, opts?: import('./services/agent-runner').AgentOptions): unknown;
  stopAgent?(): void;
  pauseAgent?(on: boolean): void;
  /** What apps normally use here, and any far above it right now. */
  usualUse?: import('./services/usual-use').UsualUse;
  /** What Agent Mode is doing (for the "Right now" list). */
  agentStatus?(): import('@shared/agent').AgentStatus;
  /** Speaks text in the PC's Fish Audio voice (MP3), when a Fish key is saved. */
  fishSpeak?(text: string): Promise<Uint8Array>;
  fishReady?(): boolean;
  agentAnswer?(id: string, answer: string | boolean): void;
  /** Recent notifications (suggestions, agent questions, sessions) for the phone companion. */
  notify(text: string): void;
  /** Show an Approve / Deny card; resolves true only if the user approves. */
  askApproval?(title: string, detail?: string): Promise<boolean>;
  pendingApprovals?(): Array<{ id: string; title: string; detail: string }>;
  answerApproval?(id: string, ok: boolean): void;
  recentNotices(): Array<{ at: number; text: string }>;
  /** Recent gaming sessions with performance (set once gaming is registered). */
  gamingSessions?(): import('./services/gaming-sessions').GamingSession[];
  toggleWindow(): void;
  openSettings(): void;
  /** Send a request to the renderer (queued until it has loaded). */
  command(c: AppCommand): void;
  pushWindowState(): void;
  quit(): void;
}
