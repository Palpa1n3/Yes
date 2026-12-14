import { writeProjectFiles } from '../services/project-folder';
import { safeName } from '@shared/project-files';
import { phoneMessages } from '../services/phone-messages';
import { digestForAi, groupMessages, quickSummary } from '@shared/messages';
import { BackgroundTasks, type TaskProgress } from '../services/bg-tasks';
import { MAX_RUNNING, describeTasks, findTask, isOpen, type BgTask } from '@shared/bg-tasks';
import { readPlan } from '@shared/plan';
import { Guitar } from '../services/guitar';
import { Commitments } from '../services/commitments';
import { Projects } from '../services/projects';
import { describeProject } from '@shared/projects';
import { fromResearch, researchHint } from '@shared/workflows';
import { noteTitle, pickSpecialist, type Specialist } from '@shared/specialists';
import {
  checkHeader,
  finalText,
  parseReview,
  reviewPrompt,
  ruleChecks,
  rulesOnly,
} from '@shared/verify-result';
import { app, safeStorage, shell } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import si from 'systeminformation';
import { IPC } from '@shared/ipc';
import { ST_API, cleanSmartInput, smartHome, type StFetch } from '@shared/smartthings';
import type { MainContext } from '../context';
import type { NotesStore } from '../services/notes-store';
import { SecretStore } from '../services/secret-store';
import { cyberpunkMods } from '../services/cyberpunk-mods';
import { minecraftMods } from '../services/minecraft-mods';
import { VortexSync } from '../services/vortex-sync';
import { notifyUser } from '../holo';
import { ps } from '../services/system-actions';
import {
  applyTidy,
  checkModsFolder,
  compareBench,
  minecraftInstances,
  optimisationTips,
  planTidy,
  readList,
  runBenchmark,
  searchDocuments,
  summariseMoves,
  undoTidy,
  writeList,
  type BenchResult,
  type Move,
} from '../services/toolbox';
import { biggestFiles } from '../services/storage-info';
import { setStartup, startupApps } from '../services/startup-apps';
import { applyMoves, readDesktop } from '../services/windows';
import { planRestore, planTile, type SavedLayout, type WindowInfo } from '@shared/window-layout';
import { TaskManager } from '../services/task-manager';
import { sampleWindowsProcesses } from '../services/win-processes';
import {
  optionalStartup,
  recycleChoice,
  startupChange,
  type ExplainedStartup,
  type Recyclable,
} from '@shared/pc-checkup';
import type { TaskInfo } from '@shared/tasks';
import { handle } from './handle';
import { startupAdvice } from '@shared/usual-use';
import { movesLanded } from '@shared/verify';
import { sessionGuard } from '../services/session-guard';
import { workRota } from '../services/work-tool';
import { lifeInfo } from '../services/life-info';
import { rdr2Tool } from './rdr2';
import { skyrimTool } from './skyrim';
import { sotfTool } from './sotf';

const DISCORD_RE =
  /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** What the last check-up listed: the only files that can be binned. */
let lastBigFiles: Recyclable[] = [];
const withoutId = (w: WindowInfo): Omit<WindowInfo, 'id'> => {
  const copy: Partial<WindowInfo> = { ...w };
  delete copy.id;
  return copy as Omit<WindowInfo, 'id'>;
};
/** Where the windows were before the last restore or tile, for undo. */
let beforeLayout: SavedLayout | null = null;

export function registerToolbox(
  ctx: MainContext,
  d: { notes: NotesStore; anthropicKey(): Promise<string | null> },
): Record<string, (input: unknown) => unknown> {
  const userData = app.getPath('userData');
  const undoFile = join(userData, 'tidy-undo.json');
  const layoutFile = join(userData, 'window-layouts.json');
  const benchFile = join(userData, 'benchmarks.json');
  const discord = new SecretStore(join(userData, 'discord-webhook.bin'), safeStorage);
  const smartToken = new SecretStore(join(userData, 'smartthings-token.bin'), safeStorage);
  const stFetch =
    (token: string): StFetch =>
    async (method, path, body) => {
      const r = await fetch(`${ST_API}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15_000),
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    };
  const guitar = new Guitar(ctx.life);
  guitar.adopt(join(userData, 'guitar-log.json'));
  // Promises the user has made: mentioned once a day when due or overdue.
  const promises = new Commitments(ctx.life, join(userData, 'commitments-mentioned.json'));
  promises.adopt(join(userData, 'commitments.json'));
  const mentionPromises = (): void => {
    for (const line of promises.notices()) {
      ctx.notify(line);
      ctx.command({ type: 'notice', text: line });
    }
  };
  setTimeout(mentionPromises, 3 * 60_000).unref?.();
  setInterval(mentionPromises, 3600_000).unref?.();
  // Background tasks: several at once (shared/bg-tasks.ts); research for now.
  const bg = new BackgroundTasks({
    file: join(userData, 'bg-tasks.json'),
    work: (task, p) =>
      researchWork(task.goal, p, pickSpecialist(task.goal, task.specialist), task.context),
    budgetPct: () => {
      const b = ctx.settings.get().monthlyBudget;
      return b > 0 ? (ctx.usage.summary().month / b) * 100 : 0;
    },
    onFinished: (task) => {
      projects.taskFinished(task);
      if (task.projectId) return; // a project run: announced by the project when it's over
      if (task.status === 'done') {
        const sp = pickSpecialist(task.goal, task.specialist);
        const line = `${sp.label} ready: “${task.goal}”. It's saved in Notes.`;
        ctx.notify(line);
        ctx.command({ type: 'notice', text: line });
        ctx.audit.add('action', `Background research finished: ${task.goal}`);
      } else if (task.status === 'failed')
        ctx.command({
          type: 'notice',
          text: `Background research on “${task.goal}” failed: ${task.error ?? 'unknown error'}`,
        });
    },
  });
  const projectsDir = (): string => join(app.getPath('documents'), 'Alton projects');
  // Projects that run over several days, each run a background task.
  const projects = new Projects({
    file: join(userData, 'projects.json'),
    startTask: (goal, projectId, extra) =>
      bg.add(goal, 'research', projectId, extra?.specialist, extra?.context).id,
    keep: (p, files) => writeProjectFiles(projectsDir(), p, files),
    deliver: (p, text) => {
      const name = `${safeName(p.goal)}.md`;
      const dir = writeProjectFiles(projectsDir(), p, [{ name, text: `# ${p.goal}\n\n${text}\n` }]);
      return dir ? join(dir, name) : undefined;
    },
    taskOpen: (id) => {
      const t = bg.get(id);
      return !!t && isOpen(t);
    },
    onFinished: (p) => {
      const look = p.big?.checks?.length ? ` Worth a look: ${p.big.checks.join(' ')}` : '';
      const line = p.big?.file
        ? `Your project “${p.goal}” is finished. It’s saved at ${p.big.file}.${look}`
        : `Your project “${p.goal}” has finished after ${p.runs.length} runs. The final summary is in Notes.`;
      ctx.notify(line);
      ctx.command({ type: 'notice', text: line });
      ctx.audit.add('action', `Project finished: ${p.goal}`);
    },
  });
  // The Alton's work screen uses these same services.
  ctx.work = { tasks: bg, projects };
  // Tasks cut off when Alton last closed carry on a little after start-up (from their saved
  // progress), before the projects check what's due.
  setTimeout(() => {
    const back = bg.recovered();
    bg.pump();
    if (back.length)
      ctx.audit.add(
        'action',
        `Carried on ${back.length} background task${back.length === 1 ? '' : 's'} after a restart: ${back.map((x) => x.goal).join('; ')}`,
      );
  }, 90_000).unref?.();
  setTimeout(() => projects.tick(), 2 * 60_000).unref?.();
  setInterval(() => projects.tick(), 10 * 60_000).unref?.();
  /** One research task: Claude with web search, a few rounds, the write-up saved in Notes. */
  const researchWork = async (
    topic: string,
    p: TaskProgress,
    sp: Specialist,
    context?: string,
  ): Promise<string> => {
    const key = await d.anthropicKey();
    if (!key) throw new Error('Background research needs Claude (an API key).');
    try {
      sessionGuard().researchStarted(topic);
    } catch {
      /* not fatal */
    }
    try {
      const client = new Anthropic({ apiKey: key, maxRetries: 2 });
      const model = ctx.settings.get().researchModel;
      // A writer needs no web; everyone else searches and reads pages.
      const tools: Anthropic.Beta.BetaToolUnion[] = !sp.web
        ? []
        : model === 'claude-haiku-5-5'
          ? [
              { type: 'web_search_20250305', name: 'web_search', max_uses: 8 },
              { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 5 },
            ]
          : [
              { type: 'web_search_20260209', name: 'web_search', max_uses: 8 },
              { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 5 },
            ];
      // Carrying on after a pause: the conversation so far, and how many rounds it had.
      const saved = p.saved as
        { msgs: Anthropic.Beta.BetaMessageParam[]; text: string; round: number } | undefined;
      const msgs: Anthropic.Beta.BetaMessageParam[] = saved?.msgs ?? [
        {
          role: 'user',
          content: `${sp.prompt(topic)}${sp.web ? researchHint(ctx.workflows.like(topic, 'research')) : ''}${context ? `\n\n${context}` : ''}`,
        },
      ];
      let text = saved?.text ?? '';
      // A saved conversation that already ended (finished but cut off before saving): done.
      if (saved && msgs.at(-1)?.role === 'assistant' && saved.round < 0) return text;
      for (let i = saved?.round ?? 0; i < 6; i++) {
        if (p.signal.aborted) break;
        const paused = ctx.usage.blocked('research');
        if (paused) throw new Error(paused);
        const m = await client.beta.messages.create(
          { model, max_tokens: 8000, ...(tools.length ? { tools } : {}), messages: msgs },
          { signal: p.signal },
        );
        p.step(ctx.usage.record(model, m.usage, 'research'));
        msgs.push({ role: 'assistant', content: m.content });
        // The write-up itself: what Claude wrote after its last search (not its notes on the way).
        text = finalText(m.content);
        const more = m.stop_reason === 'pause_turn';
        p.checkpoint({ msgs, text, round: more ? i + 1 : -1 });
        if (!more) break;
      }
      if (p.signal.aborted) return text;
      // Check the result before it's saved: rules, then a quick independent second look.
      // A draft has no sources to show; only results built on facts get the second look.
      const rules = ruleChecks(text).filter((r) => sp.needsSources || !/source|links/i.test(r));
      let check = rulesOnly(rules);
      if (sp.web && !ctx.usage.blocked('research') && text.trim())
        try {
          const reviewModel = 'claude-haiku-5-5';
          const r = await client.beta.messages.create(
            {
              model: reviewModel,
              max_tokens: 1500,
              tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }],
              messages: [{ role: 'user', content: reviewPrompt(topic, text) }],
            },
            { signal: p.signal },
          );
          p.step(ctx.usage.record(reviewModel, r.usage, 'research'));
          const answer = finalText(r.content);
          check = parseReview(answer, rules);
          if (!check.reviewed)
            ctx.errors.add(
              'warn',
              'research',
              `The second look gave no verdict (${r.stop_reason}): ${answer.slice(0, 200) || '(no text)'}`,
            );
        } catch (err) {
          // The second look failing doesn't lose the result (rules only), but say why.
          ctx.errors.add(
            'warn',
            'research',
            `The second look failed: ${err instanceof Error ? err.message : String(err)}`.slice(
              0,
              400,
            ),
          );
        }
      if (p.signal.aborted) return text;
      p.checked(check);
      // A result that checked out well: remember which sources gave it.
      ctx.workflows.add(
        fromResearch({
          id: `wf-${Date.now().toString(36)}`,
          goal: topic,
          text,
          confidence: check.confidence,
          issues: check.issues,
          at: Date.now(),
        }),
      );
      d.notes.addNote(
        `${noteTitle(sp.label, topic)}\n${sp.web ? checkHeader(check) : 'Draft: written for you to check and send yourself.'}\n\n${text}`.slice(
          0,
          8000,
        ),
      );
      return text;
    } finally {
      try {
        sessionGuard().researchEnded(topic);
      } catch {
        /* not fatal */
      }
    }
  };
  const folders = (): Record<string, string> => ({
    downloads: app.getPath('downloads'),
    desktop: app.getPath('desktop'),
    documents: app.getPath('documents'),
  });
  const input = (i: unknown): Record<string, unknown> =>
    i && typeof i === 'object' ? (i as Record<string, unknown>) : {};

  // Mods tab: Cyberpunk 2077 mods (Vortex) and their updates (Nexus Mods).
  const mods = cyberpunkMods();
  ctx.cyberpunk = mods;
  ctx.knownMods = [
    ...(ctx.knownMods ?? []),
    {
      game: /cyberpunk 2077/i,
      seen: 'the mods in Vortex',
      complete: false,
      list: async () => {
        const off = new Set(mods.removed().map((r) => r.folder));
        return mods.list().map((m) => ({
          name: m.name,
          source: 'nexus',
          ...(m.modId != null ? { modId: String(m.modId) } : {}),
          version: m.version,
          off: off.has(m.folder),
        }));
      },
    },
  ];
  handle(IPC.mods.status, () => mods.status());
  handle(IPC.mods.list, () => mods.list());
  handle(IPC.mods.setKey, (k) => mods.setKey(String(k ?? '')));
  handle(IPC.mods.clearKey, () => {
    mods.clearKey();
    return false;
  });
  handle(IPC.mods.openKeyPage, async () => {
    await shell.openExternal('https://www.nexusmods.com/users/myaccount?tab=api');
    return true;
  });
  handle(IPC.mods.check, () => mods.check());
  handle(IPC.mods.update, (id) =>
    typeof id === 'number' ? mods.update(id) : { ok: false, message: 'Which mod?' },
  );
  handle(IPC.mods.updateAll, () => mods.updateAll());
  handle(IPC.mods.diagnose, () => mods.diagnose());
  handle(IPC.mods.loadOrder, () => mods.loadOrder());
  handle(IPC.mods.setOrder, (c) => {
    const o = (c ?? {}) as Record<string, unknown>;
    if (o.kind === 'suggested') return mods.setOrder({ kind: 'suggested' });
    if (o.kind === 'prefer' && typeof o.archive === 'string' && typeof o.over === 'string')
      return mods.setOrder({ kind: 'prefer', archive: o.archive, over: o.over });
    return { ok: false, message: 'Which order?' };
  });
  handle(IPC.mods.resetOrder, () => mods.resetOrder());
  handle(IPC.mods.fixes, () => mods.fixes());
  handle(IPC.mods.outdated, () => mods.findOutdated());
  // Vortex in step: saved mods switched off in Vortex, conflicts settled, replace answered.
  const vortex = new VortexSync(mods);
  // Mods to switch back on: apply straight away (closing and reopening Vortex if it's open),
  // a few seconds later so several queued together go in one go.
  let applyTimer: ReturnType<typeof setTimeout> | null = null;
  mods.onVortexEnable = (ids) => {
    vortex.queueEnable(ids);
    if (applyTimer) clearTimeout(applyTimer);
    applyTimer = setTimeout(() => {
      applyTimer = null;
      void vortex.applyNow().then((r) => {
        if (!/^Nothing|^Already/.test(r.message))
          notifyUser(r.ok ? 'Vortex updated' : 'Vortex', r.message, r.ok ? 'info' : 'warn');
      });
    }, 4000);
  };
  mods.onUpdating = () => vortex.autoReplace();
  handle(IPC.mods.vortexState, async () => {
    const st = vortex.state();
    return {
      vortexRunning: await vortex.vortexRunning(),
      waiting: st.enable.length + mods.removed().filter((r) => !r.vortexOff).length,
      lastRun: st.lastRun,
      rulesAdded: [...st.rulesAdded].reverse().slice(0, 50),
    };
  });
  handle(IPC.mods.vortexSync, async () =>
    (await vortex.vortexRunning()) && vortex.due() ? vortex.applyNow() : vortex.sync(true),
  );
  // Every minute: when Vortex and the game are closed and something's waiting, do it.
  let vortexWasOpen = false;
  let lastApply = 0;
  let lastDeploy = 0;
  let lastWrongTold = 0;
  const vt = setInterval(async () => {
    // Also every time Vortex is closed (new installs may have brought new conflicts).
    if (vortex.isApplying()) return;
    const open = await vortex.vortexRunning();
    const justClosed = vortexWasOpen && !open;
    const justOpened = !vortexWasOpen && open;
    vortexWasOpen = open;
    // Vortex just opened after Alton changed it while it was closed: deploy.
    // …or it's open and a deploy is still owed (tried at most every 5 minutes).
    if (
      justOpened ||
      (open && vortex.state().needsDeploy && Date.now() - lastDeploy > 5 * 60_000)
    ) {
      lastDeploy = Date.now();
      void vortex.deployWhenOpen().then((ok) => {
        if (ok) notifyUser('Vortex', 'Deployed your mods so Alton’s changes take effect.', 'info');
        // Vortex came up on another game or profile: say so (once each time).
        const w = vortex.state().wrongProfile;
        if (!ok && w && w.at !== lastWrongTold && Date.now() - w.at < 5 * 60_000) {
          lastWrongTold = w.at;
          notifyUser(
            'Vortex',
            w.gameId && w.gameId !== 'cyberpunk2077'
              ? `Vortex opened on another game (${w.gameId}), so Alton didn't deploy anything. Switch Vortex back to Cyberpunk 2077 when you want Alton's changes applied.`
              : `Vortex opened on a different Cyberpunk profile, so Alton didn't deploy (that could take your mods out). Switch back to your usual profile in Vortex (Profiles).`,
            'warn',
          );
        }
      });
    }
    // Changes waiting while Vortex stays open (e.g. from before an update): apply them, at most
    // every 10 minutes (closes and reopens Vortex).
    // (Only for mods to switch back on, which the sync always clears, so this can't loop.)
    if (open && vortex.state().enable.length > 0 && Date.now() - lastApply > 10 * 60_000) {
      lastApply = Date.now();
      void vortex.applyNow().then((r) => {
        if (!/^Nothing|^Already/.test(r.message))
          notifyUser(r.ok ? 'Vortex updated' : 'Vortex', r.message, r.ok ? 'info' : 'warn');
      });
    } else if (justClosed || (!open && vortex.due()))
      void vortex.sync(justClosed).then((r) => {
        if (r.ok && !/^Nothing/.test(r.message)) notifyUser('Vortex updated', r.message, 'info');
      });
  }, 60_000);
  vt.unref?.();
  handle(IPC.mods.recommend, (fresh) => mods.recommend(fresh === true));
  handle(IPC.mods.hideRec, (id) => {
    if (typeof id === 'number') mods.hideRecommendation(id);
    return true;
  });
  handle(IPC.mods.install, (id) =>
    typeof id === 'number' ? mods.install(id) : { ok: false, message: 'Which mod?' },
  );
  handle(IPC.mods.deps, (fresh) => mods.dependencies(fresh === true));
  handle(IPC.mods.installDeps, () => mods.installDependencies());
  handle(IPC.mods.setShowAdult, (on) => {
    mods.setShowAdult(on === true);
    return true;
  });
  const folderList = (f: unknown): string[] =>
    Array.isArray(f) ? f.filter((x): x is string => typeof x === 'string').slice(0, 500) : [];
  handle(IPC.mods.remove, (f) => mods.removeMods(folderList(f)));
  handle(IPC.mods.restore, (f) => mods.restoreMods(folderList(f)));
  handle(IPC.mods.autofix, async () => {
    const r = await mods.autofix();
    return { message: r.message, state: mods.fixes() };
  });
  handle(IPC.mods.undoFix, (id) => mods.undoFix(String(id ?? '')));
  handle(IPC.mods.setAutoFix, (on) => {
    mods.setAutoFix(on === true);
    return mods.fixes();
  });
  // Fix Cyberpunk launch problems by itself (when switched on in the Mods tab).
  mods.watch((title, body) => notifyUser(title, body, 'warn'));
  // Big changes to the game's mods that Alton didn't make (e.g. Vortex on an empty profile).
  mods.watchDrift((title, body) => notifyUser(title, body, 'warn'));
  handle(IPC.mods.cancel, () => {
    mods.cancelUpdates();
    return true;
  });
  handle(IPC.mods.open, (what, id) =>
    ['folder', 'page', 'game', 'vortex', 'removed'].includes(String(what))
      ? mods.open(what, typeof id === 'number' ? id : undefined)
      : 'Open what?',
  );

  // Minecraft tab: Lunar Client / .minecraft mods (Fabric) and Modrinth updates.
  const mc = minecraftMods();
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  handle(IPC.minecraft.profiles, () =>
    mc.profiles().map((p) => ({
      id: p.id,
      name: p.name,
      launcher: p.launcher,
      gameVersion: p.gameVersion,
      loader: p.loader,
      modsDir: p.modsDir,
      mods: p.mods,
      current: p.current,
    })),
  );
  handle(IPC.minecraft.scan, (p) => mc.scan(str(p)));
  handle(IPC.minecraft.checkUpdates, (p) => mc.checkUpdates(str(p)));
  handle(IPC.minecraft.setEnabled, (p, f, on) => mc.setEnabled(str(p), str(f), on === true));
  handle(IPC.minecraft.update, (p, f) => mc.update(str(p), str(f)));
  handle(IPC.minecraft.updateAll, (p) => mc.updateAll(str(p)));
  handle(IPC.minecraft.addMissing, (p, id) => mc.addMissing(str(p), str(id)));
  handle(IPC.minecraft.fixAll, async (p) => {
    const r = await mc.fixAll(str(p));
    return { ok: r.ok, message: r.message };
  });
  handle(IPC.minecraft.history, () => mc.history().reverse().slice(0, 50));
  handle(IPC.minecraft.undo, (id) => mc.undo(str(id)));

  // Settings › Connections › Smart home: SmartThings personal access token.
  handle(IPC.smarthome.status, () => smartToken.has());
  handle(IPC.smarthome.set, async (raw) => {
    const t = String(raw ?? '').trim();
    if (!/^[\w-]{20,100}$/.test(t))
      return {
        ok: false,
        message:
          'That doesn’t look like a SmartThings token (make one at account.smartthings.com/tokens).',
      };
    try {
      const r = await stFetch(t)('GET', '/devices');
      if (r.status === 401 || r.status === 403)
        return { ok: false, message: 'SmartThings refused that token.' };
      if (r.status !== 200) return { ok: false, message: `SmartThings said ${r.status}.` };
    } catch {
      return { ok: false, message: 'Couldn’t reach SmartThings. Check the internet.' };
    }
    await smartToken.set(t);
    return { ok: true, message: 'Connected. Try “turn the living room lights off”.' };
  });
  handle(IPC.smarthome.clear, async () => {
    await smartToken.clear();
    return false;
  });
  // Settings › Connections › Discord: save / remove the webhook.
  handle(IPC.discord.status, () => discord.has());
  handle(IPC.discord.set, async (url) => {
    const u = String(url).trim();
    if (!DISCORD_RE.test(u))
      return {
        ok: false,
        message:
          'That doesn’t look like a Discord webhook link (Server Settings › Integrations › Webhooks › Copy URL).',
      };
    await discord.set(u);
    return { ok: true, message: 'Saved. Ask Alton to “post to Discord: …”.' };
  });
  handle(IPC.discord.clear, async () => {
    await discord.clear();
    return false;
  });

  return {
    life_info: async (raw) => lifeInfo(ctx, raw),
    work_rota: async (raw) => workRota(ctx, raw),
    find_mods: async (raw) => {
      const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
      const want = String(o.game ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
      const games = (await ctx.browseGames?.()) ?? [];
      const g = games.find((x) => {
        const n = x.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim();
        return want.length > 1 && (n.includes(want) || want.includes(n));
      });
      if (!g)
        return {
          ok: false,
          error: `No installed game matches that. Games that can be browsed: ${games.map((x) => x.name).join(', ') || 'none'}.`,
        };
      const r = await ctx.findMods?.(g.key, String(o.wish ?? ''));
      if (!r) return { ok: false, error: 'Mod search isn’t ready yet.' };
      return {
        ok: r.ok,
        message: r.message,
        searched: r.queries,
        mods: r.found.map((f) => ({
          name: f.card.name,
          site: f.card.source,
          why: f.reason,
          ...(f.caution ? { caution: f.caution } : {}),
          downloads: f.card.downloads,
          page: f.card.url,
        })),
      };
    },
    game_mods: async (raw) => {
      const game = (raw as { game?: string } | null)?.game;
      const tool =
        game === 'rdr2'
          ? rdr2Tool
          : game === 'skyrim'
            ? skyrimTool
            : game === 'sotf'
              ? sotfTool
              : null;
      if (!tool) return { error: 'Say which game: "skyrim", "rdr2" or "sotf".' };
      return tool();
    },
    pc_performance: async (raw) =>
      ctx.hardware
        ? ctx.hardware.tool(raw)
        : { error: 'Engine Room isn’t ready yet. Try again in a moment.' },
    pc_lights: async (raw) =>
      ctx.lights
        ? ctx.lights.act(raw)
        : { error: 'The lights aren’t ready yet. Try again in a moment.' },
    window_layout: async (raw) => {
      if (process.platform !== 'win32') return { error: 'Windows only.' };
      const o = input(raw);
      const action = String(o.action ?? 'list');
      const name = String(o.name ?? '')
        .trim()
        .slice(0, 40);
      const layouts = readList<SavedLayout>(layoutFile);
      const find = layouts.find((l) => l.name.toLowerCase() === name.toLowerCase());
      if (action === 'list')
        return {
          layouts: layouts.map((l) => ({ name: l.name, windows: l.windows.map((w) => w.app) })),
        };
      if (action === 'forget') {
        if (!find) return { error: `No layout called “${name}”.` };
        writeList(
          layoutFile,
          layouts.filter((l) => l !== find),
        );
        return { forgotten: find.name };
      }
      const now = await readDesktop();
      if (!now.screens.length) return { error: 'Windows didn’t say where the windows are.' };
      if (action === 'save') {
        if (!name) return { error: 'Give the layout a name.' };
        const windows = now.windows.map(withoutId);
        writeList(
          layoutFile,
          [...layouts.filter((l) => l !== find), { name, savedAt: Date.now(), windows }].slice(-20),
        );
        return { saved: name, windows: windows.map((w) => w.app), monitors: now.screens.length };
      }
      if (action === 'undo') {
        if (!beforeLayout) return { error: 'There is nothing to undo.' };
        const back = planRestore(beforeLayout, now);
        beforeLayout = null;
        return applyMoves(back.moves);
      }
      let plan;
      if (action === 'restore') {
        if (!find) return { error: `No layout called “${name}”.` };
        plan = planRestore(find, now);
      } else if (action === 'tile') {
        const apps = Array.isArray(o.apps) ? o.apps.map(String) : [];
        plan = planTile(apps, now, Number(o.monitor) || 1);
      } else return { error: 'Unknown action.' };
      if (!plan.moves.length) return { error: 'None of those windows are open.', ...plan };
      beforeLayout = {
        name: 'before',
        savedAt: Date.now(),
        windows: now.windows.filter((w) => plan.moves.some((m) => m.id === w.id)).map(withoutId),
      };
      const done = await applyMoves(plan.moves);
      ctx.audit.add(
        'action',
        `Moved ${done.moved.length} window${done.moved.length === 1 ? '' : 's'}`,
        !done.failed.length,
      );
      return {
        ...done,
        ...(plan.missing.length ? { notOpen: plan.missing } : {}),
        ...(done.failed.length
          ? { why: 'Windows run as administrator can’t be moved by Alton.' }
          : {}),
        undo: 'window_layout with action "undo".',
      };
    },
    set_startup_app: async (raw) => {
      if (process.platform !== 'win32') return { error: 'Windows only.' };
      const o = input(raw);
      const on = o.on === true;
      const found = startupChange(await startupApps(), String(o.name ?? ''), on);
      if ('error' in found) return found;
      const e = found.entry;
      const ok = await ctx.askApproval?.(
        `Switch ${e.name} ${on ? 'on' : 'off'} at start-up?`,
        `${e.about}\n\nThe app stays installed. You can switch it ${on ? 'off' : 'back on'} again.`,
      );
      if (!ok) return { result: 'The user said no; nothing changed.' };
      const done = await setStartup(e, on);
      const what = `${e.name} switched ${on ? 'on' : 'off'} at start-up`;
      ctx.audit.add('action', done ? what : `Couldn't change start-up for ${e.name}`, done);
      return done
        ? { result: `${what} (checked).`, undo: `Switch ${e.name} ${on ? 'off' : 'on'} again.` }
        : { error: `Windows didn't take the change. Use Task Manager › Startup apps.` };
    },
    recycle_files: async (raw) => {
      const asked = input(raw).paths;
      const { files, refused } = recycleChoice(
        lastBigFiles,
        (Array.isArray(asked) ? asked : []).filter((p): p is string => typeof p === 'string'),
      );
      const there = files.filter((f) => existsSync(f.path)).slice(0, 20);
      if (!there.length)
        return {
          error:
            'None of those are in the last check-up. Run get_optimization_tips first and use the paths it gives.',
        };
      const gb = (n: number): string => `${(n / 1024 ** 3).toFixed(2)} GB`;
      const total = there.reduce((n, f) => n + f.size, 0);
      const ok = await ctx.askApproval?.(
        `Move ${there.length} file${there.length === 1 ? '' : 's'} (${gb(total)}) to the Recycle Bin?`,
        `${there.map((f) => `${f.path} (${gb(f.size)})`).join('\n')}\n\nThey can be restored from the Recycle Bin until it is emptied.`,
      );
      if (!ok) return { result: 'The user said no; nothing was moved.' };
      for (const f of there) await shell.trashItem(f.path).catch(() => undefined);
      const gone = there.filter((f) => !existsSync(f.path));
      const left = there.filter((f) => existsSync(f.path)).map((f) => f.path);
      ctx.audit.add(
        'action',
        `Moved ${gone.length} of ${there.length} chosen files to the Recycle Bin`,
        !left.length,
      );
      return {
        moved: gone.map((f) => f.path),
        ...(left.length ? { notMoved: left } : {}),
        ...(refused.length ? { refused } : {}),
        note: 'Restore from the Recycle Bin. Space is freed only once it is emptied.',
      };
    },
    organize_folder: async (raw) => {
      const which = String(input(raw).folder ?? 'downloads').toLowerCase();
      const dir = folders()[which];
      if (!dir) return { error: 'Folder must be downloads, desktop or documents.' };
      const plan = planTidy(dir);
      if (!plan.length) return { result: `Nothing to tidy: ${which} has no loose files.` };
      const ok = await ctx.askApproval?.(
        `Tidy ${which}: move ${plan.length} files into folders by type?`,
        `${summariseMoves(plan)}\n\nNothing is deleted. Say “undo the tidy-up” to put everything back.`,
      );
      if (!ok) return { result: 'The user said no; nothing was moved.' };
      const done = applyTidy(plan);
      writeList<Move>(undoFile, done);
      // Checked after: every file really in its new folder and gone from the old one.
      const { landed, missing } = movesLanded(done, existsSync);
      const skipped = plan.length - done.length + missing.length;
      ctx.audit.add(
        'action',
        `Tidied ${which}: moved ${landed.length} files into folders${skipped ? ` (${skipped} couldn't be moved)` : ''}`,
        skipped === 0,
      );
      return {
        moved: landed.length,
        into: [...new Set(landed.map((m) => m.to.split(/[\\/]/).at(-2)))],
        ...(skipped
          ? {
              notMoved: `${skipped} file${skipped === 1 ? '' : 's'} couldn't be moved (probably open in another app); they're where they were.`,
            }
          : {}),
        undo: 'Say "undo the tidy-up".',
      };
    },
    undo_organize: () => {
      const moves = readList<Move>(undoFile);
      if (!moves.length) return { error: 'There is no tidy-up to undo.' };
      const n = undoTidy(moves);
      writeList(undoFile, []);
      ctx.audit.add('action', `Undid the last tidy-up: put back ${n} files`);
      return { putBack: n };
    },
    search_documents: (raw) => {
      const q = String(input(raw).query ?? '').slice(0, 200);
      const p = app.getPath.bind(app);
      const roots = [
        p('documents'),
        p('desktop'),
        p('downloads'),
        join(homedir(), 'OneDrive', 'Documents'),
      ];
      const hits = searchDocuments(roots, q);
      return hits.length
        ? hits.map((h) => ({ file: h.path, modified: h.modified, snippet: h.snippet }))
        : {
            found:
              'No documents in Documents, Desktop or Downloads mention that (text, Word and similar files are searched; not PDFs).',
          };
    },
    check_minecraft_mods: (raw) => {
      const want = String(input(raw).instance ?? '').toLowerCase();
      const list = minecraftInstances(
        process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'),
        homedir(),
      ).filter((x) => !want || x.name.toLowerCase().includes(want));
      if (!list.length)
        return {
          error:
            'No modded Minecraft installs found (default, CurseForge, Prism, Modrinth or Technic).',
        };
      return list
        .slice(0, 6)
        .map((x) => checkModsFolder(x.dir, x.name))
        .filter(Boolean);
    },
    get_optimization_tips: async () => {
      const win = process.platform === 'win32';
      const [mem, fs, time, procs] = await Promise.all([
        si.mem().catch(() => null),
        si.fsSize().catch(() => []),
        si.time(),
        ctx.telemetry.snapshotWithProcesses().catch(() => null),
      ]);
      let startup: ExplainedStartup[] = [];
      let tasks: TaskInfo[] = [];
      let powerPlan: string | null = null;
      const places = (
        ['downloads', 'documents', 'desktop', 'videos', 'pictures', 'music'] as const
      ).map((k) => app.getPath(k));
      const big = biggestFiles(places, { budgetMs: 12_000, top: 10 });
      if (win) {
        startup = await startupApps().catch(() => []);
        // Two samples a moment apart: CPU use is the difference between them.
        const manager = new TaskManager({
          sample: () => sampleWindowsProcesses(),
          isProtected: () => false,
        });
        await manager.list().catch(() => null);
        await new Promise((r) => setTimeout(r, 1500));
        tasks = (await manager.list().catch(() => null))?.tasks ?? [];
        const p = await ps('powercfg /getactivescheme', 10_000);
        powerPlan = /\(([^)]+)\)/.exec(p.out)?.[1] ?? null;
      }
      const own = (t: TaskInfo): boolean => t.kind === 'app' || t.kind === 'background';
      const data = {
        startupApps: startup.filter((x) => x.enabled).map((x) => x.name),
        optionalStartup: win ? optionalStartup(startup).map((x) => x.name) : undefined,
        hung: tasks.filter((t) => !t.responding).map((t) => t.label),
        heavy: tasks
          .filter(own)
          .sort((a, b) => b.cpu - a.cpu)
          .slice(0, 5)
          .map((t) => ({ name: t.label, cpu: t.cpu })),
        powerPlan,
        uptimeHours: Math.round(Number(time.uptime) / 3600),
        disks: fs
          .filter((x) => x.size > 0)
          .map((x) => ({ mount: x.mount, freePct: ((x.size - x.used) / x.size) * 100 })),
        memUsedPct: mem && mem.total ? ((mem.total - mem.available) / mem.total) * 100 : 0,
        topMemory: (procs?.processes ?? [])
          .slice()
          .sort((a, b) => b.mem - a.mem)
          .slice(0, 5)
          .map((x) => ({ name: x.name, gb: x.mem / 1024 ** 3 })),
      };
      const files = await big;
      lastBigFiles = files.files.map((f) => ({ path: f.path, size: f.size }));
      return {
        tips: [
          ...(ctx.usualUse?.unusual().map((u) => `${u.name} is ${u.what}.`) ?? []),
          ...optimisationTips(data),
          ...startupAdvice(ctx.usualUse?.baseline() ?? {}, data.optionalStartup ?? []),
        ],
        details: {
          ...data,
          startup: startup.map((x) => ({
            name: x.name,
            on: x.enabled,
            advice: x.advice,
            about: x.about,
          })),
          biggestFiles: files.files.map((f) => ({
            path: f.path,
            gb: Math.round((f.size / 1024 ** 3) * 100) / 100,
            lastChanged: new Date(f.modified).toISOString().slice(0, 10),
          })),
          searchedEverything: files.complete,
        },
        note: 'Nothing was changed. Never delete a file or switch anything off unless asked.',
      };
    },
    run_benchmark: () => {
      const history = readList<BenchResult>(benchFile);
      const r = runBenchmark(tmpdir());
      writeList(benchFile, [...history, r].slice(-30));
      const own = app.getAppMetrics().reduce((n, m) => n + (m.memory?.workingSetSize ?? 0), 0);
      return {
        result: {
          processorHashingMBperSec: r.cpuSingleMBs,
          diskWriteMBperSec: r.diskWriteMBs,
          diskReadMBperSec: r.diskReadMBs,
          memoryCopyGBperSec: r.memoryGBs,
          altonMemoryMB: Math.round(own / 1024),
        },
        comparedWithLastRun: compareBench(r, history.at(-1)),
        note: 'Quick checks (a few seconds), best for comparing this PC with itself over time.',
      };
    },
    play_on_spotify: async (raw) => {
      const q = String(input(raw).query ?? '')
        .trim()
        .slice(0, 120);
      if (!q) return { error: 'Missing "query".' };
      try {
        await shell.openExternal(`spotify:search:${encodeURIComponent(q)}`);
        return { opened: `Spotify search for “${q}” (pick the result to play).` };
      } catch {
        await shell.openExternal(`https://open.spotify.com/search/${encodeURIComponent(q)}`);
        return { opened: `Spotify web search for “${q}”.` };
      }
    },
    summarise_messages: (raw) => {
      const pm = phoneMessages();
      const h = Number(input(raw).hours);
      const hours = Number.isFinite(h) && h > 0 ? Math.min(72, h) : 12;
      const msgs = pm?.since(Date.now() - hours * 3_600_000) ?? [];
      const g = groupMessages(msgs);
      return {
        summary: g.length ? quickSummary(g) : 'No phone messages have reached the PC.',
        details: digestForAi(g),
      };
    },
    reply_phone_message: async (raw) => {
      const o = input(raw);
      const pm = phoneMessages();
      if (!pm) return { error: 'Phone messages are not set up.' };
      return {
        result: await pm.reply(String(o.text ?? ''), typeof o.to === 'string' ? o.to : undefined),
      };
    },
    cyberpunk_mods: async (raw) => {
      const o = input(raw);
      const action = String(o.action ?? 'summary');
      const name = typeof o.name === 'string' ? o.name.trim() : '';
      const pick = (): { modId: number | null; name: string } | null => {
        const found = name ? mods.find(name) : [];
        return found[0] ?? null;
      };
      if (action === 'dependencies') {
        const r = await mods.dependencies();
        if (r.error && !r.missing.length) return { error: r.error };
        return {
          checked: r.checked,
          missing: r.missing.slice(0, 30).map((m) => ({
            name: m.name,
            neededBy: m.neededBy.slice(0, 5),
            savedByAlton: m.saved,
          })),
        };
      }
      if (action === 'install_dependencies') return mods.installDependencies();
      if (action === 'recommend') {
        const r = await mods.recommend();
        if (r.error) return { error: r.error };
        return {
          recommendations: r.items.slice(0, 12).map((i) => ({
            nexusId: i.modId,
            name: i.name,
            what: i.summary,
            category: i.category,
            endorsements: i.endorsements,
            why: i.reasons,
          })),
          note: 'Pick a few that suit what the user likes and say why in a sentence each. To install one, use action install with its name (the user approves).',
        };
      }
      if (action === 'install') {
        const r = await mods.recommend();
        const q = name.toLowerCase();
        const hit =
          r.items.find((i) => i.name.toLowerCase() === q) ??
          r.items.find((i) => i.name.toLowerCase().includes(q));
        if (!hit) return { error: `“${name}” isn’t in the recommendations.` };
        const ok = await ctx.askApproval?.(
          `Install ${hit.name}?`,
          'Vortex downloads and installs it (Premium), or its Nexus Files page opens.',
        );
        if (!ok) return { result: 'Not installed: you said no.' };
        return { result: (await mods.install(hit.modId)).message };
      }
      if (action === 'outdated') {
        const r = await mods.findOutdated();
        return {
          outdated: r.mods.map((m) => ({
            name: m.name,
            reasons: m.reasons,
            updateAvailable: m.hasUpdate,
          })),
          alreadyRemoved: r.removed.map((m) => m.name),
          note: 'Use action remove_outdated to remove them all (the user approves); they can be put back in the Mods tab.',
        };
      }
      if (action === 'remove_outdated') {
        const r = await mods.findOutdated();
        if (!r.mods.length) return { result: 'No outdated mods found.' };
        const ok = await ctx.askApproval?.(
          `Remove ${r.mods.length} outdated Cyberpunk mod${r.mods.length === 1 ? '' : 's'}?`,
          `${r.mods.map((m) => m.name).join(', ')}\n\nTheir files are moved out of the game folder and can be put back in the Mods tab.`,
        );
        if (!ok) return { result: 'Not removed: you said no.' };
        return { result: (await mods.removeMods(r.mods.map((m) => m.folder))).message };
      }
      if (action === 'fix') {
        const ok = await ctx.askApproval?.(
          'Fix Cyberpunk’s launch problem?',
          'Alton may switch off the crashing RED4ext plugin, send an update to Vortex, or deploy REDmod again without broken script mods. Each can be undone in the Mods tab.',
        );
        if (!ok) return { result: 'Not changed: you said no.' };
        return { result: (await mods.autofix()).message };
      }
      if (action === 'load_order') {
        const r = await mods.loadOrder();
        return {
          archives: r.archives,
          orderFile: r.modlist,
          clashes: r.conflicts.length,
          topClashes: r.conflicts
            .slice(0, 20)
            .map(
              (c) =>
                `${c.winner}${c.winnerMod ? ` (${c.winnerMod})` : ''} wins over ${c.loser}${c.loserMod ? ` (${c.loserMod})` : ''}: ${c.files} files${c.variants ? ' — these look like alternative versions of one mod; usually only one should be installed' : ''}`,
            ),
          suggestedMoves: r.moves.map((m) => `${m.archive} before ${m.before}: ${m.reason}`),
          redmod: r.redmod?.failed ? r.redmod.verdict : 'last REDmod deploy OK',
          note: 'Archives load in name order unless archive\\pc\\mod\\modlist.txt lists them; the first loaded wins a clash. Use action apply_load_order (the user approves) to save the suggested order.',
        };
      }
      if (action === 'apply_load_order') {
        const r = await mods.loadOrder();
        if (!r.moves.length) return { result: 'Nothing to change: the order is already right.' };
        const ok = await ctx.askApproval?.(
          `Change the Cyberpunk load order (${r.moves.length} move${r.moves.length === 1 ? '' : 's'})?`,
          r.moves.map((m) => `${m.archive} before ${m.before}`).join('\n'),
        );
        if (!ok) return { result: 'Not changed: you said no.' };
        return { result: (await mods.setOrder({ kind: 'suggested' })).message };
      }
      if (action === 'diagnose') {
        const d = await mods.diagnose();
        return {
          verdict: d.verdict,
          gameVersion: d.gameVersion,
          stoppedOn: d.culprit,
          vortexMod: d.vortexMod,
          olderThanPatch: d.outdated,
          scriptErrors: d.scriptErrors,
          crash: d.crash
            ? {
                where: d.crash.recent[d.crash.recent.length - 1]?.where,
                modsOnStack: d.crash.recent[d.crash.recent.length - 1]?.mods,
                culprit: d.crash.culprit,
                quest: d.crash.context?.quest,
                district: d.crash.context?.district,
                minutesPlayed: d.crash.context ? Math.round(d.crash.context.session / 60) : null,
                tweakXLRejected: d.crash.tweakErrors,
              }
            : null,
          recentLaunches: d.runs.slice(-6).map((r) => ({
            at: new Date(r.at).toISOString(),
            version: r.gameVersion,
            outcome: r.outcome,
            stoppedOn: r.stoppedOn,
          })),
        };
      }
      if (action === 'check') {
        const s = await mods.check();
        if (s.error) return { error: s.error };
        return {
          updates: s.updates.map(
            (u) => `${u.name}: ${u.installed || '?'} → ${u.latest || 'newer'}`,
          ),
          checked: s.mods,
        };
      }
      if (action === 'find') {
        const found = mods.find(name).slice(0, 15);
        return {
          mods: found.map((m) => ({
            name: m.name,
            version: m.version,
            nexusId: m.modId,
            latest: m.modId ? (mods.info(m.modId)?.version ?? null) : null,
          })),
        };
      }
      if (action === 'open') {
        const what =
          o.what === 'page' || o.what === 'game' || o.what === 'vortex' ? o.what : 'folder';
        if (what === 'game' || what === 'vortex') return { result: await mods.open(what) };
        const m = pick();
        if (!m?.modId) return { error: `No installed mod matches “${name}”.` };
        return { result: await mods.open(what, m.modId) };
      }
      if (action === 'update') {
        const s = await mods.status();
        if (!s.keySet)
          return { error: 'Nexus Mods isn’t connected: add the API key in the Mods tab.' };
        if (name.toLowerCase() === 'all') {
          if (!s.updates.length)
            return { result: 'Everything is up to date (as of the last check).' };
          const ok = await ctx.askApproval?.(
            `Update ${s.updates.length} Cyberpunk mod${s.updates.length === 1 ? '' : 's'}?`,
            s.account?.premium
              ? 'Vortex will download and install them.'
              : 'Each one opens on Nexus Mods for you to download with Vortex.',
          );
          if (!ok) return { result: 'Not updated: you said no.' };
          return { result: (await mods.updateAll()).message };
        }
        const m = pick();
        if (!m?.modId) return { error: `No installed mod matches “${name}”.` };
        const ok = await ctx.askApproval?.(
          `Update ${m.name}?`,
          s.account?.premium
            ? 'Vortex will download and install it.'
            : 'Its Files page opens on Nexus Mods.',
        );
        if (!ok) return { result: 'Not updated: you said no.' };
        return { result: (await mods.update(m.modId)).message };
      }
      const s = await mods.status();
      return {
        game: s.game ? 'found' : 'not found',
        vortexMods: s.mods,
        gameFolderFiles: s.files,
        nexusConnected: s.keySet,
        premium: s.account?.premium ?? false,
        lastCheck: s.lastCheck ? new Date(s.lastCheck).toISOString() : 'never',
        updates: s.updates
          .slice(0, 30)
          .map((u) => `${u.name}: ${u.installed || '?'} → ${u.latest || 'newer'}`),
      };
    },
    minecraft_mods: async (raw) => {
      const o = input(raw);
      const action = String(o.action ?? 'scan');
      const all = mc.profiles();
      const want = typeof o.profile === 'string' ? o.profile.toLowerCase() : '';
      const p =
        all.find((x) => want && x.name.toLowerCase().includes(want)) ??
        all.find((x) => x.current) ??
        all[0];
      if (!p)
        return {
          error: 'No Minecraft profiles with mods were found (Lunar Client or .minecraft).',
        };
      if (action === 'profiles')
        return {
          profiles: all.map(
            (x) =>
              `${x.name}: ${x.mods} mods, Minecraft ${x.gameVersion || '?'}${x.current ? ' (selected in Lunar)' : ''}`,
          ),
        };
      if (action === 'fix') {
        const ok = await ctx.askApproval?.(
          `Fix the mods in ${p.name}?`,
          'Alton switches off duplicate copies, adds missing required mods from Modrinth and updates (or switches off) mods made for another Minecraft version. Every change can be undone in the Minecraft tab.',
        );
        if (!ok) return { result: 'Not changed: you said no.' };
        return { result: (await mc.fixAll(p.id)).message };
      }
      if (action === 'update_all') {
        const ok = await ctx.askApproval?.(
          `Update the mods in ${p.name} from Modrinth?`,
          'Old versions are kept as backups.',
        );
        if (!ok) return { result: 'Not updated: you said no.' };
        return { result: (await mc.updateAll(p.id)).message };
      }
      const r = action === 'check_updates' ? await mc.checkUpdates(p.id) : await mc.scan(p.id);
      return {
        profile: `${p.name} (Minecraft ${r.profile?.gameVersion || '?'}, ${r.mods.filter((m) => !m.library).length} mods)`,
        problems: r.problems.slice(0, 30).map((x) => x.text),
        lastCrash: r.crash ? { description: r.crash.description, blames: r.crash.suspects } : null,
        updates: r.updates.map((u) => `${u.name} ${u.from} → ${u.to}`),
        note: 'To fix, use action fix (the user approves). Changes can be undone in the Minecraft tab.',
      };
    },
    smart_home: async (raw) => {
      const i = cleanSmartInput(raw);
      if (!i) return { error: 'Unknown smart-home action.' };
      const token = await smartToken.get();
      if (!token)
        return {
          error:
            'SmartThings isn’t connected. The user adds a token in Settings › Connections › Smart home.',
        };
      try {
        const result = await smartHome(stFetch(token), i, async (q) =>
          Boolean(await ctx.askApproval?.(q, 'Alton will do this through SmartThings.')),
        );
        if (i.action !== 'list' && i.action !== 'status')
          ctx.audit.add('action', `Smart home: ${result.slice(0, 80)}`, true);
        return { result };
      } catch {
        return { error: 'Couldn’t reach SmartThings.' };
      }
    },
    post_to_discord: async (raw) => {
      const msg = String(input(raw).message ?? '')
        .trim()
        .slice(0, 1900);
      if (!msg) return { error: 'Missing "message".' };
      const url = await discord.get();
      if (!url)
        return {
          error:
            'No Discord webhook saved. The user can add one in Settings › Connections › Discord.',
        };
      const ok = await ctx.askApproval?.('Post this to your Discord channel?', msg);
      if (!ok) return { result: 'The user said no; nothing was posted.' };
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: msg, allowed_mentions: { parse: [] } }),
      });
      ctx.audit.add('action', `Posted to Discord: ${msg.slice(0, 80)}`, r.ok);
      return r.ok ? { posted: true } : { error: `Discord said ${r.status}.` };
    },
    run_self_test: async () => {
      const dir = ctx.settings.get().sourceDir;
      if (!dir || !existsSync(join(dir, 'package.json')))
        return { error: 'Set the source folder first (Settings › Advanced › Self-debugging).' };
      if (!existsSync(join(dir, 'node_modules')))
        return { error: 'The source folder has no node_modules; run npm install there first.' };
      return new Promise((resolve) => {
        let out = '';
        const p = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['test'], {
          cwd: dir,
          shell: process.platform === 'win32',
          windowsHide: true,
          env: { ...process.env, CI: '1', FORCE_COLOR: '0' },
        });
        const timer = setTimeout(() => p.kill(), 6 * 60_000);
        p.stdout?.on('data', (b: Buffer) => (out = (out + b.toString()).slice(-60_000)));
        p.stderr?.on('data', (b: Buffer) => (out = (out + b.toString()).slice(-60_000)));
        p.on('close', (code) => {
          clearTimeout(timer);
          // Strip colour codes (ESC [ … m).
          const lines = out
            .replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '')
            .split('\n');
          const failing = lines.filter((l) => /FAIL|×|AssertionError|Error:/.test(l)).slice(0, 30);
          resolve({
            passed: code === 0,
            summary: lines.filter((l) => /Test Files|Tests\s/.test(l)).join(' | '),
            failing,
            tail: lines.slice(-25).join('\n'),
          });
        });
        p.on('error', (e) => resolve({ error: e.message }));
      });
    },
    commitments: (raw) => promises.tool(raw),
    guitar: (raw) => guitar.tool(raw),
    start_background_plan: async (raw) => {
      const plan = readPlan(input(raw).steps);
      if ('error' in plan) return plan;
      if (!(await d.anthropicKey())) return { error: 'Background plans need Claude (an API key).' };
      const paused = ctx.usage.blocked('research');
      if (paused) return { error: paused };
      const made: BgTask[] = [];
      for (const s of plan.steps) {
        const sp = pickSpecialist(s.topic, s.specialist);
        made.push(
          bg.add(
            s.topic,
            'research',
            undefined,
            sp.id,
            undefined,
            s.after ? made[s.after - 1] : undefined,
          ),
        );
      }
      return {
        started: plan.steps.length,
        steps: made.map((t, i) => ({
          step: i + 1,
          id: t.id,
          topic: t.goal,
          ...(plan.steps[i]?.after ? { waitsForStep: plan.steps[i]?.after } : {}),
        })),
        note: 'The steps run in the background; each result is saved in Notes and announced.',
      };
    },
    start_background_research: async (raw) => {
      const topic = String(input(raw).topic ?? '')
        .trim()
        .slice(0, 300);
      if (!topic) return { error: 'Missing "topic".' };
      if (!(await d.anthropicKey()))
        return { error: 'Background research needs Claude (an API key).' };
      const paused = ctx.usage.blocked('research');
      if (paused) return { error: paused };
      const sp = pickSpecialist(
        topic,
        typeof input(raw).specialist === 'string' ? String(input(raw).specialist) : undefined,
      );
      const which = String(input(raw).after ?? '').trim();
      let first: BgTask | undefined;
      if (which) {
        const found = findTask(bg.list(), which);
        if ('error' in found) return found;
        first = found.task;
      }
      const task = bg.add(topic, 'research', undefined, sp.id, undefined, first);
      const waiting = task.status === 'queued';
      return {
        started: topic,
        id: task.id,
        specialist: `${sp.label}: ${sp.about}`,
        note: task.after
          ? `It starts when “${task.afterGoal}” is done, with that task's findings.`
          : waiting
            ? `${MAX_RUNNING} background tasks are already running, so this one waits its turn and starts by itself. The result will be saved in Notes and announced.`
            : 'It runs in the background; the result will be saved in Notes and announced.',
      };
    },
    manage_background_task: (raw) => bg.tool(raw),
    learned_workflows: (raw) => ctx.workflows.tool(raw),
    background_project: (raw) => projects.tool(raw),
    list_background_tasks: () => {
      const going = projects.all().filter((p) => p.status === 'active' || p.status === 'paused');
      return {
        tasks: describeTasks(bg.list(), Date.now()),
        ...(going.length ? { projects: going.map((p) => describeProject(p, Date.now())) } : {}),
      };
    },
  };
}
