/** The phone app's core actions, for the screen modules. main.ts fills these in when it starts,
 *  so a screen never imports main.ts (main imports the screens, not the other way round). */
import type { Payment } from '@shared/spending';
import type { PcConn } from './pc';
import type { PhoneChat } from '@shared/phone';
import { S } from './state';

const notReady = (): never => {
  throw new Error('The phone app hasn’t started yet.');
};

export const app: {
  /** Save the state and tell the parts that follow it. */
  save(): void;
  /** Show a screen (home, chat, life, pc, more…). */
  setView(v: string): void;
  /** Send a message in the current chat (as if typed). */
  send(text?: string, expanded?: boolean, typed?: string): void;
  renderPayCard(): void;
  /** Card payments read from bank notifications. */
  payments(): Promise<Payment[]>;
  /** The paired PC's address and token, or null when it isn't paired. */
  conn(): PcConn | null;
  /** Re-plan the watch and phone notifications. */
  scheduleWatch(): Promise<void>;
  /** Show the log of what the phone read from other apps. */
  showReadLog(): Promise<void>;
  /** Add a photo (or PDF) to the next message, then redraw the thumbnails. */
  addPending(p: { data: string; thumb: string }): void;
  renderThumbs(): void;
  renderPeople(): void;
  renderMsgs(activity?: string): void;
  renderSettings(): void;
  /** Where the phone is (asks for permission the first time). */
  locate(): Promise<{ lat: number; lon: number } | null>;
  newChat(research?: boolean): PhoneChat;
  /** Switch to a chat (or none). */
  setChatId(id: string | null): void;
} = {
  scheduleWatch: notReady,
  showReadLog: notReady,
  addPending: notReady,
  renderThumbs: notReady,
  renderPeople: notReady,
  renderMsgs: notReady,
  renderSettings: notReady,
  locate: notReady,
  newChat: notReady,
  setChatId: notReady,
  conn: notReady,
  save: notReady,
  setView: notReady,
  send: notReady,
  renderPayCard: notReady,
  payments: notReady,
};

/** Money in the phone's currency (from its country code). */
export const money = (n: number): string =>
  new Intl.NumberFormat(navigator.language || 'en-GB', {
    style: 'currency',
    currency: S.country === '1' ? 'USD' : S.country === '353' ? 'EUR' : 'GBP',
  }).format(n);
