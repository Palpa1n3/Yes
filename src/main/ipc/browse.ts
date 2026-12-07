/** Games › Browse mods (Stage H1/H2): browse Nexus Mods, Modrinth and the Steam Workshop for
 *  your installed games, and download a chosen file (hash-checked). Nothing is installed here. */
import Anthropic from '@anthropic-ai/sdk';
import { app, dialog, safeStorage, shell } from 'electron';
import { execFile } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { IPC } from '@shared/ipc';
import { phonePlan } from '@shared/phone-mods';
import { checkCompat, type KnownMod } from '@shared/compat';
import { isCleanSupported } from '@shared/clean-mods';
import { isAnySourcePage, isMinecraft, type ModSourceId } from '@shared/mod-sources';
import type { FindResult } from '@shared/mod-finder';
import type { BasketEntry, BasketItem } from '@shared/basket';
import type { MainContext } from '../context';
import { ModDownloads, type DownloadFs } from '../services/mod-downloads';
import { CleanMods } from '../services/clean-mods';
import { findMods } from '../services/mod-finder';
import { resolveBasket } from '../services/mod-basket';
import { ModInstaller } from '../services/mod-installer';
import { minecraftMods } from '../services/minecraft-mods';
import { cyberpunkMods } from '../services/cyberpunk-mods';
import {
  compatIssues,
  cyberpunkCheck,
  minecraftCheck,
  sortIssues,
  type CheckIssue,
  type GameCheck,
} from '@shared/mod-checkup';
import { ModSources } from '../services/mod-sources';
import { SecretStore } from '../services/secret-store';
import { emit, handle } from './handle';

/** Is any program running from inside this folder (the game, its launcher or a tool)? */
const gameRunning = (dir: string): Promise<boolean | null> =>
  new Promise((ok) =>
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '$d = $env:ALTON_DIR.TrimEnd([char]92) + [char]92; @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($d, [StringComparison]::OrdinalIgnoreCase) }).Count',
      ],
      { windowsHide: true, timeout: 20_000, env: { ...process.env, ALTON_DIR: dir } },
      (e, out) => {
        const n = Number(String(out).trim());
        ok(e || !String(out).trim() || !Number.isFinite(n) ? null : n > 0);
      },
    ),
  );

const nodeFs: DownloadFs = {
  exists: existsSync,
  mkdir: (p) => mkdirSync(p, { recursive: true }),
  create: (p) => {
    const out = createWriteStream(p);
    return {
      write: (b) => new Promise<void>((ok, bad) => out.write(b, (e) => (e ? bad(e) : ok()))),
      close: () =>
        new Promise<void>((ok, bad) => out.end((e?: Error | null) => (e ? bad(e) : ok()))),
      abort: () => out.destroy(),
    };
  },
  rename: renameSync,
  remove: (p) => rmSync(p, { force: true }),
  read: (p) => {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      return null;
    }
  },
  writeText: (p, t) => {
    writeFileSync(`${p}.tmp`, t);
    renameSync(`${p}.tmp`, p);
  },
};

const SOURCES: ModSourceId[] = ['nexus', 'modrinth', 'workshop'];

export function registerBrowseIpc(ctx: MainContext): ModSources {
  const src = new ModSources({
    fetch: (...a) => fetch(...a),
    version: app.getVersion(),
    games: () => ctx.library?.installed() ?? [],
    readText: (p) => {
      try {
        return readFileSync(p, 'utf8');
      } catch {
        return null;
      }
    },
  });

  /** The game's source of this kind (only sources Alton itself found for that game). */
  const sourceOf = async (gameKey: unknown, source: unknown) => {
    if (!SOURCES.includes(source as ModSourceId)) throw new Error('Unknown mod site.');
    const g = (await src.games()).find((x) => x.key === String(gameKey ?? ''));
    const s = g?.sources.find((x) => x.source === source);
    if (!g || !s) throw new Error('That game can’t be browsed there.');
    return { g, s };
  };

  const key = new SecretStore(join(app.getPath('userData'), 'nexus-key.bin'), safeStorage);
  const anthropic = new SecretStore(
    join(app.getPath('userData'), 'anthropic-key.bin'),
    safeStorage,
  );
  const downloads = new ModDownloads({
    fetch: (...a) => fetch(...a),
    fs: nodeFs,
    dir: join(app.getPath('userData'), 'mod-downloads'),
    version: app.getVersion(),
    nexusKey: () => key.get().then((k) => k ?? ''),
    openExternal: (u) => void shell.openExternal(u),
    log: (line) => ctx.audit.add('action', line),
    onChange: (list) => emit(ctx.getWindow(), IPC.browse.onDownloads, list),
  });

  /** The mods of a game that Alton can see (its own installs, the Minecraft profile, each
   *  game's own tool), and how complete that picture is. */
  const seenFor = async (g: { key: string; name: string }) => {
    const known: KnownMod[] = installer
      .records()
      .filter((r) => r.gameKey === g.key)
      .map((r) => ({
        name: r.name,
        source: r.modSource,
        modId: r.modId,
        version: r.version,
        off: !!r.off,
      }));
    const seen: string[] = known.length ? ['the mods Alton installed'] : [];
    let complete = false;
    let version: string | undefined;
    let loader: string | undefined;
    let profileName: string | undefined;
    if (isMinecraft(g.name)) {
      const mc = minecraftMods();
      const ps = mc.profiles();
      const p = ps.find((x) => x.current) ?? ps[0];
      if (p) {
        version = p.gameVersion || undefined;
        loader = p.loader || undefined;
        profileName = p.name;
        const r = await mc.scan(p.id);
        known.push(
          ...r.mods.map((m) => ({
            name: m.name,
            aliases: [m.id],
            provides: m.provides,
            version: m.version,
            off: !m.enabled,
          })),
        );
        seen.unshift(`your “${p.name}” profile’s mods`);
        complete = true;
      }
    } else {
      for (const k of ctx.knownMods ?? []) {
        if (!k.game.test(g.name)) continue;
        known.push(...(await k.list().catch(() => [])));
        seen.unshift(k.seen);
        complete = k.complete;
      }
    }
    return { known, complete, seen, version, loader, profileName };
  };

  handle(IPC.browse.games, () => src.games());
  handle(IPC.browse.search, async (gameKey, source, text, sort, page) => {
    const { g, s } = await sourceOf(gameKey, source);
    const o = sort === 'updated' || sort === 'new' ? sort : 'popular';
    return src.search(s, String(text ?? ''), o, Number(page) || 0, g.key);
  });
  handle(IPC.browse.details, async (gameKey, source, id) => {
    const { s } = await sourceOf(gameKey, source);
    return src.details(s.source, s.ref, String(id ?? ''));
  });
  // Will it work? (Stage I): read-only, against the mods each game's own tool can see.
  const compatFor = async (gameKey: unknown, source: unknown, id: unknown) => {
    const { g, s } = await sourceOf(gameKey, source);
    const mod = await src.details(s.source, s.ref, String(id ?? ''));
    const { known, complete, seen, version, loader, profileName } = await seenFor(g);
    return checkCompat({
      mod,
      game: {
        name: isMinecraft(g.name) ? 'Minecraft' : g.name,
        ...(version ? { version } : {}),
        ...(loader ? { loader } : {}),
        ...(profileName ? { profile: profileName } : {}),
      },
      installed: known,
      complete,
      seen: seen.join(' and ') || 'the mods Alton installed (none yet)',
    });
  };
  handle(IPC.browse.compat, (gameKey, source, id) => compatFor(gameKey, source, id));
  // "Find mods that…": Claude reads the wish, the sites are searched, the best are picked.
  const runFinder = async (gameKey: string, wish: string): Promise<FindResult> => {
    const g = (await src.games()).find((x) => x.key === gameKey);
    if (!g)
      return { ok: false, message: 'That game can’t be browsed here.', found: [], queries: [] };
    const k = await anthropic.get();
    const settings = ctx.settings.get();
    const seen = await seenFor(g);
    return findMods(
      {
        client: async () => (k ? new Anthropic({ apiKey: k, maxRetries: 1 }) : null),
        model: () => (settings.saver ? 'claude-haiku-5-5' : 'claude-sonnet-5-5'),
        search: (s, q) => src.search(s, q, 'popular', 0, g.key),
        onUsage: (model, usage) =>
          void ctx.usage.record(model, usage as Anthropic.Usage, 'mod-finder'),
      },
      g,
      wish,
      seen.known.filter((m) => !m.off).map((m) => m.name),
    );
  };
  ctx.findMods = runFinder;
  ctx.browseGames = () => src.games();
  handle(IPC.browse.find, (gameKey, wish) => runFinder(String(gameKey ?? ''), String(wish ?? '')));
  // Several mods at once: what they need, which file of each, what you already have.
  handle(IPC.browse.basket, async (gameKey, items) => {
    const g = (await src.games()).find((x) => x.key === String(gameKey ?? ''));
    if (!g)
      return {
        ok: false,
        message: 'That game can’t be browsed here.',
        entries: [],
        unresolved: [],
      };
    const list = (Array.isArray(items) ? items : [])
      .filter(
        (i: BasketItem) =>
          SOURCES.includes(i?.source) && typeof i.id === 'string' && /^[\w.-]{1,40}$/.test(i.id),
      )
      .filter((i: BasketItem) => g.sources.some((s) => s.source === i.source && s.searchable))
      .map((i: BasketItem) => ({ source: i.source, id: i.id }));
    const seen = await seenFor(g);
    return resolveBasket(
      {
        details: (source, id) => {
          const s = g.sources.find((x) => x.source === source);
          if (!s) throw new Error('Not a source of this game.');
          return src.details(s.source, s.ref, id);
        },
        installed: seen.known.filter((m) => !m.off).map((m) => m.name),
        version: seen.version,
        loader: seen.loader,
      },
      list,
    );
  });
  handle(IPC.browse.basketGet, async (gameKey, entries) => {
    const g = (await src.games()).find((x) => x.key === String(gameKey ?? ''));
    if (!g) return { ok: false, message: 'That game can’t be browsed here.' };
    let started = 0;
    const problems: string[] = [];
    for (const e of (Array.isArray(entries) ? entries : []).slice(0, 15) as BasketEntry[]) {
      if (e.have || !e.fileId) continue;
      const s = g.sources.find((x) => x.source === e.source);
      if (!s) continue;
      const r = await downloads.start({
        gameKey: g.key,
        gameName: g.name,
        src: s,
        modId: String(e.id ?? ''),
        fileId: String(e.fileId),
        modName: String(e.name ?? ''),
      });
      if (r.ok) started++;
      else problems.push(`${e.name}: ${r.message}`);
    }
    return {
      ok: started > 0,
      message: started
        ? `Started ${started} download${started === 1 ? '' : 's'}. Press Install on each when it's done to review its plan.${problems.length ? ` Couldn’t start: ${problems.join('; ')}` : ''}`
        : (problems[0] ?? 'Nothing to download.'),
    };
  });
  handle(IPC.browse.image, (url) => src.image(String(url ?? '')));
  handle(IPC.browse.open, async (url) => {
    const u = String(url ?? '');
    if (!isAnySourcePage(u))
      return {
        ok: false,
        message: 'Alton only opens Nexus Mods, Modrinth and Steam Workshop pages.',
      };
    await shell.openExternal(u);
    return { ok: true, message: 'Opened in your browser.' };
  });

  // Downloads: only files of a mod on a site Alton found for that game.
  handle(IPC.browse.download, async (gameKey, source, modId, fileId, modName) => {
    const { g, s } = await sourceOf(gameKey, source);
    return downloads.start({
      gameKey: g.key,
      gameName: g.name,
      src: s,
      modId: String(modId ?? ''),
      fileId: String(fileId ?? ''),
      modName: String(modName ?? ''),
    });
  });
  handle(IPC.browse.downloads, () => downloads.all());
  handle(IPC.browse.cancel, (id) => downloads.cancel(String(id ?? '')));
  handle(IPC.browse.retry, (id) => downloads.retry(String(id ?? '')));
  handle(IPC.browse.forget, (id) => downloads.forget(String(id ?? '')));
  // Installing: a plan first; nothing changes until Install is pressed.
  const installer = new ModInstaller({
    home: app.getPath('userData'),
    download: (id) => downloads.get(id),
    game: (key) => ctx.library?.state().games.find((g) => g.key === key),
    tools: () => ctx.modTools ?? {},
    mcProfiles: () => {
      try {
        return minecraftMods().profiles();
      } catch {
        return [];
      }
    },
    running: gameRunning,
    pickFolder: async (start) => {
      const win = ctx.getWindow();
      const opts = {
        title: 'Choose where this mod goes (a folder in the game)',
        defaultPath: start,
        properties: ['openDirectory' as const],
      };
      const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      return r.canceled ? null : (r.filePaths[0] ?? null);
    },
    unpack: (archive, dest) =>
      new Promise((ok) =>
        execFile(
          join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'),
          ['-xf', archive, '-C', dest],
          { windowsHide: true, timeout: 10 * 60_000 },
          (e) => ok(!e),
        ),
      ),
    log: (line) => ctx.audit.add('action', line),
  });
  handle(IPC.browse.plan, (id) => installer.plan(String(id ?? '')));
  handle(IPC.browse.choose, (id, c) =>
    installer.choose(String(id ?? ''), c === undefined ? undefined : String(c)),
  );
  handle(IPC.browse.install, (id) => installer.install(String(id ?? '')));
  handle(IPC.browse.cancelPlan, (id): undefined => {
    installer.cancel(String(id ?? ''));
    return undefined;
  });

  // Installed mods (Stage H3).
  const updates = new Map<string, import('@shared/mod-install').ModUpdate>();
  const view = (): import('@shared/mod-install').InstalledView => ({
    alton: installer.records().map((r) => {
      const u = updates.get(r.id);
      return u ? { ...r, update: u } : r;
    }),
    rdr2: (ctx.modTools?.rdr2?.installed?.() ?? []).map((x) => ({
      name: x.name,
      at: x.at,
      files: x.files.length,
      ...(x.version ? { version: x.version } : {}),
    })),
    cyberpunk: cyberpunkView(),
  });
  const cyberpunkView = (): import('@shared/mod-install').InstalledView['cyberpunk'] => {
    const cp = ctx.cyberpunk;
    if (!cp) return [];
    try {
      const off = new Set(cp.removed().map((r) => r.folder));
      const newer = new Map(cp.updates().map((u) => [u.mod.folder, u.latest.version]));
      return cp.list().map((m) => {
        const latest = newer.get(m.folder);
        return {
          folder: m.folder,
          name: m.name,
          version: m.version,
          modId: m.modId,
          off: off.has(m.folder),
          ...(latest ? { latest } : {}),
        };
      });
    } catch {
      return [];
    }
  };
  // What the phone may do with mods (Stage K): look, ask, check, start a hash-checked
  // download. Installing and taking out stay on the PC. No file paths leave the PC.
  const phonePlans = new Set<string>();
  ctx.phoneMods = {
    games: async () => (await src.games()).map((g) => ({ key: g.key, name: g.name })),
    installed: (gameKey) => {
      const v = view();
      const want = String(gameKey ?? '');
      return {
        alton: v.alton
          .filter((r) => !want || r.gameKey === want)
          .map((r) => ({
            id: r.id,
            name: r.name,
            version: r.version,
            game: r.gameName,
            off: !!r.off,
            files: r.files.length,
            restores: r.replaced.length,
            ...(r.update ? { newer: r.update.name } : {}),
          })),
        others: [
          ...v.rdr2.map((x) => ({
            name: x.name,
            version: x.version ?? '',
            game: 'Red Dead Redemption 2',
          })),
          ...(v.cyberpunk ?? []).map((x) => ({
            name: x.name,
            version: x.version,
            game: 'Cyberpunk 2077',
            ...(x.latest ? { newer: x.latest } : {}),
          })),
        ],
      };
    },
    // Review and press Install from the phone: only a plan the phone itself asked for, and the
    // PC still checks the game isn't running and the file's hash. Taking a mod out is PC-only.
    plan: async (downloadId) => {
      const p = await installer.plan(String(downloadId ?? ''));
      phonePlans.add(p.id);
      return phonePlan(p);
    },
    install: async (planId) => {
      const id = String(planId ?? '');
      if (!phonePlans.has(id)) return { ok: false, message: 'Review the plan on the phone first.' };
      const r = await installer.install(id);
      ctx.audit.add(
        'action',
        `Phone pressed Install: ${r.ok ? 'done' : 'not done'} (${r.message.slice(0, 120)})`,
      );
      if (r.ok) phonePlans.delete(id);
      return { ok: r.ok, message: r.message };
    },
    cancelPlan: (planId) => {
      const id = String(planId ?? '');
      if (phonePlans.delete(id)) installer.cancel(id);
    },
    suggest: runFinder,
    search: async (gameKey, source, text) => {
      const game = (await src.games()).find((x) => x.key === String(gameKey ?? ''));
      const first = game?.sources.find((x) => x.searchable);
      const { g, s } = await sourceOf(gameKey, source || first?.source);
      return src.search(s, String(text ?? '').slice(0, 100), 'popular', 0, g.key);
    },
    compat: compatFor,
    download: async (gameKey, source, modId, fileId, modName) => {
      const { g, s } = await sourceOf(gameKey, source);
      const r = await downloads.start({
        gameKey: g.key,
        gameName: g.name,
        src: s,
        modId: String(modId ?? ''),
        fileId: String(fileId ?? ''),
        modName: String(modName ?? ''),
      });
      ctx.audit.add(
        'action',
        `Phone started a mod download: ${String(modName ?? '').slice(0, 80)}`,
      );
      return { ok: r.ok, message: r.message };
    },
    downloads: () =>
      downloads.all().map((d) => ({
        id: d.id,
        name: d.modName,
        file: d.fileName,
        game: d.gameName,
        state: d.state,
        got: d.got,
        total: d.total,
        message: d.message,
      })),
  };
  handle(IPC.installed.view, () => view());
  // "Check all my mods": read only. One game failing doesn't stop the rest.
  handle(IPC.installed.checkup, () => checkup());
  const checkup = async (): Promise<GameCheck[]> => {
    const out: GameCheck[] = [];
    const one = async (game: string, run: () => Promise<GameCheck | null>): Promise<void> => {
      try {
        const r = await run();
        if (r) out.push(r);
      } catch (e) {
        const why = e instanceof Error ? e.message : 'Something went wrong.';
        out.push({ game, checked: 'nothing', missed: why.slice(0, 200), issues: [] });
      }
    };
    for (const c of ctx.modChecks ?? []) await one(c.game, () => c.run());
    for (const p of minecraftMods().profiles())
      await one(`Minecraft (${p.name})`, async () => {
        const r = await minecraftMods().scan(p.id);
        return r.mods.length ? minecraftCheck(p.name, r) : null;
      });
    await one('Cyberpunk 2077', async () => {
      const cp = cyberpunkMods();
      if (!(await cp.findGame()) || !cp.list().length) return null;
      const launch = await cp.diagnose();
      const deps = await cp.dependencies();
      const order = await cp.loadOrder();
      return cyberpunkCheck({ launch, deps, moves: order.moves.length });
    });
    // Mods from Browse mods: ask each one's page again whether it still fits.
    const mine = installer.records().filter((r) => !r.off);
    if (mine.length)
      await one('Mods from Browse mods', async () => {
        const issues: CheckIssue[] = [];
        let unchecked = Math.max(0, mine.length - 40);
        for (const r of mine.slice(0, 40)) {
          try {
            issues.push(...compatIssues(r.name, await compatFor(r.gameKey, r.modSource, r.modId)));
          } catch {
            unchecked++;
          }
        }
        return {
          game: 'Mods from Browse mods',
          checked: 'each mod’s page: game version, what it needs and known clashes',
          ...(unchecked
            ? { missed: `${unchecked} mod${unchecked === 1 ? '' : 's'} couldn’t be looked up.` }
            : {}),
          tab: 'installed',
          issues: sortIssues(issues),
        };
      });
    return out;
  };
  handle(IPC.installed.checkUpdates, async () => {
    updates.clear();
    for (const r of installer.records()) {
      const u = await src.latestFor(r).catch(() => null);
      if (u) updates.set(r.id, u);
    }
    return view();
  });
  handle(IPC.installed.switchOff, (id) => installer.switchOff(String(id ?? '')));
  handle(IPC.installed.switchOn, (id) => installer.switchOn(String(id ?? '')));
  handle(IPC.installed.takeOut, (id) => installer.takeOut(String(id ?? '')));
  handle(IPC.installed.update, async (id) => {
    const r = installer.records().find((x) => x.id === String(id ?? ''));
    if (!r?.ref) return { ok: false, message: 'Alton can’t look that one up.' };
    const u = updates.get(r.id) ?? (await src.latestFor(r).catch(() => null));
    if (!u) return { ok: true, message: `${r.name} is up to date.` };
    const res = await downloads.start({
      gameKey: r.gameKey,
      gameName: r.gameName,
      src: { source: r.modSource as ModSourceId, ref: r.ref, searchable: true },
      modId: r.modId,
      fileId: u.fileId,
      modName: r.name,
    });
    return res.ok && res.id && downloads.get(res.id)?.state !== 'manual'
      ? {
          ok: true,
          message: `Downloading ${u.name}. When it’s done, press Install on it in Browse mods to see the plan.`,
        }
      : { ok: res.ok, message: res.message };
  });
  handle(IPC.installed.rdr2Remove, async (name) => {
    const t = ctx.modTools?.rdr2;
    if (!t?.remove)
      return { ok: false, message: 'Open Games › Red Dead mods once, then try again.' };
    return t.remove(String(name ?? ''));
  });

  handle(IPC.browse.showFile, (id) => {
    const p = downloads.get(String(id ?? ''))?.path;
    if (!p || !existsSync(p)) return { ok: false, message: 'That file isn’t there any more.' };
    shell.showItemInFolder(p);
    return { ok: true, message: 'Shown in its folder.' };
  });
  // Clean Mods (Stage J): the screen's own channels. Nothing is deleted; two confirmations.
  const clean = new CleanMods({
    home: app.getPath('userData'),
    game: (k) => {
      const g = ctx.library?.state().games.find((x) => x.key === k && x.status === 'installed');
      return g ? { key: g.key, name: g.name, dir: g.dir } : undefined;
    },
    recorded: (k) =>
      installer
        .records()
        .filter((r) => r.gameKey === k)
        .flatMap((r) => r.files.map((f) => join(r.root, f.path))),
    running: gameRunning,
  });
  handle(IPC.clean.games, () =>
    (ctx.library?.state().games ?? [])
      .filter((g) => g.status === 'installed' && g.dir)
      .map((g) => ({ key: g.key, name: g.name, dir: g.dir, supported: isCleanSupported(g.name) })),
  );
  handle(IPC.clean.scan, (k) => clean.scan(String(k ?? '')));
  handle(IPC.clean.prepare, (k, paths) => clean.prepare(String(k ?? ''), paths));
  handle(IPC.clean.quarantine, async (token, name) => {
    const r = await clean.quarantine(token, name);
    if (r.ok)
      ctx.audit.add(
        'action',
        `Clean Mods moved ${r.batch?.files.length ?? 0} file(s) of ${r.batch?.gameName ?? ''} to quarantine`,
      );
    return { ok: r.ok, message: r.message };
  });
  handle(IPC.clean.history, () => clean.history());
  handle(IPC.clean.restore, async (id) => {
    const r = await clean.restore(id);
    if (r.ok) ctx.audit.add('action', 'Clean Mods put a quarantine batch back');
    return r;
  });

  return src;
}
