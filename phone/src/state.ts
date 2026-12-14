/** The phone app's saved state (S) and its defaults. Screens read S; only main.ts replaces it, through setState(). */
import { type ThemeMode } from '@shared/design-tokens';
import { type GoalOp } from '@shared/goal-ops';
import type { Commitment } from '@shared/commitments';
import type { Practice } from '@shared/guitar';
import { type LifeMeta } from '@shared/life-sync';
import { type PhoneAvatar } from '@shared/looks';
import { type Payslip, type PriceWatch } from '@shared/money';
import { type Personality } from '@shared/personalities';
import { type MemoryOp, type Person, type PhoneChat, type SyncFromPc } from '@shared/phone';
import { type Profile } from '@shared/profile-sync';
import { DEFAULT_PROMPTS, type SavedPrompt } from '@shared/prompts';
import { type PayCycle, type Shift, type ShiftAlarmRule } from '@shared/shifts';
import { type ThemeId } from '@shared/types';
import { type UiStyle, cleanUiStyle } from '@shared/ui-style';
import { type DayUsage, type SharedBudget } from '@shared/usage';
import { type VoiceFix } from '@shared/vocab';
import { toast } from './dom';
export interface State {
  model: string;
  name: string;
  userName: string;
  systemPrompt: string;
  memories: string[];
  lists: SyncFromPc['lists'];
  chats: PhoneChat[];
  people: Person[];
  pcUrl: string;
  macs: string[];
  country: string;
  speak: boolean;
  autoSend: boolean;
  /** Learned on the phone, not yet sent to the PC. */
  newMemories: string[];
  newListItems: Array<{ list: string; text: string }>;
  lastPcSync: number;
  lastExport: number;
  /** Ticked off / deleted on the phone, not yet sent to the PC. */
  listOps: Array<{ list: string; text: string; op: 'done' | 'remove' }>;
  /** Goal changes waiting to go to the PC. */
  goalOps: GoalOp[];
  goals: Array<{ title: string; progress: number }>;
  /** Memories deleted or reworded here, and chats deleted here, waiting to go to the PC. */
  memoryOps: MemoryOp[];
  /** Your names and personality as the PC last gave them, to tell what changed here. */
  pcProfile: Profile | null;
  chatDrops: string[];
  /** The PC applies those, and never asks one message twice (from its last sync). */
  pcDrops: boolean;
  notes: string[];
  newNotes: string[];
  /** Claude spending on this phone, per day. */
  usage: DayUsage[];
  /** Monthly limit in dollars for a warning (0 = none). */
  budget: number;
  /** The PC's shared spending figures at the last sync (one limit for both). */
  sharedBudget: SharedBudget | null;
  /** Saved prompts from the PC (/fix, /summarize...). */
  prompts: SavedPrompt[];
  /** Chats with a message waiting for signal. */
  queue: string[];
  /** Saver mode: Haiku, a shorter history and fewer web searches. */
  saver: boolean;
  /** Accent colour from the PC (#rrggbb, '' = default) and the avatar to draw. */
  accent: string;
  avatar: PhoneAvatar;
  /** Alton's spoken voice on this phone ('' = best English voice) and speed. */
  voiceName: string;
  voiceRate: number;
  /** Learnt from voice training on the phone (and synced from the PC). */
  voiceFixes: VoiceFix[];
  /** Reminders set from the phone (shown in People › Reminders). */
  reminders: Array<{ what: string; at: number }>;
  /** The PC's HTTPS address over Tailscale (tailscale serve), for automatic switching. */
  pcHttps: string;
  /** Follow the PC's look / personality when connected (off: this phone's own). */
  matchLook: boolean;
  matchPersonality: boolean;
  theme: ThemeId;
  /** Dark, light or follow the phone (from the PC's look when matching it). */
  themeMode: ThemeMode;
  /** Avatar size, glow and motion, steps 1–5 (like the PC). */
  avatarSize: number;
  avatarGlow: number;
  avatarMotion: number;
  timeTint: boolean;
  snow: boolean;
  /** This phone's own personality (used when not following the PC). */
  personality: Personality | null;
  /** Where Alton's voice comes from: automatic, this phone's voices, the PC (Fish Audio through
   *  the PC), or Fish Audio with a key on this phone. And what the PC uses. */
  voiceSource: 'auto' | 'phone' | 'pc' | 'fish';
  pcVoice: SyncFromPc['voice'] | null;
  /** Fish Audio voice ID typed on the phone ('' = the PC's, else the default). */
  fishVoiceId: string;
  /** Watch heads-ups (notifications a Fitbit etc. shows): shift the evening before (hour),
   *  time to leave, morning summary (hour). */
  watchEve: boolean;
  /** New watch heads-ups: rota changes, 30 min left (and the usual break, minutes after the
   *  start; 0 = off), the trip's weather with leave-by, payday, and the end-of-shift summary. */
  watchRota: boolean;
  watchShiftLeft: boolean;
  breakAfter: number;
  watchLeaveWx: boolean;
  watchPayday: boolean;
  watchSummary: boolean;
  /** "Running late" on the leave-by heads-up: who (a saved person or a number) and the text. */
  lateTo: string;
  lateText: string;
  eveHour: number;
  watchLeave: boolean;
  watchMorning: boolean;
  morningHour: number;
  /** Alarms Alton sets are also said out loud to Alexa (and shift alarms too, if wanted). */
  alarmAlexa: boolean;
  shiftAlexa: boolean;
  /** How to reach Alexa: typed in the Alexa app (Android app) or said out loud to the Echo. */
  alexaVia: 'app' | 'speak';
  /** The Echo's name as it shows in the Alexa app ('' = Alexa decides). */
  alexaDevice: string;
  /** Read new messages out loud (Android app): off, with headphones/car Bluetooth, or always. */
  announce: 'off' | 'headphones' | 'always';
  /** Favourite people (read straight away, word for word; others are summarised). */
  msgFavs: string[];
  /** Send new messages to the PC (it reads them out at your desk). */
  msgToPc: boolean;
  /** "While you were away" card on Today after 30+ minutes. */
  catchupPhone: boolean;
  /** When the app was last put away (for the catch-up card). */
  awayAt: number;
  quietFrom: number;
  quietTo: number;
  /** Lock screen live wallpaper (Android app): what to draw, where, and how big. */
  lsVariant: 'cloud' | 'sphere';
  lsPos: 'shortcuts' | 'top-right' | 'top-left' | 'top-middle' | 'bottom';
  lsSize: 'small' | 'medium';
  lsClock: boolean;
  lsLockOnly: boolean;
  /** Show the real weather (rain, snow, storms, fog) on the background. */
  weatherFx: boolean;
  /** Background style, picture darkness (%), and interface options. */
  bg:
    | 'aurora'
    | 'grid'
    | 'stars'
    | 'circuit'
    | 'plain'
    | 'photo'
    | 'nebula'
    | 'ocean'
    | 'sunset'
    | 'forest'
    | 'hex'
    | 'carbon'
    | 'bokeh'
    | 'rings'
    | 'drift'
    | import('@shared/backdrops').SpaceBackdrop;
  bgDim: number;
  uiText: 's' | 'm' | 'l' | 'xl';
  uiCorners: 'round' | 'soft' | 'sharp';
  uiPanels: 'glass' | 'solid' | 'outline';
  uiChat: 'bubbles' | 'minimal';
  uiCompact: boolean;
  /** Fonts, glass panels, chat look, tab bar, spacing and motion (Settings › Look › Interface). */
  uiStyle: UiStyle;
  uiScan: boolean;
  /** Driving mode reads new messages out. */
  readOut: boolean;
  /** Android app: the shift app to read, setting shift alarms by themselves, and which are set. */
  shiftApp: string;
  shiftAppName: string;
  /** A tab to tap after opening it (where the rota is), e.g. "Schedule". */
  shiftTab: string;
  /** "At work": where (set on the phone), which lists to show, and the before-you-leave note. */
  /** Read the shift app by itself while charging. */
  autoRota: boolean;
  autoRotaLast: number;
  workName: string;
  workSet: boolean;
  /** The workplace on the map, and how close counts as there (metres). */
  workLat: number;
  workLon: number;
  workRadius: number;
  workLists: string[];
  workEnd: boolean;
  workEndLead: number;
  /** Send texts/WhatsApp/Snapchat/replies straight away (no tap). */
  autoMessages: boolean;
  /** The rota app's "next week" button, and how many weeks to read. */
  shiftNext: string;
  shiftWeeks: number;
  autoAlarms: boolean;
  alarmsSet: string[];
  /** Saved prompts were changed on the phone: keep them rather than the PC's. */
  promptsMine: boolean;
  /** Send chats to the PC's Alton (full tools) when connected. */
  usePc: boolean;
  /** The connected PC's name and Alton version. */
  pcName: string;
  pcVersion: string;
  /** Upcoming shifts last sent to the PC (so they're only sent when they change). */
  shiftsSent: string;
  /** The PC keeps the rota, at-work notes and work settings in the Life records (1.55+): shift
   *  changes and removals then go both ways, and the old shift merge is left out. */
  pcWork: boolean;
  /** The at-work notes Android is holding (mirrored at each sync, so the PC can list them). */
  workNotes: Array<{ text: string; at: number }>;
  /** App lock: salted SHA-256 of the PIN ('' = no lock). */
  pinHash: string;
  /** How many digits the PIN has (0 = not known yet), so the pad unlocks by itself. */
  pinLen: number;
  pinSalt: string;
  /** Shifts already put in the calendar (start/end keys), so they aren't added twice. */
  addedShifts: string[];
  /** Shifts read from rotas (upcoming and the last week). */
  shifts: Shift[];
  /** Wake-up alarm this long before a shift, unless a rule gives an exact time. */
  shiftLead: number;
  shiftRules: ShiftAlarmRule[];
  /** Shifts whose "tomorrow" card was closed. */
  shiftCardsDone: string[];
  /** Hourly pay (0 = don't show pay) and unpaid break per long shift, in minutes. */
  payRate: number;
  unpaidBreak: number;
  /** The break comes off every shift (not just ones over 6 hours). */
  breakAll: boolean;
  /** A known payday ("2026-12-11"), how often pay comes, and how many days before payday the paid period ends. */
  payNext: string;
  payCycle: PayCycle;
  payLag: number;
  /** The payday's own week isn't paid (the period ends the Sunday before payday). */
  payWeekOff: boolean;
  /** Promises, shared with the PC (shared/commitments.ts). */
  commitments: Commitment[];
  /** The PC has said it takes promises, so they have all been sent once. */
  pcPromises: boolean;
  /** Guitar practice, shared with the PC (shared/guitar.ts). */
  practice: Practice[];
  /** The PC has said it takes practice logs, so they have all been sent once. */
  pcPractice: boolean;
  /** Sync v2: what each Life record looked like when last seen (shared/life-sync.ts). */
  lifeMeta: LifeMeta;
  /** When Life records were last sent to the PC. */
  lifeSentAt: number;
  paydaysAdded: string[];
  /** Minutes to get to work, for "leave by". */
  travel: number;
  /** Words that mark a calendar event as a shift (From my calendar). */
  shiftWords: string;
  /** Last backup saved, and when the reminder was last put off (ms). */
  lastBackup: number;
  backupSnooze: number;
  /** Sleep planner: bedtime nudges on, hours wanted, minutes of wind-down. */
  sleepOn: boolean;
  sleepHours: number;
  windDown: number;
  /** Spending: bank apps whose payment notifications are kept (packages and names). */
  spendApps: string[];
  spendNames: string[];
  /** The shift app's tab with open shifts / swaps. */
  tradeTab: string;
  /** Payslips read by Alton (newest last) — for checking pay and a truer take-home. */
  payslips: Payslip[];
  /** Prices being watched ("Watch this"), checked about once a day. */
  priceWatches: PriceWatch[];
}
export const KEY = 'alton-phone-v1';
export const DEFAULTS: State = {
  model: 'claude-haiku-5-5',
  name: 'Alton',
  userName: '',
  systemPrompt: '',
  memories: [],
  lists: [],
  chats: [],
  people: [],
  pcUrl: '',
  macs: [],
  country: '44',
  speak: false,
  autoSend: true,
  newMemories: [],
  newListItems: [],
  lastPcSync: 0,
  lastExport: 0,
  listOps: [],
  goalOps: [],
  goals: [],
  memoryOps: [],
  pcProfile: null,
  chatDrops: [],
  pcDrops: false,
  notes: [],
  newNotes: [],
  usage: [],
  budget: 0,
  sharedBudget: null,
  prompts: DEFAULT_PROMPTS,
  queue: [],
  saver: false,
  accent: '',
  avatar: 'orb',
  voiceName: '',
  voiceRate: 1,
  voiceFixes: [],
  reminders: [],
  pcHttps: '',
  matchLook: true,
  matchPersonality: true,
  theme: 'arc-cyan',
  themeMode: 'dark',
  avatarSize: 3,
  avatarGlow: 3,
  avatarMotion: 3,
  timeTint: true,
  snow: true,
  personality: null,
  promptsMine: false,
  voiceSource: 'auto',
  pcVoice: null,
  fishVoiceId: '',
  watchEve: true,
  watchRota: true,
  watchShiftLeft: true,
  breakAfter: 0,
  watchLeaveWx: true,
  watchPayday: true,
  watchSummary: true,
  lateTo: '',
  lateText: 'Running 10 min late',
  eveHour: 20,
  watchLeave: true,
  watchMorning: true,
  morningHour: 7,
  alarmAlexa: true,
  shiftAlexa: false,
  alexaVia: 'app',
  alexaDevice: '',
  announce: 'off',
  msgFavs: [],
  msgToPc: true,
  catchupPhone: true,
  awayAt: 0,
  quietFrom: 23,
  quietTo: 7,
  weatherFx: true,
  lsVariant: 'sphere',
  lsPos: 'shortcuts',
  lsSize: 'small',
  lsClock: false,
  lsLockOnly: true,
  bg: 'aurora',
  bgDim: 60,
  uiText: 'm',
  uiCorners: 'round',
  uiPanels: 'glass',
  uiChat: 'bubbles',
  uiCompact: false,
  uiStyle: cleanUiStyle({}),
  uiScan: false,
  readOut: true,
  shiftApp: '',
  shiftAppName: '',
  shiftTab: '',
  autoRota: true,
  autoRotaLast: 0,
  workName: '',
  workSet: false,
  workLat: 0,
  workLon: 0,
  workRadius: 150,
  workLists: ['Shopping'],
  workEnd: true,
  workEndLead: 0,
  autoMessages: true,
  shiftNext: '',
  shiftWeeks: 2,
  autoAlarms: true,
  alarmsSet: [],
  usePc: true,
  pcName: '',
  pcVersion: '',
  shiftsSent: '',
  pcWork: false,
  workNotes: [],
  pinHash: '',
  pinLen: 0,
  pinSalt: '',
  addedShifts: [],
  shifts: [],
  shiftLead: 90,
  shiftRules: [],
  shiftCardsDone: [],
  payRate: 0,
  unpaidBreak: 0,
  breakAll: false,
  payNext: '',
  payCycle: 28,
  payLag: 0,
  payWeekOff: true,
  commitments: [],
  pcPromises: false,
  practice: [],
  pcPractice: false,
  lifeMeta: {},
  lifeSentAt: 0,
  paydaysAdded: [],
  travel: 0,
  shiftWords: 'shift, work',
  lastBackup: 0,
  backupSnooze: 0,
  sleepOn: true,
  sleepHours: 8,
  windDown: 45,
  spendApps: [],
  spendNames: [],
  tradeTab: 'Shift Trade',
  payslips: [],
  priceWatches: [],
};
export const ls = {
  get: (k: string): string | null => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string): void => {
    try {
      localStorage.setItem(k, v);
    } catch {
      toast('This phone’s storage is full; old chats may not be saved.');
    }
  },
  del: (k: string): void => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};
export let S: State = { ...DEFAULTS, ...(JSON.parse(ls.get(KEY) ?? '{}') as Partial<State>) };
// Older versions had a single "Compact spacing" switch.
S.uiStyle = cleanUiStyle(S.uiStyle ?? (S.uiCompact ? { spacing: 'compact' } : {}));
/** Replace the whole state (restoring a backup, applying a set of changes). Every file sees the
 *  new one, because they all import S from here. */
export function setState(next: State): void {
  S = next;
}
