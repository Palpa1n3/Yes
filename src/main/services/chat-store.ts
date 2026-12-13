/** Saved chats: userData/chats/index.json (titles, order, active chat) plus one
 *  messages file per chat. When "Remember conversations" is off nothing is written. */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_CHAT_MESSAGES,
  applyChatEdit,
  NEW_CHAT_TITLE,
  titleFrom,
  type ChatEdit,
  type ChatMeta,
  type ChatsState,
} from '@shared/chats';
import type { StoredMessage } from '@shared/types';
import { settleMessages, validMessage } from './history-store';

export interface ChatStoreDeps {
  dir: string;
  /** Old single-conversation history to move into the first chat. */
  legacyHistory?: string;
  persist(): boolean;
  now?: () => number;
  onChange?(s: ChatsState): void;
}

const ID = /^c[a-z0-9]{6,24}$/;

const MAX_DELETED = 300;

export class ChatStore {
  private chats: ChatMeta[] = [];
  private activeId = '';
  /** Chats deleted here, so the phone drops its copy and an old copy doesn't bring one back. */
  private deleted: Array<{ id: string; at: number }> = [];
  private memory = new Map<string, StoredMessage[]>();
  private readonly now: () => number;

  constructor(private readonly d: ChatStoreDeps) {
    this.now = d.now ?? Date.now;
  }

  private file(id: string): string {
    return join(this.d.dir, `${id}.json`);
  }

  private newId(): string {
    return `c${this.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }

  load(): void {
    try {
      const raw = JSON.parse(
        readFileSync(join(this.d.dir, 'index.json'), 'utf8'),
      ) as Partial<ChatsState>;
      this.chats = (Array.isArray(raw.chats) ? raw.chats : [])
        .filter(
          (c): c is ChatMeta =>
            !!c && typeof c.id === 'string' && ID.test(c.id) && typeof c.title === 'string',
        )
        .map((c) => ({
          id: c.id,
          title: c.title.slice(0, 80) || NEW_CHAT_TITLE,
          createdAt: Number(c.createdAt) || this.now(),
          updatedAt: Number(c.updatedAt) || this.now(),
          pinned: c.pinned === true,
          ...(Number(c.titleAt) > 0 ? { titleAt: Number(c.titleAt) } : {}),
          ...(Number(c.pinnedAt) > 0 ? { pinnedAt: Number(c.pinnedAt) } : {}),
          research: c.research === true,
          ...(typeof c.phoneId === 'string' ? { phoneId: c.phoneId.slice(0, 40) } : {}),
        }));
      this.activeId = typeof raw.activeId === 'string' ? raw.activeId : '';
      const gone = (raw as { deleted?: unknown }).deleted;
      this.deleted = (Array.isArray(gone) ? gone : [])
        .filter(
          (d): d is { id: string; at: number } =>
            !!d && typeof d.id === 'string' && typeof d.at === 'number',
        )
        .slice(-MAX_DELETED);
    } catch {
      this.chats = [];
    }
    // First run after the update: the old conversation becomes the first chat.
    if (!this.chats.length && this.d.legacyHistory && existsSync(this.d.legacyHistory)) {
      try {
        const old = (JSON.parse(readFileSync(this.d.legacyHistory, 'utf8')) as unknown[]).filter(
          validMessage,
        );
        if (old.length) {
          const first = old.find((m) => m.role === 'user');
          const meta = this.add(
            first && first.role === 'user' ? titleFrom(first.text) : 'Earlier chat',
          );
          meta.createdAt = old[0]?.timestamp ?? meta.createdAt;
          meta.updatedAt = old.at(-1)?.timestamp ?? meta.updatedAt;
          this.write(meta.id, old);
        }
        rmSync(this.d.legacyHistory, { force: true });
      } catch {
        /* ignore an unreadable old file */
      }
    }
    if (!this.chats.some((c) => c.id === this.activeId))
      this.activeId = this.sorted()[0]?.id ?? this.add().id;
    this.saveIndex();
  }

  private sorted(): ChatMeta[] {
    return [...this.chats].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  state(): ChatsState {
    return { activeId: this.activeId, chats: this.sorted().map((c) => ({ ...c })) };
  }

  get(id: string): ChatMeta | undefined {
    return this.chats.find((c) => c.id === id);
  }

  private add(title = NEW_CHAT_TITLE): ChatMeta {
    const t = this.now();
    const meta: ChatMeta = {
      id: this.newId(),
      title,
      createdAt: t,
      updatedAt: t,
      pinned: false,
      research: false,
    };
    this.chats.push(meta);
    this.activeId = meta.id;
    return meta;
  }

  /** A new empty chat (reuses an existing empty one rather than piling them up). */
  create(research = false): ChatMeta {
    const empty = this.chats.find((c) => c.title === NEW_CHAT_TITLE && !this.messages(c.id).length);
    const meta = empty ?? this.add();
    meta.research = research;
    meta.updatedAt = this.now();
    this.activeId = meta.id;
    this.changed();
    return { ...meta };
  }

  open(id: string): StoredMessage[] {
    if (!this.get(id)) throw new Error('That chat no longer exists.');
    this.activeId = id;
    this.changed();
    return this.messages(id);
  }

  messages(id: string): StoredMessage[] {
    const mem = this.memory.get(id);
    if (mem) return mem;
    try {
      const raw: unknown = JSON.parse(readFileSync(this.file(id), 'utf8'));
      return Array.isArray(raw) ? raw.filter(validMessage) : [];
    } catch {
      return [];
    }
  }

  /** Called after a chat's messages are saved (memory learning listens). */
  onSaved?: (id: string) => void;

  save(id: string, messages: StoredMessage[]): void {
    const meta = this.get(id);
    if (!meta) return;
    const settled = settleMessages(messages).slice(-MAX_CHAT_MESSAGES);
    const before = this.messages(id);
    this.write(id, settled);
    const firstUser = settled.find((m) => m.role === 'user');
    let changed = false;
    if (meta.title === NEW_CHAT_TITLE && firstUser && firstUser.role === 'user') {
      meta.title = titleFrom(firstUser.text);
      changed = true;
    }
    // Only real conversation moves a chat to the top (not greetings or notices).
    const real = (ms: StoredMessage[]): number =>
      ms.filter((m) => m.role === 'user' || m.role === 'command').length;
    if (real(settled) !== real(before)) {
      meta.updatedAt = this.now();
      changed = true;
    }
    if (changed) this.changed();
    if (real(settled) !== real(before)) this.onSaved?.(id);
  }

  /** A chat from the phone app: new messages are added to the matching chat (or a new one).
   *  Returns how many messages were added. The chat open on the PC doesn't change. */
  importPhoneChat(c: {
    id: string;
    title: string;
    research: boolean;
    messages: Array<{
      role: string;
      text: string;
      at: number;
      sources?: Array<{ url: string; title: string }>;
    }>;
  }): number {
    const prevActive = this.activeId;
    let meta = this.get(c.id) ?? this.chats.find((x) => x.phoneId === c.id);
    if (!meta) {
      const gone = this.deleted.find((d) => d.id === c.id);
      if (gone && !c.messages.some((m) => Number(m.at) > gone.at)) return 0;
      this.deleted = this.deleted.filter((d) => d !== gone);
      meta = this.add(c.title.slice(0, 80) || NEW_CHAT_TITLE);
      meta.phoneId = c.id.slice(0, 40);
      meta.research = c.research === true;
      this.activeId = prevActive || meta.id;
    }
    const current = this.messages(meta.id);
    const lastAt = current.reduce((n, m) => Math.max(n, m.timestamp), 0);
    const fresh: StoredMessage[] = c.messages
      .filter(
        (m) =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          Number(m.at) > lastAt,
      )
      .slice(-MAX_CHAT_MESSAGES)
      .map((m, i) =>
        m.role === 'user'
          ? {
              id: `ph-${m.at}-${i}`,
              role: 'user' as const,
              text: m.text.slice(0, 20_000),
              timestamp: Number(m.at),
            }
          : {
              id: `ph-${m.at}-${i}`,
              role: 'assistant' as const,
              text: m.text.slice(0, 60_000),
              timestamp: Number(m.at),
              streaming: false,
              revealed: true,
              ...(Array.isArray(m.sources) && m.sources.length
                ? { sources: m.sources.slice(0, 20) }
                : {}),
            },
      );
    if (fresh.length) this.save(meta.id, [...current, ...fresh]);
    else this.changed();
    return fresh.length;
  }

  rename(id: string, title: string): void {
    const meta = this.get(id);
    const t = title.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!meta || !t) return;
    meta.title = t;
    meta.titleAt = this.now();
    this.changed();
  }

  setPinned(id: string, pinned: boolean): void {
    const meta = this.get(id);
    if (!meta) return;
    meta.pinned = pinned;
    meta.pinnedAt = this.now();
    this.changed();
  }

  /** Renames and pins made here, for the phone. A pin from before times were kept counts as
   *  the oldest change. */
  edits(): ChatEdit[] {
    return this.chats
      .filter((c) => c.titleAt || c.pinnedAt || c.pinned)
      .map((c) => ({
        id: c.phoneId ?? c.id,
        ...(c.titleAt ? { title: c.title, titleAt: c.titleAt } : {}),
        ...(c.pinnedAt || c.pinned ? { pinned: c.pinned, pinnedAt: c.pinnedAt ?? 1 } : {}),
      }));
  }

  /** A rename or pin from the phone; taken only where it is newer than ours. */
  applyEdit(edit: ChatEdit): void {
    const meta = this.get(edit.id) ?? this.chats.find((c) => c.phoneId === edit.id);
    if (meta && applyChatEdit(meta, edit, this.now())) this.changed();
  }

  setResearch(id: string, research: boolean): void {
    const meta = this.get(id);
    if (!meta) return;
    meta.research = research;
    this.changed();
  }

  deletions(): Array<{ id: string; at: number }> {
    return this.deleted.map((d) => ({ ...d }));
  }

  remove(id: string): ChatsState {
    const meta = this.get(id);
    if (meta)
      this.deleted = [...this.deleted, { id: meta.phoneId ?? meta.id, at: this.now() }].slice(
        -MAX_DELETED,
      );
    this.chats = this.chats.filter((c) => c.id !== id);
    this.memory.delete(id);
    rmSync(this.file(id), { force: true });
    if (this.activeId === id) this.activeId = this.sorted()[0]?.id ?? this.add().id;
    this.changed();
    return this.state();
  }

  /** Chats whose title or messages contain the words. */
  search(query: string): string[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return this.chats.map((c) => c.id);
    return this.sorted()
      .filter((c) => {
        const hay = `${c.title}\n${this.messages(c.id)
          .map((m) => (m.role === 'user' || m.role === 'assistant' ? m.text : ''))
          .join('\n')}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .map((c) => c.id);
  }

  /** Best-matching message excerpts across all chats (for Claude's search_past_chats). */
  excerpts(
    query: string,
    limit = 8,
  ): Array<{ chat: string; date: string; who: 'user' | 'assistant'; text: string }> {
    const STOP = new Set([
      'the',
      'and',
      'that',
      'what',
      'was',
      'you',
      'about',
      'for',
      'with',
      'this',
      'did',
      'said',
      'told',
      'when',
      'how',
      'our',
      'were',
      'have',
      'from',
    ]);
    const words = query
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !STOP.has(w));
    if (!words.length) return [];
    const hits: Array<{
      score: number;
      at: number;
      chat: string;
      who: 'user' | 'assistant';
      text: string;
    }> = [];
    for (const c of this.chats) {
      const title = c.title.toLowerCase();
      for (const m of this.messages(c.id)) {
        if (m.role !== 'user' && m.role !== 'assistant') continue;
        const low = m.text.toLowerCase();
        const score = words.filter((w) => low.includes(w) || title.includes(w)).length;
        if (!score || !words.some((w) => low.includes(w))) continue;
        const first = Math.min(...words.map((w) => low.indexOf(w)).filter((i) => i >= 0));
        const start = Math.max(0, first - 200);
        const text = `${start ? '…' : ''}${m.text.slice(start, start + 600).trim()}${start + 600 < m.text.length ? '…' : ''}`;
        hits.push({ score, at: m.timestamp, chat: c.title, who: m.role, text });
      }
    }
    return hits
      .sort((a, b) => b.score - a.score || b.at - a.at)
      .slice(0, limit)
      .map((h) => ({
        chat: h.chat,
        date: new Date(h.at).toLocaleString(),
        who: h.who,
        text: h.text,
      }));
  }

  /** "Remember conversations" switched off: forget everything on disk. */
  wipeDisk(): void {
    rmSync(this.d.dir, { recursive: true, force: true });
  }

  private write(id: string, messages: StoredMessage[]): void {
    if (!this.d.persist()) {
      this.memory.set(id, messages);
      return;
    }
    this.memory.delete(id);
    try {
      mkdirSync(this.d.dir, { recursive: true });
      const tmp = `${this.file(id)}.tmp`;
      writeFileSync(tmp, JSON.stringify(messages));
      renameSync(tmp, this.file(id));
    } catch {
      this.memory.set(id, messages);
    }
  }

  private changed(): void {
    this.saveIndex();
    this.d.onChange?.(this.state());
  }

  private saveIndex(): void {
    if (!this.d.persist()) return;
    try {
      mkdirSync(this.d.dir, { recursive: true });
      const f = join(this.d.dir, 'index.json');
      writeFileSync(`${f}.tmp`, JSON.stringify({ ...this.state(), deleted: this.deleted }));
      renameSync(`${f}.tmp`, f);
    } catch {
      /* not fatal */
    }
  }
}
