import { profilePatch } from '@shared/profile-sync';
import { cleanGoalOp } from '@shared/goal-ops';
import { COLLECTIONS } from '@shared/life-sync';
import { phoneMessages } from '../services/phone-messages';
import { setPhoneStatus } from '../services/phone-status';
import { sanitizeInput, type RemoteInput } from '@shared/remote-input';
import { phoneAvatarFor, THEME_ACCENT } from '@shared/looks';
/** The phone app's API (everything after pairing): chats with live replies, notes, PC controls,
 *  routines, timers, Agent Mode and a look at the screen. Messages are answered by the same
 *  Alton as on the PC (same chats, memory and approvals). */
import { toCommand, type CanonicalCommand, type CommandResult } from '@shared/commands';
import type { Source } from '@shared/chats';
import type { NotesOp } from '@shared/notes';
import type { Routine } from '@shared/routines';
import type { MainContext } from '../context';
import type { ChatStore } from '../services/chat-store';
import type { NotesStore } from '../services/notes-store';
import type { RouteResult } from '../services/remote-server';
import { buildSystemPrompt } from '@shared/personalities';
import { SYNC_MAX, type PhoneChat, type SyncFromPc, type SyncToPc } from '@shared/phone';
import { phoneWork } from '@shared/work';
import { phoneDeck } from '@shared/phone-sorter';
import { decide, undo, weaveSuggestions } from '@shared/playlist-sorter';
import { workCommands } from './work';
import { cleanQuery, forPhone } from '@shared/search';
import { PHONE_KINDS } from './search';

export interface PhoneJob {
  id: string;
  chatId: string;
  text: string;
  activity: string;
  done: boolean;
  error?: string;
  sources?: Source[];
  at: number;
  sendId?: string;
}

export interface JobProgress {
  text: string;
  activity: string;
  done: boolean;
  error?: string;
  sources?: Source[];
}

/** Actions the phone may run directly (the same as tapping a button on the PC). */
const PHONE_ACTIONS = new Set([
  'media_control',
  'set_volume',
  'launch_app',
  'close_app',
  'set_timer',
  'cancel_timer',
  'lock_screen',
  'run_routine',
  'open_url',
]);

export function makePhoneRoutes(
  ctx: MainContext,
  d: {
    chats: ChatStore;
    notes: NotesStore;
    routines(): Routine[];
    execute(cmd: CanonicalCommand): Promise<CommandResult>;
    screenshot(): Promise<Buffer | null>;
    /** Remote control: a quick live frame, and mouse/keyboard input. */
    live(screenId?: number): Promise<Buffer | null>;
    /** The PC's screens, for switching between monitors. */
    screens(): Array<{ id: number; label: string; current: boolean }>;
    /** Update the Alton project from a zip the phone sent (unpack, commit, push). */
    projectStatus(): { ready: boolean; dir: string };
    projectUpdate(file: string, message: string): Promise<{ ok: boolean; log: string }>;
    input(cmd: RemoteInput): Promise<void>;
    /** MAC addresses of the network adapters (for Wake-on-LAN). */
    macs(): string[];
    sleep(): void;
  },
): {
  route(
    method: string,
    path: string,
    body: Record<string, unknown>,
    q: URLSearchParams,
  ): Promise<RouteResult | null>;
  progress(id: string, p: JobProgress): void;
} {
  const jobs = new Map<string, PhoneJob>();
  let seq = 0;
  const str = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.slice(0, max) : '');
  const ok = (json: unknown): RouteResult => ({ json });
  const bad = (msg: string, status = 400): RouteResult => ({ status, json: { error: msg } });

  let lastPhoneChatTold = '';
  const chatView = (id: string) => {
    const meta = d.chats.get(id);
    if (!meta) return null;
    return {
      meta,
      messages: d.chats.messages(id).flatMap((m) =>
        m.role === 'user'
          ? [
              {
                role: 'user',
                text: m.text,
                at: m.timestamp,
                images: (m.attachments ?? []).filter((a) => a.thumb).map((a) => a.thumb),
              },
            ]
          : m.role === 'assistant'
            ? [{ role: 'assistant', text: m.text, at: m.timestamp, sources: m.sources ?? [] }]
            : m.role === 'command'
              ? [
                  {
                    role: 'action',
                    text: `${m.command.cmd.action.replace(/_/g, ' ')}${m.command.cmd.target ? `: ${m.command.cmd.target}` : ''} · ${m.command.result?.message ?? m.command.status}`,
                    at: m.timestamp,
                  },
                ]
              : [],
      ),
    };
  };

  const route = async (
    method: string,
    path: string,
    body: Record<string, unknown>,
    q: URLSearchParams,
  ): Promise<RouteResult | null> => {
    const seg = path.split('/').filter(Boolean); // ['api', ...]
    if (seg[0] !== 'api') return null;
    const [, a, b, c] = seg;

    // ── Chats ──
    if (a === 'chats' && method === 'GET' && !b) {
      const query = str(q.get('q'), 200).trim();
      const s = d.chats.state();
      const ids = query ? new Set(d.chats.search(query)) : null;
      return ok({
        activeId: s.activeId,
        chats: ids ? s.chats.filter((x) => ids.has(x.id)) : s.chats,
      });
    }
    if (a === 'chats' && method === 'POST' && !b) return ok(d.chats.create(body.research === true));
    if (a === 'chats' && b && method === 'GET' && !c) {
      const v = chatView(b);
      return v ? ok(v) : bad('No such chat', 404);
    }
    if (a === 'chats' && b && method === 'POST' && c) {
      if (!d.chats.get(b)) return bad('No such chat', 404);
      if (c === 'rename') d.chats.rename(b, str(body.title, 80));
      else if (c === 'pin') d.chats.setPinned(b, body.on === true);
      else if (c === 'research') d.chats.setResearch(b, body.on === true);
      else if (c === 'delete') d.chats.remove(b);
      else return bad('Unknown');
      return ok({ ok: true });
    }

    // ── Sending a message (answered live; poll /api/job/<id>) ──
    if (a === 'send' && method === 'POST') {
      const text = str(body.text, 8000).trim();
      const images = (Array.isArray(body.images) ? body.images : []).slice(0, 4).flatMap((i) => {
        const o = i as { name?: unknown; data?: unknown; thumb?: unknown };
        return typeof o.data === 'string' && o.data.length < 6_000_000
          ? [{ name: str(o.name, 80) || 'photo.jpg', data: o.data, thumb: str(o.thumb, 60_000) }]
          : [];
      });
      if (!text && !images.length) return bad('Empty message');
      // The phone app uses its own chat ids; chats it has sent over are found by phoneId.
      const want = str(body.chatId, 40);
      let chatId =
        (want &&
          (d.chats.get(want)?.id ?? d.chats.state().chats.find((c) => c.phoneId === want)?.id)) ||
        '';
      if (!chatId) chatId = d.chats.create(body.research === true).id;
      // The phone sends again when it didn't hear back: answer with the job already running.
      const sendId = str(body.sendId, 80);
      const same = sendId ? [...jobs.values()].find((j) => j.sendId === sendId) : undefined;
      if (same) return ok({ jobId: same.id, chatId: same.chatId });
      const id = `job-${++seq}-${Date.now().toString(36)}`;
      jobs.set(id, {
        id,
        chatId,
        text: '',
        activity: 'Thinking…',
        done: false,
        at: Date.now(),
        sendId,
      });
      // Old jobs are forgotten after a while.
      for (const [k, j] of jobs) if (Date.now() - j.at > 30 * 60_000) jobs.delete(k);
      ctx.command({ type: 'remote-message', id, text, chatId, images });
      ctx.audit.add(
        'action',
        `Phone: ${text.slice(0, 80)}${images.length ? ` (+${images.length} photo)` : ''}`,
      );
      return ok({ jobId: id, chatId });
    }
    if (a === 'job' && b && method === 'GET') {
      const j = jobs.get(b);
      return j ? ok(j) : bad('No such job', 404);
    }
    if (a === 'cancel' && method === 'POST') {
      ctx.command({ type: 'remote-cancel' });
      return ok({ ok: true });
    }

    // ── Notes, lists, goals, memories ──
    if (a === 'notes' && method === 'GET') return ok(d.notes.state());
    if (a === 'notes' && method === 'POST') {
      const op = body.op as NotesOp | undefined;
      if (!op || typeof op !== 'object' || typeof op.op !== 'string') return bad('Missing op');
      return ok(d.notes.apply(op));
    }

    // ── Alton's work (background tasks and projects): view, ask, pause/resume/stop ──
    // ── Search everything (Stage F): names and short text only, never file paths ──
    if (a === 'search' && method === 'GET' && !b) {
      const query = cleanQuery(q.get('q'));
      if (!query) return bad('Type something to search for');
      if (!ctx.search) return ok({ hits: [] });
      const hits = await ctx.search.query(query, { kinds: PHONE_KINDS, limit: 20 });
      return ok({ hits: hits.map(forPhone) });
    }
    if (a === 'work') {
      const w = workCommands(ctx, 'phone');
      if (method === 'GET' && !b) return ok(phoneWork(w.state()));
      if (method === 'POST' && b === 'add') return ok(w.add(body.goal));
      const action = str(body.action, 20);
      const id = str(body.id, 80);
      if (method === 'POST' && b === 'task' && ['pause', 'resume', 'cancel'].includes(action))
        return ok(w.task(id, action));
      if (method === 'POST' && b === 'task' && action === 'prioritise')
        return ok(w.task(id, action, 'high'));
      if (method === 'POST' && b === 'project' && ['pause', 'resume', 'cancel'].includes(action))
        return ok(w.project(id, action));
      return bad('Unknown');
    }

    // ── Playlist sorter: the same deck as the PC's, so either can carry on ──
    if (a === 'sorter') {
      const sorter = ctx.sorter;
      if (!sorter) return bad('The sorter isn’t ready on the PC yet', 503);
      const view = (message = '') =>
        sorter
          .status()
          .then((st) => ok({ connected: st.connected, deck: phoneDeck(sorter.read()), message }));
      if (method === 'GET' && !b) return view();
      if (method === 'GET' && b === 'playlists') return ok(await sorter.playlists());
      if (method !== 'POST') return null;
      if (b === 'start') {
        const r = await sorter.start(
          body.sources,
          str(body.newName, 100),
          str(body.pasted, 30_000),
        );
        return r.ok ? view(r.message) : bad(r.message);
      }
      if (b === 'image') return ok({ data: await sorter.image(str(body.url, 300)) });
      const s = sorter.read();
      if (!s) return bad('Nothing is being sorted', 409);
      if (b === 'decide') {
        // Only the song the phone was looking at, so a double tap never skips the next one.
        if (s.queue[0]?.id === body.id) sorter.write(decide(s, body.keep === true));
        return view();
      }
      if (b === 'undo') {
        sorter.write(undo(s));
        return view();
      }
      if (b === 'suggest') {
        const r = await sorter.suggest(s, body.mode);
        // Songs may have been decided while it searched: weave into the deck as it is now.
        const now = sorter.read();
        if (now && r.found.length) sorter.write(weaveSuggestions(now, r.found));
        return view(r.message);
      }
      if (b === 'discard') {
        sorter.discard();
        return view();
      }
      if (b === 'create') {
        if (body.confirm !== true) return bad('Confirm on the phone first');
        const r = await sorter.create(s);
        return r.ok ? ok(r) : bad(r.message);
      }
      return null;
    }

    if (a === 'mods') {
      const m = ctx.phoneMods;
      if (!m) return bad('Mods aren’t ready on the PC yet', 503);
      try {
        const game = str(body.game ?? q.get('game'), 120);
        const source = str(body.source ?? q.get('source'), 20);
        if (method === 'GET' && b === 'games') return ok(await m.games());
        if (method === 'GET' && b === 'installed') return ok(m.installed(game || undefined));
        if (method === 'GET' && b === 'downloads') return ok(m.downloads());
        if (method === 'POST' && b === 'plan') return ok(await m.plan(str(body.id, 80)));
        if (method === 'POST' && b === 'install') return ok(await m.install(str(body.id, 80)));
        if (method === 'POST' && b === 'cancel') {
          m.cancelPlan(str(body.id, 80));
          return ok({ ok: true });
        }
        if (method === 'POST' && b === 'suggest')
          return ok(await m.suggest(game, str(body.wish, 300)));
        if (method === 'POST' && b === 'search')
          return ok(await m.search(game, source, str(body.text, 100)));
        if (method === 'POST' && b === 'compat')
          return ok(await m.compat(game, source, str(body.id, 60)));
        if (method === 'POST' && b === 'download')
          return ok(
            await m.download(
              game,
              source,
              str(body.id, 60),
              str(body.file, 60),
              str(body.name, 120),
            ),
          );
      } catch (e) {
        return bad(e instanceof Error ? e.message : 'That didn’t work', 500);
      }
      return bad('Unknown');
    }

    // ── PC controls ──
    if (a === 'action' && method === 'POST') {
      const action = str(body.action, 40);
      if (!PHONE_ACTIONS.has(action)) return bad('Not allowed from the phone');
      const target = str(body.target, 300) || undefined;
      const args = Array.isArray(body.args)
        ? body.args.map((x) => str(x, 200)).slice(0, 3)
        : undefined;
      const cmd = toCommand(
        { action, ...(target ? { target } : {}), ...(args?.length ? { args } : {}) },
        `phone-${Date.now()}`,
      );
      const r = await d.execute(cmd);
      return ok(r);
    }
    if (a === 'routines' && method === 'GET')
      return ok(
        d.routines().map((r) => ({ id: r.id, name: r.name, icon: r.icon, phrases: r.phrases })),
      );
    if (a === 'timers' && method === 'GET') return ok(ctx.timers.list());
    if (a === 'timers' && method === 'POST') {
      const minutes = Number(body.minutes);
      if (!(minutes > 0 && minutes <= 1440)) return bad('Minutes must be 1–1440');
      ctx.timers.add(minutes, str(body.label, 120));
      return ok(ctx.timers.list());
    }
    if (a === 'timers' && b && method === 'POST' && c === 'cancel') {
      ctx.timers.cancel(b);
      return ok(ctx.timers.list());
    }
    if (a === 'agent' && b === 'start' && method === 'POST') {
      const task = str(body.task, 2000).trim();
      if (!task) return bad('Say what to do');
      ctx.startAgent?.(task);
      return ok({ ok: true });
    }
    // ── The phone-only app: what it needs from the PC, and what it brings back ──
    if (a === 'sync' && method === 'GET') {
      const st = ctx.settings.get();
      const recent = d.chats
        .state()
        .chats.slice()
        .sort((x, y) => y.updatedAt - x.updatedAt)
        .slice(0, 25);
      const payload: SyncFromPc = {
        v: 1,
        name: st.assistantName,
        userName: st.userName,
        systemPrompt: buildSystemPrompt(
          { ...st.personality, assistantName: st.assistantName },
          st.userName,
        ),
        model: st.model,
        memories: d.notes.memoryTexts(),
        drops: true,
        deletedChats: d.chats.deletions(),
        chatEdits: d.chats.edits(),
        lists: d.notes.state().lists.map((l) => ({
          name: l.name,
          items: l.items.map((i) => ({ text: i.text, done: i.done })),
        })),
        chats: recent.map((c) => ({
          id: c.phoneId ?? c.id,
          title: c.title,
          research: c.research,
          updatedAt: c.updatedAt,
          messages: d.chats
            .messages(c.id)
            .flatMap((m): PhoneChat['messages'] =>
              m.role === 'user'
                ? [{ role: 'user', text: m.text.slice(0, 4000), at: m.timestamp }]
                : m.role === 'assistant'
                  ? [
                      {
                        role: 'assistant',
                        text: m.text.slice(0, 8000),
                        at: m.timestamp,
                        ...(m.sources?.length ? { sources: m.sources.slice(0, 8) } : {}),
                      },
                    ]
                  : [],
            )
            .slice(-30),
        })),
        pcUrl: str(q.get('pc'), 200),
        macs: d.macs(),
        goals: d.notes
          .state()
          .goals.filter((g) => !g.done)
          .map((g) => ({ title: g.title, progress: g.progress })),
        notes: d.notes
          .state()
          .notes.slice(0, 30)
          .map((n) => n.text.slice(0, 2000)),
        shifts: ctx.shifts.upcoming(),
        prompts: st.prompts,
        voiceFixes: st.voiceFixes,
        look: {
          accent: st.avatarColor || THEME_ACCENT[st.theme],
          avatar: phoneAvatarFor(st.avatar),
          theme: st.theme,
          size: st.avatarSize,
          glow: st.avatarGlow,
          motion: st.avatarMotion,
          timeTint: st.timeTint,
          mode: st.themeMode,
        },
        personality: st.personality,
        voice: {
          engine: ctx.fishReady?.() ? 'fish' : 'system',
          fishVoiceId: st.fishVoiceId,
          fishModel: st.fishModel,
          name: st.voiceName,
        },
        budget: ctx.usage.shared(),
        life: ctx.life.records(),
        lifeKinds: COLLECTIONS,
        at: Date.now(),
      };
      return ok({ payload, appUrl: st.phoneAppUrl });
    }
    // ── Phone messages (sent by the phone's listener, even with the app closed) ──
    if (a === 'phone-messages' && method === 'POST') {
      const m = phoneMessages()?.add(body);
      return ok({ ok: !!m });
    }
    if (a === 'phone-replies' && method === 'GET' && !b)
      return ok({ replies: phoneMessages()?.pending() ?? [] });
    if (a === 'phone-replies' && b === 'result' && method === 'POST') {
      phoneMessages()?.result(
        typeof body.id === 'string' ? body.id : '',
        body.ok === true,
        typeof body.error === 'string' ? body.error.slice(0, 200) : undefined,
      );
      return ok({ ok: true });
    }
    if (a === 'import' && method === 'POST') {
      const data = body.data as SyncToPc | undefined;
      if (!data || data.v !== 1) return bad('Not a phone sync');
      let messages = 0;
      for (const c of (Array.isArray(data.chats) ? data.chats : []).slice(0, SYNC_MAX.chats))
        if (c && typeof c.id === 'string' && Array.isArray(c.messages))
          messages += d.chats.importPhoneChat({
            ...c,
            title: str(c.title, 80),
            research: c.research === true,
          });
      // Names and personality changed on the phone, unless the PC changed them too.
      if (data.profile) {
        const st = ctx.settings.get();
        const patch = profilePatch(
          { userName: st.userName, name: st.assistantName, personality: st.personality },
          data.profile,
        );
        if (Object.keys(patch).length) ctx.settings.set(patch);
      }
      // Deletions and rewordings first, so a reworded memory isn't added a second time.
      let dropped = 0;
      for (const o of (Array.isArray(data.memoryOps) ? data.memoryOps : []).slice(0, 200))
        if (o && typeof o.text === 'string')
          if (d.notes.editExact(o.text, typeof o.to === 'string' ? o.to : undefined)) dropped++;
      for (const raw of (Array.isArray(data.chatDrops) ? data.chatDrops : []).slice(0, 200)) {
        const want = str(raw, 40);
        const chat = d.chats.get(want) ?? d.chats.state().chats.find((c) => c.phoneId === want);
        if (chat) {
          d.chats.remove(chat.id);
          dropped++;
        }
      }
      for (const e of (Array.isArray(data.chatEdits) ? data.chatEdits : []).slice(0, 200))
        if (e && typeof e.id === 'string') d.chats.applyEdit(e);
      let memories = 0;
      const known = new Set(d.notes.memoryTexts());
      for (const m of (Array.isArray(data.memories) ? data.memories : []).slice(
        0,
        SYNC_MAX.memories,
      ))
        if (
          typeof m === 'string' &&
          !known.has(m) &&
          d.notes.remember(m, true, undefined, undefined, 'phone')
        )
          memories++;
      let items = 0;
      for (const li of (Array.isArray(data.listItems) ? data.listItems : []).slice(
        0,
        SYNC_MAX.listItems,
      ))
        if (li && typeof li.text === 'string') {
          d.notes.addItems(str(li.list, 60) || 'To-do', [str(li.text, 200)]);
          items++;
        }
      let ops = 0;
      for (const o of (Array.isArray(data.listOps) ? data.listOps : []).slice(0, SYNC_MAX.listOps))
        if (o && typeof o.text === 'string' && (o.op === 'done' || o.op === 'remove'))
          ops += d.notes.updateItems(str(o.list, 60) || null, str(o.text, 200), o.op).length;
      // Goals added or moved on the phone (stage E).
      let goals = 0;
      for (const raw of (Array.isArray(data.goalOps) ? data.goalOps : []).slice(
        0,
        SYNC_MAX.goalOps,
      )) {
        const o = cleanGoalOp(raw);
        if (!o) continue;
        if (o.op === 'add') {
          if (d.notes.addGoal(o.title)) goals++;
        } else {
          const g = d.notes.findGoal(o.title);
          if (g && d.notes.goalProgress(g.id, o.progress ?? g.progress)) goals++;
        }
      }
      let notes = 0;
      for (const n of (Array.isArray(data.notes) ? data.notes : []).slice(0, SYNC_MAX.notes))
        if (typeof n === 'string' && n.trim() && d.notes.addNote(n)) notes++;
      // A phone that sends its rota as Life records (1.55+) owns it there: the old list it also
      // sends for older PCs would only bring back shifts removed since.
      const lifeShifts =
        Array.isArray(data.life) &&
        data.life.some((r) => typeof r?.id === 'string' && r.id.startsWith('shifts:'));
      const shifts = lifeShifts ? 0 : ctx.shifts.merge(data.shifts);
      if (data.phone) setPhoneStatus(data.phone);
      if (data.usage) ctx.usage.setPhoneDays(data.usage);
      const life = ctx.life.merge(data.life);
      // A conversation you've just been having on the phone: say where to carry on with it here.
      const recent = (Array.isArray(data.chats) ? data.chats : [])
        .map((c) => ({
          title: str(c?.title, 80),
          at: Math.max(
            0,
            ...(Array.isArray(c?.messages) ? c.messages : []).map((m) => Number(m?.at) || 0),
          ),
        }))
        .filter((c) => c.title && Date.now() - c.at < 15 * 60_000)
        .sort((a, b) => b.at - a.at)[0];
      if (recent && recent.title !== lastPhoneChatTold) {
        lastPhoneChatTold = recent.title;
        ctx.command({
          type: 'notice',
          text: `Carry on from your phone: “${recent.title}” is in your chat list.`,
        });
      }
      ctx.audit.add(
        'action',
        `Synced from the phone app: ${messages} messages, ${memories} memories, ${items} list items, ${ops} ticked/removed, ${goals} goal changes, ${notes} notes, ${shifts} shifts, ${life} life records, ${dropped} deleted or reworded`,
      );
      return ok({ messages, memories, items, ops, goals, notes, shifts, life });
    }
    if (a === 'power' && method === 'POST') {
      // The tap (and confirm) on the phone is the approval.
      const act = body.action;
      if (!ctx.power) return bad('Not ready yet');
      if (act === 'cancel') return ok({ message: await ctx.power.cancel() });
      if (act === 'download' || act === 'download-off') {
        const dm = ctx.power.download;
        if (!dm) return bad('Not ready yet');
        if (act === 'download-off') {
          await dm.stop();
          return ok({ message: 'Download mode off.' });
        }
        const then = body.then === 'shutdown' || body.then === 'sleep' ? body.then : 'none';
        const r = await dm.start(then);
        if ('error' in r) return bad(r.error);
        return ok({
          message: `Download mode on${r.games.length ? `: ${r.games.map((g) => g.name).join(', ')}` : ' (waiting for Steam)'}${then !== 'none' ? `, then ${then}` : ''}.`,
        });
      }
      if (act !== 'shutdown' && act !== 'restart') return bad('Unknown action');
      const m = await ctx.power.schedule(act, 60, 'from your phone');
      return ok({ message: m });
    }
    if (a === 'sleep' && method === 'POST') {
      if (process.platform !== 'win32') return bad('Sleep needs Windows');
      ctx.audit.add('action', 'Put the PC to sleep from the phone');
      setTimeout(() => d.sleep(), 1500);
      return ok({ ok: true });
    }
    if (a === 'agent' && b === 'pause' && method === 'POST') {
      ctx.pauseAgent?.(body.on === true);
      return ok({ ok: true });
    }
    // The PC's own voice for the phone app (Fish Audio; the key never leaves the PC).
    if (a === 'tts' && method === 'POST') {
      if (!ctx.fishReady?.() || !ctx.fishSpeak)
        return bad('The PC isn’t using a Fish Audio voice.', 409);
      const text = str(body.text, 1000).trim();
      if (!text) return bad('Nothing to say');
      try {
        return { mp3: await ctx.fishSpeak(text) };
      } catch (e) {
        return bad(e instanceof Error ? e.message : 'Voice failed', 502);
      }
    }
    // ── Remote control (only when "Let my phone control this PC" is on) ──
    if ((a === 'live' && method === 'GET') || (a === 'input' && method === 'POST')) {
      if (!ctx.settings.get().phoneControl)
        return bad(
          'Remote control is off on the PC: turn on Settings › Privacy › “Let my phone control this PC”.',
          403,
        );
      if (a === 'live') {
        const want = Number(q.get('screen'));
        const jpeg = await d.live(Number.isFinite(want) && want ? want : undefined);
        return jpeg ? { jpeg } : bad('Could not capture the screen', 500);
      }
      const cmd = sanitizeInput(body);
      if (!cmd) return bad('Not a valid input');
      await d.input(cmd);
      return ok({ ok: true });
    }
    // ── Update the Alton project from the phone (fixed steps only) ──
    if (a === 'project' && (method === 'GET' || (method === 'POST' && b === 'update'))) {
      if (!ctx.settings.get().phoneControl)
        return bad(
          'Turn on “Let my phone control this PC” on the PC first (Settings › Privacy & safety).',
          403,
        );
      if (method === 'GET') return ok(d.projectStatus());
      const file = str(body.file, 200);
      if (!/\.zip$/i.test(file)) return bad('Send a .zip file');
      ctx.audit.add('action', `Phone: updating the Alton project from ${file}`);
      return ok(await d.projectUpdate(file, str(body.message, 200)));
    }
    if (a === 'screens' && method === 'GET') {
      if (!ctx.settings.get().phoneControl) return bad('Remote control is off on the PC.', 403);
      return ok(d.screens());
    }
    if (a === 'screen' && method === 'GET') {
      if (!ctx.settings.get().screenAware)
        return bad('Screen awareness is off on the PC (Settings › Smart features).', 403);
      const jpeg = await d.screenshot();
      return jpeg ? { jpeg } : bad('Could not capture the screen', 500);
    }
    return null;
  };

  return {
    route,
    progress: (id, p) => {
      const j = jobs.get(id);
      if (!j) return;
      Object.assign(j, {
        text: p.text.slice(0, 60_000),
        activity: p.activity.slice(0, 200),
        done: p.done,
        ...(p.error ? { error: p.error.slice(0, 500) } : {}),
        ...(p.sources ? { sources: p.sources.slice(0, 20) } : {}),
      });
    },
  };
}
