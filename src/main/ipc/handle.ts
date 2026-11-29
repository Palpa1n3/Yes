import {
  app,
  ipcMain,
  type BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import { trustedSenderUrl } from '@shared/ipc-trust';
import type {
  EventChannel,
  EventMap,
  InvokeChannel,
  InvokeMap,
  SendChannel,
  SendMap,
} from '@shared/ipc';

type Awaitable<T> = T | Promise<T>;

/** Only Alton's own interface may call into main (see shared/ipc-trust.ts). */
function trusted(event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? '';
  const dev = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
  return trustedSenderUrl(url, dev);
}

/** Channels with a handler or listener in main (for the start-up health check). */
export const handledChannels = new Set<string>();

/** Typed wrapper around ipcMain.handle: channel name decides args and return type. */
export function handle<C extends InvokeChannel>(
  channel: C,
  fn: (...args: InvokeMap[C]['args']) => Awaitable<InvokeMap[C]['result']>,
): void {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error('Not allowed.');
    return fn(...(args as InvokeMap[C]['args']));
  });
  handledChannels.add(channel);
}

/** Typed wrapper around ipcMain.on for fire-and-forget channels. */
export function on<C extends SendChannel>(
  channel: C,
  fn: (win: BrowserWindow | null, ...args: SendMap[C]) => void,
  getWindow: () => BrowserWindow | null,
): void {
  ipcMain.removeAllListeners(channel);
  ipcMain.on(channel, (event, ...args) => {
    if (trusted(event)) fn(getWindow(), ...(args as SendMap[C]));
  });
  handledChannels.add(channel);
}

/** Typed push from main to renderer. */
export function emit<C extends EventChannel>(
  win: BrowserWindow | null,
  channel: C,
  payload: EventMap[C],
): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
