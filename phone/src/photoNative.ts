/** The bridge to the phone's photo tools (Android app only). Used by the photo screens and by
 *  nothing else: Alton's chat and tools have no way to reach it. */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PhotoItem, Picked } from '@shared/photos';

export interface Access {
  supported: boolean;
  all: boolean;
  partial: boolean;
}

export interface VaultState {
  hasPin: boolean;
  open: boolean;
  count: number;
}

export interface VaultEntry {
  key: string;
  name: string;
  video: boolean;
  date: number;
  size: number;
  thumb?: string;
}

export interface PickedPhoto extends Picked {
  video: boolean;
  thumb?: string;
  unreadable?: boolean;
}

export interface ItemRef {
  id: number;
  video: boolean;
  name?: string;
  date?: number;
}

interface PhotosPlugin {
  access(): Promise<Access>;
  askAccess(): Promise<Access>;
  scan(o: {
    withTrashed?: boolean;
    sizes?: number[];
  }): Promise<{ items: PhotoItem[]; cancelled: boolean; kept: string[] }>;
  cancelScan(): Promise<void>;
  thumbnail(o: { id: number; video: boolean; px?: number }): Promise<{ url: string }>;
  keep(o: { keys: string[]; clear?: boolean }): Promise<void>;
  remove(o: {
    items: ItemRef[];
    permanent?: boolean;
  }): Promise<{ done: number; cancelled: boolean }>;
  pick(): Promise<{ picked: PickedPhoto[] }>;
  secure(o: { on: boolean }): Promise<void>;
  vaultStatus(): Promise<VaultState>;
  vaultSetPin(o: { pin: string }): Promise<VaultState>;
  vaultUnlock(o: { pin: string }): Promise<VaultState>;
  vaultLock(): Promise<void>;
  vaultAdd(o: { items: ItemRef[] }): Promise<{ safe: number[]; failed: number }>;
  vaultList(): Promise<{ items: VaultEntry[] }>;
  vaultView(o: { key: string }): Promise<{ url: string }>;
  vaultExport(o: { key: string }): Promise<void>;
  vaultDelete(o: { key: string }): Promise<VaultState>;
  addListener(
    event: 'photoScan',
    cb: (p: { done: number; total: number }) => void,
  ): Promise<PluginListenerHandle>;
}

export const Photos = registerPlugin<PhotosPlugin>('AltonPhotos');
