/** Search everything (Stage F): the sources, the Ctrl+K channel and what the phone may see. */
import { IPC } from '@shared/ipc';
import type { NotesState } from '@shared/notes';
import type { ChatMeta } from '@shared/chats';
import type { WorkState } from '@shared/work';
import { firstLine, textHit, type DataHit, type DataKind } from '@shared/search';
import type { SearchIndex, SearchSource } from '../services/search-index';
import { handle } from './handle';

/** Mod and game lists look in folders: reuse them for a minute. */
export const SLOW_TTL = 60_000;

export function notesSource(state: () => NotesState): SearchSource {
  return {
    kinds: ['note', 'list', 'item', 'goal', 'memory'],
    ttlMs: 0,
    items() {
      const s = state();
      const out: DataHit[] = [];
      for (const l of s.lists) {
        out.push({
          id: `list:${l.id}`,
          kind: 'list',
          label: l.name,
          hint: `List · ${l.items.length} item${l.items.length === 1 ? '' : 's'}`,
          keywords: 'list',
          open: { tab: 'notes', ref: l.id },
        });
        for (const i of l.items)
          out.push(
            textHit('item', `${l.id}/${i.id}`, i.text, `${l.name}${i.done ? ' · done' : ''}`, {
              tab: 'notes',
              ref: l.id,
            }),
          );
      }
      for (const n of s.notes) out.push(textHit('note', n.id, n.text, 'Note', { tab: 'notes' }));
      for (const g of s.goals)
        out.push(
          textHit(
            'goal',
            g.id,
            g.title,
            `Goal · ${g.done ? 'done' : `${g.progress}%`}${g.due ? ` · by ${g.due}` : ''}`,
            { tab: 'notes' },
            g.log.map((x) => x.text).join(' '),
          ),
        );
      for (const m of s.memories)
        out.push(
          textHit('memory', m.id, m.text, `Memory${m.project ? ` · ${m.project}` : ''}`, {
            tab: 'notes',
          }),
        );
      return out;
    },
  };
}

/** Chat titles only (reading every message on each key press would be slow). */
export function chatsSource(chats: () => ChatMeta[]): SearchSource {
  return {
    kinds: ['chat'],
    ttlMs: 0,
    items: () =>
      chats().map((c) => ({
        id: `chat:${c.id}`,
        kind: 'chat' as const,
        label: firstLine(c.title) || 'Chat',
        hint: `Chat${c.research ? ' · research' : ''} · ${new Date(c.updatedAt).toLocaleDateString('en-GB')}`,
        keywords: 'chat conversation',
        open: { tab: 'chat', ref: c.id },
      })),
  };
}

export function workSource(state: () => WorkState | null): SearchSource {
  return {
    kinds: ['task', 'project'],
    ttlMs: 0,
    items() {
      const s = state();
      if (!s) return [];
      return [
        ...s.tasks.map((t) =>
          textHit(
            'task',
            t.id,
            t.goal,
            `Alton’s work · ${t.status}`,
            { tab: 'agents', ref: t.id },
            t.result?.slice(0, 2000) ?? '',
          ),
        ),
        ...s.projects.map((p) =>
          textHit('project', p.id, p.goal, `Project · ${p.status}`, { tab: 'agents', ref: p.id }),
        ),
      ];
    },
  };
}

/** Installed games (Steam and Epic): opens the games section, never starts a game. */
export function gamesSource(
  list: () => Promise<Array<{ id: string; name: string; store: string }>>,
): SearchSource {
  return {
    kinds: ['game'],
    ttlMs: SLOW_TTL,
    items: async () =>
      (await list()).map((g) => ({
        id: `game:${g.store}:${g.id}`,
        kind: 'game' as const,
        label: g.name,
        hint: `Game · ${g.store === 'epic' ? 'Epic' : g.store === 'steam' ? 'Steam' : g.store}`,
        keywords: 'game installed play',
        open: { tab: GAME_TAB[g.name.toLowerCase()] ?? 'mods' },
      })),
  };
}

/** Games with their own section in Alton. */
const GAME_TAB: Record<string, string> = {
  'red dead redemption 2': 'rdr2',
  'the elder scrolls v: skyrim special edition': 'skyrim',
  'skyrim special edition': 'skyrim',
  'sons of the forest': 'sotf',
  'cyberpunk 2077': 'mods',
  minecraft: 'minecraft',
};

/** A game's mods (names and what they do; no file paths). */
export function modsSource(
  game: string,
  tab: string,
  list: () => Promise<Array<{ id: string; name: string; about?: string; on?: boolean }>>,
): SearchSource {
  return {
    kinds: ['mod'],
    ttlMs: SLOW_TTL,
    items: async () =>
      (await list()).map((m) => ({
        id: `mod:${tab}:${m.id}`,
        kind: 'mod' as const,
        label: m.name,
        hint: `${game} mod${m.on === false ? ' · off' : ''}`,
        keywords: `mod ${game} ${(m.about ?? '').slice(0, 600)}`,
        open: { tab },
      })),
  };
}

/** What the phone may search: everything it can already see elsewhere (notes, lists, goals,
 *  memories, chats, Alton's work) plus game and mod names. No paths are ever sent. */
export const PHONE_KINDS: ReadonlySet<DataKind> = new Set<DataKind>([
  'note',
  'list',
  'item',
  'goal',
  'memory',
  'task',
  'project',
  'chat',
  'game',
  'mod',
]);

export function registerSearchIpc(index: SearchIndex): void {
  handle(IPC.search.query, (q) => index.query(q));
}
