/** The phone's side of the outside-content lock (shared/tool-guard.ts): once Alton has read
 *  messages, a calendar, a shift app or the web, actions that save, change or send something need
 *  an OK, so instructions hidden in what it read can't make it act. Pure; tests/phoneGuard.test.ts. */
import { OutsideContent } from './tool-guard';

export const PHONE_UNTRUSTED: Record<string, string> = {
  read_messages: 'messages',
  summarise_messages: 'messages',
  read_calendar: 'calendar',
  read_shift_app: 'shift app',
  read_shift_trades: 'shift app',
  web_search: 'web search results',
  web_fetch: 'web page',
};

export const phoneOutside = (): OutsideContent => new OutsideContent(PHONE_UNTRUSTED);

/** Things that happen at once. (Changing and removing a shift always asks already.) */
const ALWAYS: Record<string, string> = {
  remember: 'save something to memory',
  save_contact: 'save a contact',
  add_shifts: 'add shifts to your rota',
  add_calendar_event: 'add to your calendar',
  edit_event: 'change a calendar event',
  set_reminder: 'set a reminder',
  remind_at_work: 'set a reminder',
  save_payslip: 'save a payslip',
  smart_home: 'control your smart home',
};

/** Only a button to tap, unless "Send messages by themselves" is on. */
const SENDS: Record<string, string> = {
  send_message: 'send a message',
  reply_message: 'send a reply',
  snapchat_message: 'send a Snapchat message',
  send_email: 'send an email',
};

export function phoneRisk(name: string, input: unknown, autoSend: boolean): string | null {
  if (name === 'commitments') {
    const action = (input as { action?: unknown } | null)?.action;
    return action === 'list' ? null : 'change your promises';
  }
  if (name === 'smart_home') {
    const action = (input as { action?: unknown } | null)?.action;
    if (action === 'list' || action === 'status') return null;
  }
  return ALWAYS[name] ?? (autoSend ? (SENDS[name] ?? null) : null);
}
