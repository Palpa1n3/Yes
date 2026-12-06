# Alton (ARC) — quick handover

A short, stand-alone handover (current to **1.42.0, 30 Nov 2026**). The full history and per-feature
detail is in `HANDOVER.md`; read this first if you need to pick the work up fast.

## What it is

- **PC app** (Windows, the main thing): Electron + React 18 + TypeScript + Tailwind + Zustand. A voice/chat
  assistant called **Alton** (code, installer and data folder still say **ARC**). Claude via
  `@anthropic-ai/sdk`; local Whisper for speech; offline mock replies.
- **Phone app**: `phone/` (Vite) → built into `docs/` (GitHub Pages) and wrapped by **Capacitor** for Android
  (`android/`, Java plugins under `android/app/src/main/java/com/alton/phone/`). Talks to Claude directly
  (key kept on the phone) and to the PC over Tailscale.
- **Repo**: GitHub `Palpa1n3/Yes`, branch `main`. Pushing a `package.json` version bump to `main` makes
  GitHub Actions build the Windows installer (auto-update) and the Android APK.

## Picking up work

1. `npm install`, then read `HANDOVER.md` (long) and this file.
2. Every change: `npm run typecheck` · `npm run lint` · `npx vitest run` · `npx electron-vite build` ·
   `npm run build:phone` (writes `docs/`; then restore deleted old bundles with
   `git ls-files -d docs/assets | xargs -r git checkout --`) · `npx prettier --write <changed files>`.
3. Bump `package.json` version, `npm install --package-lock-only --ignore-scripts`, commit (end the message
   with the Co-Authored-By line), push to `main`. **The owner wants it pushed without asking once all checks
   pass.** Never push failing work.
4. Android Java only compiles on GitHub Actions (no local javac). After a push, check the "Build and
   release" run (jobs `release` and `android`) via the GitHub API.

## Where things are

- `src/shared/` pure logic + types (all tested in `tests/`). `src/shared/ipc.ts` is the typed IPC contract
  (`IPC`, InvokeMap/SendMap/EventMap, `ArcAPI`); preload exposes `window.arc`. New IPC group ⇒ add it to
  `tests/ipc.test.ts` and a mock in `tests/arcMock.ts`.
- `src/main/services/` services; `src/main/ipc/` wiring (`toolbox.ts` holds many handlers and Claude tools;
  tool definitions in `services/extra-tool-defs.ts`).
- `src/renderer/` UI. Sections (tabs) are registered in `components/tabs/registry.ts` + `stores/uiStore.ts`
  (`TAB_IDS`) + `App.tsx` (`VIEWS`) + `shared/arcCommands.ts` + `renderer/voice/arcActions.ts`.
  Since 0.71 there is **no tab row**: the top bar shows the current section (`SectionButton`) and
  **Settings › Sections** (`settings/SectionsTab.tsx`) lists them all; Ctrl+1–9 still jump.
- Settings pages: `components/settings/` (`SettingsPanel.tsx` `PAGES`, `SETTINGS_TABS` in uiStore).
- The PC's own data: `%APPDATA%\ARC\` (settings.json, encrypted keys `*.bin`, chats, logs\arc.log, and the
  mod tools' files listed below).

## Roadmap

**Safety gate:** six safety items in ROADMAP.md (shared desktop+mobile spending limits, intended vs
actual change checks for automated jobs, post-update health checks, tool/permission-level injection
protection, optional encrypted off-PC backups, resumption without repeating irreversible actions)
must be implemented and tested before Phase 3 or 4. PIN only, never biometrics.

`ROADMAP.md` holds the agreed plan to 1.0 (six phases; Phase 1 "Safety foundations" is under way)
with each item's status. Update it with every release that moves an item.

## Recent work (newest first)

- **1.54.1** compat: `find(…, loose)`; the self-check is strict (no containment, no
  `KnownMod.provides`), requirements are loose. `CLASH` skips negations ("doesn't conflict",
  "no longer incompatible"), stops at commas and "but", and `ABOUT_VERSIONS` drops "older
  versions of X". `WINDOWS_PART` requirements are "unknown". Profile named in the version
  finding. `nexusGame()` retries with the text after ": " (Skyrim SE). To do: name the owner of
  plan `replaces` files.

- **1.54.0** Compatibility (Stage I): pure `src/shared/compat.ts` `checkCompat()` (findings
  with `sure`: verified/evidence/likely/unknown and a source; verdicts incompatible/conflict/
  needs/installed/works/probably; headline as sure as its weakest step). IPC `browse.compat`
  (browse.ts) gathers `KnownMod`s: Alton records, Minecraft current profile (scan), else
  `ctx.knownMods` registered by toolbox (Cyberpunk/Vortex), skyrim (+SKSE), rdr2 (+LML,
  named loader files), sotf (+RedLoader). Modrinth details now carry `gameVersions`,
  `loaders`, `incompatible`; requirements carry `id`. UI: `Compat` in BrowseTab marks the
  file "for your game" and lists it first.

- **1.53.1** `Columns.tsx` (12 tabs): below the `hud` breakpoint the grid uses `auto-rows-max`
  (rows were squeezed to the container height and panels overlapped); `.hud-columns
  .hud-panel:has(.overflow-y-auto)` is capped at 75vh there (index.css) so long lists scroll inside.

- **1.53.0** Installed mods gains Cyberpunk and Minecraft (`InstalledGames.tsx`). Cyberpunk:
  `InstalledView.cyberpunk` built in `browse.ts` from `ctx.cyberpunk` (set in `toolbox.ts`:
  `list()`, `removed()`, `updates()`); buttons reuse `mods.update/remove/restore/check`.
  Minecraft: renderer-only via `minecraft.profiles/scan/checkUpdates/setEnabled/update`.
  A "Find a mod" box filters all lists; long lists page at 25 (`PAGE`), updates/off first.

- **1.52.1** Phone speed: `mountAvatar` mounts through an IntersectionObserver (off-screen
  canvases stop); `runAvatar` takes optional `maxFps`/`maxDpr` (phone 30/2, PC unchanged);
  weather canvas 30fps at ≤1.25 DPR; no `backdrop-filter` on header/tabs/fog/segments; chat
  `live()` redraw throttled to 100ms (cleared in `finally`). Shift alarms: `autoShiftAlarms`
  is single-flight and won't open the Alexa app within 90s of opening/resuming (`justOpened`).

- **1.52.0** Installed mods (Stage H3): tab `installed` (SEC.21, `InstalledTab.tsx`), IPC
  `installed:*` in `ipc/browse.ts`.
  - `ModInstaller.switchOff/switchOn/takeOut`: moves only files whose sha256 matches the record
    (changed ones are left and listed); folder route refuses unless the running check says
    "not running" (null = refuse). Off: `Alton disabled mods/off/<name>-<id8>` (Minecraft:
    `.jar.disabled`). Take out: `…/removed/<name>-<time>` (Minecraft: `_alton_backup/removed-<time>`).
  - Updates: `ModSources.latestFor` (Nexus newest main file, only for main/old installs;
    Modrinth newest version for the same loaders and versions), then `ModDownloads.start`.
    The install plan's `older` lists the old version's files the new one doesn't bring; install
    moves them to `replaced/<time>/older version` (not into `replaced`, so take out never
    restores the old version) and puts back game files only the old version needed.
    `addRecord` folds the old record in.
  - Red Dead: `ctx.modTools.rdr2.installed()/remove()`.

- **1.51.0** Install plans (Stage H2b): Install on a finished download → `ModInstallPlan`.
  - `shared/mod-install.ts`: routes `rdr2`/`sotf` (their own `prepare`/`install`, given via
    `ctx.modTools`), `minecraft` (profile `mcFit`: only a confirmed loader + version match
    counts), `vortex` (Skyrim, Cyberpunk: no changes, add in Vortex), `folder` (any other game:
    `planFolder` strips one wrapper folder, skips programs/scripts/odd paths/loose readmes;
    root = game folder only if the mod's top folders already exist there, else the owner
    picks a folder inside the game). `ModInstallRecord` per install in
    `userData/mod-installs.json` (paths + sha256, replaced → backup) for H3.
  - `services/mod-installer.ts` `ModInstaller`: plan → choose → install; refuses while a
    process runs from the game folder, Xbox-locked games, and paths outside the root;
    replaced files go to `Alton disabled mods/replaced/<time>` (Minecraft:
    `_alton_backup/<time>`); a failure moves added files to `failed-install` and puts
    replaced ones back.

- **1.50.0** Mod downloads (Stage H2a), in Browse mods. Nothing is installed.
  - `shared/mod-downloads.ts`: `ModDownload`, `DOWNLOAD_HOSTS`/`hostAllowed` (Modrinth
    `cdn.modrinth.com`; Nexus `*.nexusmods.com`/`*.nexus-cdn.com`), `retryable`, `retryAfter`,
    `safeFileName`, `nexusFilePage`, `steamItemPage` (`steam://url/CommunityFilePage/<id>`).
  - `services/mod-downloads.ts` `ModDownloads`: one at a time, 3 tries for network
    trouble/408/429/5xx (never for a bad hash, a 403 or a wrong host), a fresh Nexus
    `download_link.json` each try, final URL checked after redirects, hashed while streaming
    to `.part`. Modrinth: `/version/{id}` primary file, SHA-512. Nexus: Premium only (v1
    `users/validate`), MD5 from `files.json`, else `md5_search` must name that file; free or
    no key opens the file's Nexus page (state `manual`). Saved to
    `userData/mod-downloads/<game>/`, list in `downloads.json` (unfinished → failed on start).
  - IPC `browse.download/downloads/cancel/retry/forget/showFile/onDownloads`; the Nexus key
    is read in main only (`nexus-key.bin`).

- **1.49.1** Mod pictures: type taken from the first bytes (`imageType`; Steam sends
  `application/octet-stream`), own 120-entry cache, `content-length` checked first, and a
  redirect off `IMAGE_HOSTS` is refused. H2 downloads must check the final URL the same way.

- **1.49.0** Browse mods (Stage H1), Games › Browse mods (tab `browse`, SEC.20). Read-only.
  - `shared/mod-sources.ts`: `ModCard`/`ModDetails`/`BrowseResult`, `plainText` (HTML, BBCode
    and Markdown to plain text; untrusted), `isAnySourcePage` (only Nexus, Modrinth and
    Steam Community pages open), `IMAGE_HOSTS`, `pageUrl`, `workshopInstalled` (acf).
  - `services/mod-sources.ts` `ModSources`: Nexus public GraphQL v2 (no key; game by name
    `EQUALS`, word search is `nameStemmed`/`MATCHES` because `name`/`WILDCARD` only matches
    whole names; don't declare unused variables or Nexus refuses the query; requirement
    `url` is often empty, so it's built from `modId`), Modrinth v2, Steam
    `GetPublishedFileDetails` (no key; Workshop search needs a key, so it opens Steam).
    Cached 5 min, 250 ms between requests per site. `image()` returns small data: URLs from
    `IMAGE_HOSTS` only (the renderer CSP stays `img-src 'self' data: blob:`).
  - `ipc/browse.ts`: searches only a source Alton found for that game; `open` refuses other
    sites.

- **1.48.0** Game library (Stage G), Games › Game library (tab `library`, SEC.19; the orbit's
  Games moon opens it).
  - `shared/game-library.ts`: `FoundGame`/`LibraryGame`/`StoreScan`, `mergeLibrary` (moves →
    `movedFrom`, updates → `previousVersion`/`updatedAt`, gone from a store that was read →
    `uninstalled` for 30 days, unread store → left alone, manual → `missing` when the folder
    goes), parsers `gogGames` (DLC skipped by `dependsOn`), `launcherGames`/`launcherOf` (EA,
    Ubisoft, Battle.net, Rockstar from Windows uninstall entries), `parseGamingRoot` (Xbox
    `.GamingRoot`: "RGBX" + 4 bytes + UTF-16 folder), `parseMsGameConfig`, `modTabFor`,
    `storeNote`.
  - `services/game-library.ts` `GameLibrary`: injected fs/registry, one scan at a time, saved
    to `userData/game-library.json`; `addManual`, `remove` (manual or uninstalled only),
    `folderOf`.
  - `ipc/library.ts`: registry is read by PowerShell (`regScript`, `-EncodedCommand`) as UTF-8
    JSON (`parseRegJson`); reg.exe mangled "™". Scans 20 s after start-up. Adds the `games`
    search source (opens the game's mods tab, else the library). `ctx.library` is used by
    `list_installed_games`.
  - Steam: `buildid` is the version; library folders are de-duplicated ignoring case.

- **1.47.0** Search everything (Stage F).
  - `shared/search.ts`: the one scorer (`matchScore`/`search`, moved from
    `renderer/lib/navigation.ts`, which re-exports them), `DataHit` (kind, label, hint,
    keywords, `open: { tab, ref }`), `textHit`, `cleanQuery`, `forPhone` (drops keywords).
  - `services/search-index.ts` `SearchIndex`: sources added by name with a TTL (0 = fresh;
    folder-scanning ones 60 s), one look at a time per source, a failing source gives its last
    items. On `ctx.search`, made first thing in `registerIpc`.
  - `ipc/search.ts`: `notesSource`, `chatsSource` (titles only), `workSource`, `gamesSource`,
    `modsSource`, `PHONE_KINDS`, `registerSearchIpc` (`search:query`). The RDR2, Skyrim and SotF
    registers and `assistant.ts` (games) add their own; Cyberpunk is added in `index.ts`.
    Minecraft isn't (it reads every jar).
  - Phone: `GET /api/search?q=` (400 when empty; `forPhone` only). `phone/src/search.ts`
    (`phoneEntries`, `pcEntries`, `mergeHits`, `renderHits`) feeds `#setData` under the More
    search box; PC results are dropped on any error (older PCs).
  - Ctrl+K: data results are debounced 150 ms and only the newest answer is used.

- **1.46.0** Phone code split (no visible change). `phone/src/main.ts` went from about 8,800 to
  7,200 lines.
  - Shared pieces: `dom.ts` (`$`, `el`, `toast`, `uid`, `android`, `cleanTitle`), `state.ts`
    (`S`, `DEFAULTS`, `KEY`, `ls`; only `main.ts` replaces `S`, through `setState()`), and `app.ts`.
  - `app.ts` holds hooks (`app.save`, `app.setView`, `app.send`, `app.conn`, `app.renderMsgs`…)
    that `main.ts` fills in with `Object.assign(app, {...})` just before its wiring. Screens call
    `app.x()` and never import `main.ts`. Calling a hook before then throws "hasn't started yet".
  - Screens moved out: `money.ts`, `remote.ts`, `backup.ts`, `camera.ts`, `contacts.ts`,
    `health.ts`, `opentrades.ts`, `project.ts`, `reminders.ts`, `routes.ts`, `sleep.ts`,
    `smarthome.ts` (plus `work.ts` from 1.45.0).
  - Still in `main.ts` (too tangled to move safely): Home/orbit start-up, phone powers, App lock
    (`hiddenAt` is reassigned), share, driving mode, weather effects, notifications, Snapchat
    friends, at work, spending, the Shifts tab and updates. Move one at a time; a module can't
    reassign another module's `let`, so give it a setter.

- **1.45.0** Phone, Alton's work:
  - On the PC: `workCommands(ctx, from)` in `ipc/work.ts` is shared by the PC screen and the
    phone's `/api/work`, `/api/work/add`, `/api/work/task` and `/api/work/project`. The phone
    only gets pause / resume / cancel.
  - `phoneWork()` in `shared/work.ts` shapes it.
  - On the phone: the card is in `phone/src/work.ts`, the first piece split out of `main.ts`.
    It renders as `renderAltonWork`, because `main.ts` already has a `renderWork`
    (shifts/at work).

- **1.44.0** Sons of the Forest lists: `services/sotf-installer.ts` (find, choose, checkUpdates,
  start, installAll, prepare, install) and `planSotfInstall` in `shared/sotf.ts`.
  - By hand: open the page, then pick up the next new archive in Downloads.
  - Backups go to `userData/sotf-backups`; the record is `sotf-installed.json`.
  - Fixed `parseModList`: a name line followed by a named link line no longer gets dropped.

- **1.43.0** Sons of the Forest (RedLoader):
  - `shared/sotf.ts` parses mod manifests and `_RedLoader/Latest.log`, and finds missing
    dependencies; `services/sotf-mods.ts`; `ipc/sotf.ts`; `tabs/SotfTab.tsx`; the `game_mods`
    tool takes `sotf`.
  - Switching off moves `Mods/<id>.dll` and `Mods/<id>/` to `Alton switched-off mods/` (game
    closed, never overwriting, undone if half fails).

- **1.42.2** Phone PIN:
  - The ✓ key is gone. `pinKey` auto-checks: with a known `pinLen` it checks at that length;
    otherwise it checks quietly from 4 digits and only shows "wrong" at 8.
  - Keys respond on `pointerdown` (`.pressed` and `buzz` via `navigator.vibrate`); dots use
    `pin-pop`; the lock fades out with `.lock.unlocking`.
- **1.42.1** Skyrim:
  - The staging path is read from `Data/vortex.deployment.json`'s `stagingPath`; Vortex moves
    it to the game's drive on hardlink deploy, and the owner's is `D:\Vortex Mods\skyrimse`.
  - The SKSE version drops Windows' leading "0.".
  - The "Your mods and what they do" section moves above the list box.
  - New read-only chat tool `game_mods` (skyrim | rdr2), via `skyrimTool` / `rdr2Tool` set in
    `ipc/skyrim.ts` and `ipc/rdr2.ts`.
- **1.42.0** PIN number pad (`#pinPad`, `pinKey`, `S.pinLen` auto-unlock, learned on the first unlock for older PINs); orbit avatar (`#orbitAvatar` via `mountAvatar`, `stopOrbit`); mod descriptions (`nexusDescribe` batches aliased GraphQL `mod()` queries, 20 per request, one-by-one fallback; `skyrim.describe` keyed by Vortex folder, `rdr2.describe` by mod id via sure name matches; 1-day cache). Stage E part 2, goals two-way:
  - `shared/goal-ops.ts`: `cleanGoalOp` and `applyGoalOps`.
  - Phone: `S.goalOps` is queued and sent as `goalOps` in `/api/import` (like `listOps`). The
    PC's goals are merged with pending ops, and Lists › Goals has −, +, ✓ and Add.
  - PC (`remote-api.ts`): `addGoal` / `goalProgress`, returning `goals` in the import result.
  - Tests: `goal-ops`, `phoneApi`.
- **1.41.0** Phase 7 stage E part 1 (phone):
  - `#homeView` is the orbit: `renderHome` builds the moons and moments (next shift, payday,
    reminder) and is the default view.
  - The bar is now `home/chat/life/pc/set`; `life` maps to `lifeView` (today, work or people)
    with `#lifeStrip` and swipe. The ping moved to the Life button.
  - CSS is in the phone's style block ("Stage E").
  - Next: E2 (goals two-way, Alton's work on the phone), then E3 (split main.ts).
- **1.40.0** Skyrim SE mods (owner's request), with Vortex doing the installing:
  - `shared/skyrim.ts`: `parseVortexFolder` (3 name styles), `activeFromPluginsTxt`,
    `addressLibraryFor`, `parseCrashLog`, `skyrimIssues`.
  - `services/skyrim-mods.ts`:
    - Reads status from the Vortex staging folder `%APPDATA%/Vortex/skyrimse/mods`, Data,
      plugins.txt, the skse64 loader and the crash logs in Documents.
    - `play` runs skse64_loader on the owner's press. `getSkse` fetches Nexus 30379: Premium
      downloads it and runs `Vortex --install-archive`; free accounts get the page opened.
    - The list, choose, start and updates functions are like RDR2's; it waits for the Vortex
      staging folder to show the mod.
  - `services/nexus-graphql.ts` holds the shared GraphQL search (Skyrim gameId 1704).
  - UI: `tabs/SkyrimTab.tsx`, reusing `Rdr2List` (now game-generic via `api`).
- **1.39.1** RDR2: `gameReady(needWrite)`, so only install and remove need a writable folder.
  The UI's `blocked` reason and `ensureWritable` (confirm plus `allowWrites`) replace the silent
  `locked` greying. Tests: `tests/rdr2-list-ui.test.tsx`.
- **1.39.0** RDR2 lists and updates:
  - `parseModList` handles the owner's format (names plus next-line links, headings, "or"
    groups, by-hand hosts, duplicates).
  - `services/rdr2-batch.ts` (find, choose, start, cancel, installAll, checkUpdates):
    - Nexus look-up by id uses GraphQL v2 `mod(gameId: 3024, modId)`; name search uses `mods`
      WILDCARD.
    - GitHub uses releases/latest, with sha256 digests checked.
  - "Already have" checks Alton's records (modId/repo/version) plus name matches against the
    game's asi/lml mods; previews whose files are identical are skipped.
  - Write check plus `allowWrites` (an elevated icacls grant to the user's SID, OI/CI Modify,
    on the game folder only) fixes Rockstar's admin-only folder.
  - Tests: rdr2-modlist, rdr2-batch, and rdr2-mods (permissions).
- **1.38.0** Script Hook RDR2 from dev-c.com (the owner allowed this host for this file only):
  - **Shared:** `parseScriptHookPage`, `compareVersions` and `trimScriptHookPlan` in
    `shared/rdr2-install.ts`.
  - **Installer:** `scriptHookInfo` (file version via PowerShell FileVersionInfo) and
    `getScriptHook` (browser headers plus Referer, host checked, zip magic, 10 MB cap,
    ScriptHookRDR2.dll required), followed by the normal preview and install.
  - **UI:** a line in `Rdr2Setup`.
- **1.37.0** RDR2 mod setup:
  - `shared/rdr2-install.ts`: `planInstall` (layouts: own lml folder, install.xml, stream or
    replace, asi/loader root; skips runnable files; .rpf/FOMOD/unknown are handed back),
    `setupHints`, `nexusModId`.
  - `services/rdr2-installer.ts`:
    - Gets the archive from Nexus (Premium download_link, else opens the page), the newest
      download, or a file.
    - Unpacks with System32 `tar.exe` into `userData/rdr2-staging`, walking files without
      symlinks and with size limits, and checks the MD5 against Nexus `md5_search`.
    - Previews, then installs with `COPYFILE_EXCL`; anything replaced is moved to "Alton
      disabled mods/replaced" first, and a failure is undone.
    - Records installs in `rdr2-installed.json`; removal moves files to "removed".
  - Channels: `rdr2.fromNexus/fromDownloads/pickFile/install/cancel/installed/remove/progress`.
  - UI: `tabs/Rdr2Setup.tsx`.
- **1.36.0** RDR2 mods (owner's request): `shared/rdr2.ts` (classifyRoot, parseInstallXml,
  summarise incl. LML as version.dll + lml folder, onlineMoves, rdr2Warnings),
  `services/rdr2-mods.ts` (status, toggle by move, readyForOnline with a manifest, modsBackOn;
  game must be closed; never deletes or overwrites), `ipc/rdr2.ts` (finds Steam 1174180, Epic,
  the Rockstar registry, or `settings.rdr2Dir`), `tabs/Rdr2Tab.tsx` (tab `rdr2` in Games).
  Tests: tests/main/rdr2-mods.test.ts. Nexus downloads for RDR2 come with stage H.
- **1.35.0** Phase 7 Stage D2b: Life screen (`tabs/LifeTab.tsx`, tab id `life`, Life group
  `['life','notes']`, orbit Life moon). IPC `life.state/save/remove/addShift`
  (`main/ipc/life.ts`), with edits checked by `shared/life-edit.ts` (cleanItem, editRecords with
  rename handling, removeRecord, shiftFrom) and stored as sync v2 records in `ctx.life`, so the
  phone takes them. Shifts go via `ctx.shifts.merge` (add only). Goals two-way moves to stage E
  (needs the phone side). Check script: scratchpad life-pc2phone.mjs.
- **1.34.3** Orbit top decluttered (owner): one header row. Inside sections `lead` = small core
  - `GroupsNav`, with `PagesNav` under it. `ThemeButton` popover replaces the swatch row; the
    weather chip is dropped from the strip; the clock shows the date on hover.
- **1.34.2** Orbit Today redone as `orbit/TodayGlance.tsx` (owner: too busy, looked like a form;
  picked "few big things"): next shift/event, timers, weather, music; `TodayOrbit` panels behind
  "All panels".
- **1.34.1** Orbit: the big side core inside sections replaced by a small core button at the
  start of the strip (owner disliked "Alton on the side"); subtitles above the dock; halos on
  the strip.
- **1.34.0** Phase 7 Stage X done: the owner picked the "Mix" layout (LAYOUT-OPTIONS.md).
  `components/orbit/OrbitShell.tsx` is the default shell (`navStyle: 'orbit'`; `layoutVersion: 2`
  moves older settings to it once; Sidebar and Classic stay). It follows `useUiStore.tab`;
  'overview' is the orbit, and Home's panels live on as `TodayOrbit` (OverviewTab.tsx, unboxed
  by `.orbit-today` in index.css). Tests: tests/orbit.test.tsx. The layout lab prototypes were
  removed. Next: D2b (Life screens) in this style, then E (phone).
- **1.33.0** Phase 7 Stage D2a (sync v2): `shared/life-sync.ts` (records, detectChanges,
  mergeRecords, applyRecords), PC `LifeStore` (`ctx.life`, life.json) on `/api/import` and
  `/api/sync`, phone `lifeData()`/`takeLife()`, tool `life_info`. Stage X (design exploration,
  owner's request) comes next, before D2b/E. E2E test script: scratchpad life-e2e.mjs.
- **1.32.0** Phase 7 Stage D1: Alton's work screen (`WorkTab`, tab id `agents`), `ipc/work.ts`
  over `ctx.work` (the toolbox's BackgroundTasks/Projects), `shared/work.ts`. Progress checklist
  for the owner: **EXPANSION-CHECKLIST.md** (tick it and send it after every stage). Next: D2.
- **1.31.0** Phase 7 Stage C (PC shell): `lib/navigation.ts` (NAV_GROUPS, SETTINGS_GROUPS, search
  scoring), `Sidebar` (auto icons-only < 1360 px), `CommandPalette` (Ctrl+K), `QuickActions` on
  Home, `navStyle`/`sidebarCollapsed` settings, `settingsQuery` in uiStore, Ctrl+number moved
  to TopBar. Next: D1 (Alton's work).
- **1.30.0** Phase 7 Stage B (design system): `shared/design-tokens.ts` (palettes moved from
  renderer, `lightVariant`, `themeColors`, `contrast`, scales), `themeMode` setting, phone
  `applyPalette()` (full palette, `look.mode`), kit in `components/ui` (Button, askConfirm/
  ConfirmHost with typeToConfirm, States, controls moved). Plan and stage reports:
  EXPANSION-PLAN.md. Next: Stage C (PC shell).
- **1.29.0** LED counting helper (`LedCounter`, `lights.count` start/state/stop/set/save/cancel,
  keep paused while counting, `setAllLeds`). Real board now: zones "Addressable RGB Header 1–3"
  (max 500), plus a Razer DeathAdder (two entries) in OpenRGB.
- **1.28.2** `setColor` always uses a Static mode with a colour slot when the device has one
  (per-LED only otherwise); zone-size UI removed, keep no longer re-applies `lightsZoneSizes`
  (`applyZoneSizes`/IPC kept, unused by the UI).
- **1.28.1** Lights diagnosed and fixed: unsized addressable headers (Static-mode colour,
  `resizeZone` + `lightsZoneSizes`), black effect colours (`setModeColor`), read-back
  (`notTaken`), takeover verification and "unknown" original start mode. Real board: 4 zones
  (Mainboard 2 LEDs, Addressable 1–3 at 0, max 120). ASUS LightingService was uninstalled by
  the owner on 29 Nov.
- **1.28.0** Roadmap complete. Engine Room (`hardware` tab, `pc_performance`, GPU limit via
  `runElevated('& nvidia-smi -pl N')`, clamped min..default). `LogDedupe` on console-message.
  `session-end` also `bootGuard().markOk()`. 6.5 soak passed (40 min, ~2,800 calls, no growth). All of Phase 6 done.
- **1.27.0** Phase 6.6 and 6.7 done, Tasks fixes, pay rule. win-processes SCRIPT fills CPU
  from WMI, adds session (`s`) and title (`t`); `groupTasks` kinds app/background/service/windows,
  `isHelperOf` grouping, ApplicationFrameHost → window title. `payPeriod(payday, cycle, lag,
payWeekOff)`; phone `S.payWeekOff` (default true). `safe-json.ts` for six stores + start-up
  notice. `proseName`/`an()`. Timers: `if (this.timer) clearInterval` before each start. 6.5
  soak test (scratchpad soak.mjs) was running; hardware page still queued.
- **1.26.2** Phase 6.4 done (security audit). `shared/ipc-trust.ts` `trustedSenderUrl`:
  `handle()`/`on()` reject senders that aren't the built renderer file (or the dev server
  when not packaged); desk.ts setWallpaper/action too. `riskyTool('pc_lights')` for
  priority/hand_back. Test-copy sweep: 35/35. Next: 6.5 long-duration reliability.
- **1.26.1** Phase 6.3 done (performance). `WhisperService`: `transcribeQuick` (base, `lean` =
  `session_options.enableCpuMemArena: false`, used for the wake word's first listen via
  `voice.transcribe(audio, false, true)`), chosen model only for speech meant for Alton
  (`accurate()` in useWakeWord), `IDLE_RELEASE_MS` 10 min release with `dispose`, quiet reload,
  old model disposed on switch. Measured: medium 5.8 GB once used, base lean 0.44 GB. Next: 6.4
  security auditing (queued owner requests: Task Manager, hardware page).
- **1.26.0** Lights tab + priority (owner's request). Cause of "lights don't work": ASUS
  LightingService + AacAmbientLighting.exe re-apply their lighting. `ipc/lights.ts` owns the one
  PcLights (also behind the pc_lights tool, via `ctx.lights`), remembers `lightsLast`, re-applies
  after start-up (20 s) and resume (8 s), and every 60 s with `lightsPriority`.
  `services/light-priority.ts`: `runElevated` (fixed script, UAC prompt is the approval),
  take/giveBack, saved start mode `lightsAsusStart`. Never touches fan control or
  ArmouryCrate.Service. Queued from the owner (via another session): Task Manager missing apps; own hardware page.
- **1.25.3** Phase 6.2 done (desktop/mobile sync testing). Test-copy-only switches in
  ipc/remote.ts, ignored when `app.isPackaged`: `ALTON_REMOTE_PORT` (`linkPort()`, also used
  for the shown addresses) and `ALTON_TEST_PHONE_ORIGIN` (an http://127.0.0.1 origin allowed
  by CORS). The test phone is docs/ served by the scratchpad serve.mjs, which also lets the
  address check accept http://127.0.0.1:47616. Phone fixes: `renderSpend()` after a sync;
  Enter adds in the list and note boxes. Next: 6.3 performance optimisation.
- **1.25.2** Phase 6.1 done (integration testing in the test copy, with Claude). Fixes: openrgb
  `parseController` keeps vendor/description (name fallback), `modeColors`, `zonesUnsized`;
  `setColor` returns 'leds' | 'static' | false (Static-mode colour for 0-LED devices);
  `finalText` (verify-result.ts) keeps only text after the last web tool; second-look failures
  are logged; reviewer lists only problems; `noteTitle` (specialists.ts). Test helpers live in
  the scratchpad (cdp.mjs, ask.mjs, deny.mjs). Next: 6.2 desktop/mobile sync testing.
- **1.25.1** Phase 6 started: test copy = `electron . --user-data-dir=<dir>
--remote-debugging-port=9223` (isolated; own single-instance lock), driven via CDP
  (scratchpad cdp.mjs: eval / shot). Fixes: initiative Field `stacked`; health check uses
  `safeStorage.isAsyncEncryptionAvailable()`.
- **1.25.0** Phase 5.7 follow-ups (Phase 5 done): shared/personal-touch.ts (`eventDay`, `followUps`,
  `personalNote`, `BREAK_MS`); assistant.ts `personalFor()` adds the note to the brief after a 6 h
  gap, followed-up.json remembers what was asked. Next: Phase 6 final stability.
- **1.24.0** Phase 5.6 initiative levels: shared/initiative.ts `InitiativeLevel`, `INITIATIVE_LEVELS`,
  `levelAllows`, `minGapFor`, `cooldownFor`, `initiativeLevel(settings)`; setting `initiativeLevel`
  (1–3, with `initiative` false = off); Initiative engine `level` dep; OtherTabs segmented control.
  Next: 5.7 personalised interactions (the last Phase 5 item).
- **1.23.0** Phase 5.5 disagreement: `shared/disagree.ts` (`DISAGREE_RULE` in buildSystemPrompt,
  `decisionNote` in messageBrief and the phone's per-message text). Next: 5.6 configurable
  initiative levels.
- **1.22.0** Phase 5.4 pauses: `pauseAfter(part, speed)` in shared/voice.ts; FishSpeaker waits it
  between clips and checks `gen` before shifting the queue (race fix); useSpeechOutput
  `styleFor(text, forFish)` leaves whisper out for Fish (its gain node does it). Tests:
  tests/fish-speaker.test.ts (fake AudioContext). Next: 5.5 constructive disagreement.
- **1.21.0** Phase 5.3 voice expression: `shared/voice-style.ts` (`voiceStyle`, `fishProsody`);
  renderer useSpeechOutput `styleFor()` (reply tone + the user's last message mood) → Windows
  voice `opts.style` and FishSpeaker `speak(text, prosody)`; `fishRequest(..., prosody)` adds
  `prosody` only when not normal; IPC voice.speak takes prosody. Next: 5.4 natural pauses.
- **1.20.1** Fix: phone `S.personality` can be null (humourNote falls back to 1). 1.20.0 was
  pushed with that phone typecheck error because the release command didn't stop on it: release
  commands now stop on any failing check before committing.
- **1.20.0** Phase 5.2 humour: `shared/humour.ts` (`readMood`, `humourFor`, `humourNote`);
  `messageBrief({humour: {base, hour}})` (assistant.ts passes the personality's humour); phone
  `ask()` adds `humourNote` to its per-message system text. Next: 5.3 dynamic voice expression.
- **1.19.0** Phase 5.1 personality everywhere: `buildSystemPrompt` adds the same-personality
  line; `voiceLine(p, userName)` in shared/personalities.ts; AgentRunner `voice` dep appended to its
  system prompt (ipc/agent.ts supplies it). Next: 5.2 context-sensitive humour.
- **1.18.0** Phase 4.8 prioritisation (Phase 4 done): shared/bg-tasks.ts `guessPriority`,
  `priorityScore`, `heldBack` (`HOLD_LOW_AT_PCT`=80), `nextToStart(tasks, max, now, budgetPct)`;
  `BgTask.priority`; `BackgroundTasks.prioritise` + `budgetPct` dep (toolbox: month ÷ limit);
  `manage_background_task` "prioritise". Next: Phase 5 personality refinement.
- **1.17.0** Phase 4.7 specialists: `shared/specialists.ts` (`SPECIALISTS`, `pickSpecialist`);
  `BgTask.specialist`; `BackgroundTasks.add(goal, kind, projectId, specialist)`; toolbox
  `researchWork(topic, p, sp)` (no tools for the writer, omitted from the request when empty);
  `start_background_research` takes `specialist`. Next: 4.8 task prioritisation, the last
  Phase 4 item.
- **1.16.0** Phase 4.6 workflows: `shared/workflows.ts` (`fromAgent`, `fromResearch`,
  `addWorkflow`, `similarWorkflows`, `agentHints`, `researchHint`), `services/workflows.ts` on
  `ctx.workflows`; AgentRunner `hintsFor` + `succeeded()`; ipc/agent.ts records once per task;
  toolbox research hint + record; tool `learned_workflows`. NB the real-git self-change test failed
  once under full load (passed 5 reruns): watch it. Next: 4.7 specialised agents.
- **1.15.0** Phase 4.5 result verification: `shared/verify-result.ts` (`ruleChecks`, `reviewPrompt`,
  `parseReview`, `rulesOnly`, `checkHeader`); toolbox.ts `researchWork` runs the Haiku second
  look before saving the note; `TaskProgress.checked` → `BgTask.check`. Next: 4.6 learning from
  successful workflows.
- **1.14.0** Phase 4.4 recovery: `recoverTask` / `MAX_RECOVERIES`=2 / `BgTask.recoveries` in
  shared/bg-tasks.ts; the BackgroundTasks constructor requeues tasks left running; toolbox.ts
  calls `bg.pump()` 90 s after start and audits `bg.recovered()`. Next: 4.5 automatic result
  verification.
- **1.13.0** Phase 4.3 projects: `shared/projects.ts` (`newProject`, `projectAction`, `runBrief`,
  `recordRun`, `describeProject`), `services/projects.ts` `Projects` (projects.json, `tick` every
  10 min from toolbox.ts, `taskFinished` from the bg onFinished), `BgTask.projectId`; tool
  `background_project`. Next: 4.4 task recovery across restarts (bg tasks cut off by closing are
  still only marked as stopped).
- **1.12.0** Phase 4.2: `BackgroundTasks` pause/resume/edit/cancel + `tool()`; progress per task
  in bg-task-state/<id>.json (`checkpoint`, `saved`); `findTask` in shared/bg-tasks.ts; research
  work resumes from `{msgs, text, round}`; tool `manage_background_task`. Next: 4.3 projects
  spanning several days.
- **1.11.0** Phase 4.1 (owner's go-ahead 28 Nov): `shared/bg-tasks.ts` (`BgTask`, `MAX_RUNNING`=3,
  `nextToStart`, `pruneTasks`, `describeTasks`), `services/bg-tasks.ts` `BackgroundTasks`
  (bg-tasks.json, `add`/`pump`/`run`, `TaskProgress.step/signal`); toolbox.ts `researchWork` runs
  through it. self-change tests now have a 60 s limit (real git under load). Next: 4.2 pause,
  resume, edit and cancel.
- **1.10.0** Phase 3.9 performance (Phase 3 done): `shared/perf.ts` (`addSample`, `summarise`,
  `compareVersions`, `slowdownText`), `services/perf-tracker.ts` on `ctx.perf` (index.ts: startup
  on first did-finish-load, memory/CPU every 15 min, slowdown → errors log); assistant.ts times
  plain Claude replies; RegressionWatch `lastChecks()`; tool `alton_performance`. Phase 4 waits
  for the owner's go-ahead (as Phase 3 did).
- **1.9.0** Phase 3.8 docs: `shared/auto-docs.ts` (`purposeOf`, `renderCodebaseDoc`,
  `renderToolsDoc`, `docStale`); tool `update_docs` (assistant.ts; `TOOLS` now exported from
  anthropic-provider); CODEBASE.md + TOOLS.md generated and in .prettierignore. Regenerate them
  when releasing (the tool does it through the sandbox). Next: 3.9 performance benchmarking,
  the last Phase 3 item.
- **1.8.0** Phase 3.7 roadmap: `shared/dev-roadmap.ts` (`parseRoadmap`, `roadmapStatus`,
  `wishesVsPlan`); tool `alton_roadmap` in assistant.ts reads ROADMAP.md from projectDir or
  sourceDir (NB `shared/roadmap.ts` is the older seed list for the Notes wish-list). Next: 3.8
  automatic documentation, 3.9 benchmarking.
- **1.7.0** Phase 3.6 approval-based changes: `services/self-change.ts` (`apply` / `push` /
  `revert`, `SELF_CHANGE_PREFIX`); DevSandbox `ready()`, `patch()` (newline-terminated),
  `nameStatus()`, `changedAt` / `lastResult`; tool `apply_self_change` (assistant.ts); tool-guard
  marks it risky. Next: 3.7 roadmap management, 3.8 automatic documentation, 3.9 benchmarking.
- **1.6.0** Phase 3.5 regression testing: `shared/regression.ts` (`parseVitestJson`,
  `compareRuns`, `describeRun`, `newAgainstBaseline`), `services/regression.ts`
  `RegressionWatch` (regression.json; own sandbox root dev-sandbox-selftest); DevSandbox
  `check({all})` returns `tests` + `commit` (vitest JSON to <root>/last-tests.json), approval
  only when files changed; tool `self_test`; assistant.ts runs it every 30 min when due and idle
  ≥ 10 min (powerMonitor). Next: 3.6 approval-based code modifications.
- **1.5.0** Phase 3.4 sandbox: `services/dev-sandbox.ts` `DevSandbox` (start = git clone
  --local --no-hardlinks into userData/dev-sandbox + node_modules junction; read/edit/write/delete
  via `blockedPath`; check = `SANDBOX_CHECKS` through cmd.exe, approval once per copy; diff;
  discard unlinks the junction first and refuses to delete if it can't), `shared/sandbox-rules.ts`;
  tool `dev_sandbox` (assistant.ts; discarded on quit); tool-guard: `check` is risky after outside
  content. Next: 3.5 automated regression testing, then 3.6 approval-based modifications.
- **1.4.0** Phase 3.3 improvement proposals: `shared/proposals.ts` (`propose`, `ideaId`,
  `sortProposals`), `services/proposals.ts` `ProposalStore` (proposals.json, weekly `due()`),
  tool `improvement_ideas`; assistant.ts `selfDiagnosis()` / `codeFacts()` shared with
  diagnose_alton. TODO detection now needs a real comment ("// TODO:"). Next: 3.4 sandboxed
  development and testing.
- **1.3.0** PC lights (owner request): `services/openrgb.ts` (`OpenRgbClient`: protocol 3,
  packets 0/1/40/50/150/152/1050/1100/1101; `parseController` keeps raw modes for UPDATE_MODE;
  `PcLights.tool`), `shared/lights.ts`; extra tool `pc_lights` registered in ipc/toolbox.ts
  (rival lighting apps via tasklist). Next: Phase 3.3 improvement proposals.
- **1.2.0** Phase 3.2 code analysis: `shared/code-map.ts` (`buildCodeMap`, `resolveImport`,
  `dependents`, `testsFor`, `findSymbol`, `overview`); `SourceReader.codeMap()/analyze()`; extra
  tool `analyze_arc_code` (overview / symbol / file). Next: 3.3 improvement proposals.
- **1.1.0** Phase 3.1 self-diagnosis: `shared/self-diagnosis.ts` (`parseLogLine`, `signature`,
  `groupErrors`, `diagnose`); `ErrorLog.history()`; `BootRecord.since`; extra tool
  `diagnose_alton` (assistant.ts). Phase 3 versions are 1.x. Next: 3.2 source code analysis.
- **1.0.0** Gate 6 (gate complete): shared/agent.ts `IrreversibleStep`, `priorStep`,
  `SavedAgentTask.irreversible`, `resumeTask` lists them; agent-runner `started()` / `finished()` /
  `settle()`, `opts.prior`, confirm_action refuses done repeats, `guardButton` returns the label
  and always asks for a button pressed before; ipc/agent.ts `savedTask.steps()` writes
  agent-task.json immediately (`onIrreversible`), resume passes `prior`. Phase 3 waits for the
  owner's go-ahead after they've checked the gate items in the app.
- **0.99.5** Gate 5, encrypted offsite backups: services/offsite-backup.ts (`seal`/`open`
  AES-256-GCM "ALTB1", `bundle`/`unbundle` with SHA-256 + BACKUP_ITEMS-only paths, `wrapKey`
  scrypt N=2^15, `OffsiteBackup.run/newCode/restore/list`); ipc/offsite.ts (IPC.offsite.*,
  daily at +3 min and every 4 h); setting `offsiteFolder`; UI `OffsiteSection` in PrivacyTab.
  Next: gate 6 (safe task resumption), then 1.0.0.
- **0.99.4** Gate 4, tool-level injection guard: `shared/tool-guard.ts` (`UNTRUSTED_TOOLS`,
  `riskyTool`, `OutsideContent` with OUTSIDE_TURNS=3, `outsideApproval`, `clickTarget`,
  `riskyButton`). anthropic-provider: `outside.newTurn()` per send, `saw()` for each tool use and
  server_tool_use, risky → `deps.approve` (assistant.ts: `ctx.askApproval`) before running;
  intent chunks carry `approved` (conversationStore skips its own confirm). agent-runner
  `guardButton()` before clicks and Enter/Space; WinInput `labelAt`/`focused` (UIA in the same
  PowerShell, `parseUi`). Next: gate 5 (encrypted backups elsewhere).
- **0.99.3** Gate 3, health checks: index.ts `startHealthCheck()` at the 60 s mark (replaces the
  plain markOk) → `runHealthChecks` (services/health-check.ts; KEY_CHANNELS, SECRET_FILES) →
  `healthVerdict`; ok → markOk, else `healthFailed` (clean quit no longer marks ok), notice +
  audit, and `rollBackNow` → `rollBack`. BootRecord `health`, `BootGuard.recordHealth`.
  `ctx.phoneLink` set in ipc/remote.ts. NB `src/shared/health.ts` is the older PC-temperature
  alerts, not this. Next: gate 4 (tool-level prompt-injection protection).
- **0.99.2** Gate 2, intended vs actual: `shared/intended.ts`; project-update.ts: `git status
--porcelain` must be clean, `plannedChanges(root, projectDir)` before robocopy, `git diff
--cached --name-status` after add, compared non-strictly; a mismatch runs `git reset -q` and
  returns ok:false. notes-store `tidyMemories()` returns `stopped` (over a third, or a mismatch;
  restores); assistant.ts audits + notifies. Next: gate 3 (post-update health checks).
- **0.99.1** Gate 1, shared spending: `SyncToPc.usage` (phone DayUsage[], last 40 days, sent when
  changed) → `/api/import` → `UsageTracker.setPhoneDays` (validated, stored in usage-phone.json,
  replace-not-add; `summary()`/`blocked()` use `withPhoneDays`). `/api/sync` sends
  `budget: ctx.usage.shared()`; the phone stores `S.sharedBudget` and `spendNow()` = `sharedMonth()`
  plus the PC's limit/action; `ask()` checks `budgetBlock` first. Versions 0.99.x for gate items;
  1.0.0 when the gate is done. Next: gate 2 (intended vs actual changes).
- **0.99** Phase 2 done. `shared/brain.ts` `messageBrief` (model pick + check-first note + facts about
  mentioned entities); anthropic-provider `deps.brief` (replaces `pickModel`; without it, model() and
  `checkFirstNote`); ipc/assistant.ts supplies it with the knowledge graph. Next: the safety gate
  (ROADMAP.md), starting with shared desktop+mobile spending limits.
- **0.98** Predictive: `shared/initiative.ts` `usualNow(opens, now)` + `usualAppRule` (kind 'usual',
  3 h cooldown, launch_app action); `Habits.usual()`; ipc/index.ts passes `usualApp`. Next: finish
  the central engine (last Phase 2 item), then the safety gate.
- **0.97** Confidence: `shared/confidence.ts` (`changingFacts`, `checkFirstNote`, `CERTAINTY_RULE`);
  anthropic-provider adds `checkFirstNote(userText)` to the per-message system block; the phone's
  `ask()` too; `buildSystemPrompt` includes `CERTAINTY_RULE`. command-executor `findStartApp` returns
  `{ambiguous}` for a loose name fitting several apps (launch_app asks). Next: predictive help, then
  finishing the central engine (last Phase 2 items).
- **0.96** Model choice: `shared/model-pick.ts` (`complexity`, `NEEDS_MORE`=3, `pickModel`); settings
  `autoModel` (default true) and `autoModelTop` (default Sonnet); anthropic-provider `deps.pickModel`
  used for non-research sends; Settings › AI toggle + top-model select (the single-model select shows
  when automatic choice is off). Next: confidence checks, predictive help, then finishing the
  central engine.
- **0.95** Knowledge graph: `shared/knowledge.ts` (`parseGraph`, `memoriesKey`, `factsAbout`,
  `findMentions`, `whosWho`), `services/knowledge.ts` (`KnowledgeService.rebuild`, Haiku + forced
  `save_graph` tool, userData/knowledge.json); ipc/assistant.ts builds it 3 min after start and every
  3 h if memories changed, adds `whosWho` to chat context and runs the `look_up` tool. Next:
  predictive assistance, automatic model choice, confidence checks.
- **0.94** Memory clean-up: `shared/memory-tidy.ts` (`similarity` word overlap, `SAME_THING` 0.75,
  `NEAR_DUPLICATE` 0.5, `outOfDate`, `planTidy`); NotesStore `remember()` updates a same-thing memory,
  `tidyMemories()` archives into `memoryArchive` (batches), `undoMemoryTidy()`; NotesOps
  `tidyMemories`/`undoMemoryTidy`; daily run in ipc/assistant.ts; Notes tab buttons. Next: personal
  knowledge graph.
- **0.93** Continuity: RemoteStatus `activeChat` (the PC's open chat; phone-started chats use their
  `phoneId`); phone `showPcContinue()` bar (#pcContinue, fresh <30 min, not the open chat, shown once
  per update); remote-api `/api/import` sends a "Carry on from your phone" notice for a chat with a
  message from the last 15 min (once per title). Tests in tests/main/phoneApi.test.ts. Next: memory
  consolidation.
- **0.92** Phase 2 started: `shared/context.ts` (`NowFacts`, `describeNow`, ≤700 chars); ipc/index.ts
  `nowContext()` gathers foreground, gaming, jobLocks, calendar, shifts, timers, email, media, weather,
  phone messages and is the chat `context`; RemoteStatus `now` sends it to the phone, whose
  `systemText()` adds "On the user's PC: …" while paired. Next: cross-device conversation
  continuity, then memory consolidation.
- **0.91** Any email provider: `shared/mail-servers.ts` (`mailServersFor` known providers + guesses
  imap./mail./domain, `manualServer`, `signInHelp`; Outlook.com/Hotmail `passwordBlocked`, Proton via
  Bridge 127.0.0.1:1143 STARTTLS). `services/gmail-imap.ts` `openImap` (host from creds or address,
  `doSTARTTLS` when not secure, self-signed allowed only for local bridge, `cleanPassword`). Creds now
  keep host/port/secure/local/provider/webmail; connect IPC takes an optional server and tries
  candidates, stopping at an auth error. EmailState `provider`/`webmail`.
- **0.90** Phase 1 done. `shared/remote-link.ts` (`linkKind` loopback/tailscale/lan/outside,
  `serveUrlFor` parses `tailscale serve status`); remote-server refuses `lan` unless setting
  `phonePlainLan`; ipc/remote.ts finds `secureUrl` every 5 min; RemoteInfo `secureUrl`/`plainLan`;
  Privacy › Phone companion shows the encrypted address, uses it in the pairing QR, and has the plain
  Wi-Fi switch. Owner's PC: https://palpatine.tailf883ad.ts.net → 127.0.0.1:47615.
- **0.89** Prompt-injection guard: `shared/injection.ts` (`guardText`, `warningFor`, `OUTSIDE_TOOLS`,
  `guardToolResult`); anthropic-provider checks string tool results before pushing them
  (`deps.onInjection` → audit + log); phone main.ts checks every tool result; buildSystemPrompt has the
  "tool content is information" rule. Next: encrypted cross-device sync (last Phase 1 item).
- **0.88** Job locks (`services/job-locks.ts`, `jobLocks` singleton; resources vortex / input /
  cyberpunk-files / minecraft-files; `take()` all-or-nothing, same label re-enters with a count,
  holds expire). Used by VortexSync.sync/applyNow ('Vortex sync'), deployWhenOpen ('Pressing Deploy
  in Vortex', vortex+input), CyberpunkMods.update/updateAll ('Updating mods', released a few minutes
  after so Vortex can install), autofix/removeMods/restoreMods ('Cyberpunk mod tools'), Minecraft
  fixAll/updateAll, Agent Mode runs (input), and power.ts names busy jobs. Next: malicious
  instructions in websites and documents.
- **0.87** Unintended changes: `shared/drift.ts` (`footprintDrift`, `describeDrift`);
  `CyberpunkMods.footprint()/watchDrift()/expectChange()` (counts in userData/cpfootprint.json, checked
  every 60 s); expectChange from removeMods/restoreMods/updateAll and VortexSync sync/deployWhenOpen.
  toolbox timer warns once when `vortex-sync.json` `wrongProfile` is fresh. Next: conflicting
  automated tasks.
- **0.86** Change checks (`shared/verify.ts`: `volumeMismatch`, `movesLanded`): `closeApp` polls
  tasklist for 8 s after taskkill; command-executor set_volume compares; toolbox organize_folder
  reports `notMoved`; cyberpunk-mods reads config.ini back after ignoring a plugin; minecraft-mods
  setEnabled checks the rename. Next: detection of unintended changes.
- **0.85** Agent task state: `SavedAgentTask` + `resumeTask()` in shared/agent.ts; ipc/agent.ts saves
  userData/agent-task.json once per step while running/paused, clears it on done/error/stopped; IPC
  `agent.interrupted/resume/dismissInterrupted`; AgentPanel shows a Carry on / Dismiss card when idle
  and a saved task exists. Next roadmap item: verification of system changes before and after.
- **0.84** Crash/shutdown recovery: `services/session-guard.ts` (`sessionGuard()` singleton,
  userData/session.json: `clean`, `lastAlive` heartbeat every 30 s, `work.agent`/`work.research`);
  `shared/session.ts` `lastSessionReport(prev, bootedAt)` (PC went down if Windows booted after the
  last heartbeat) + `describeRecovery`. index.ts: report read before stores load, notice after the
  window first loads, `markClean()` on before-quit and window `session-end`; renderer
  `render-process-gone` / `unresponsive` (20 s) → reload, max 3 per 5 min. Agent onStatus and
  background research record their work. **WHATS-NEW.md**: the owner's one-page summary, newest
  first; refresh it and send it after every item (they asked 27 Nov).
- **0.83** Spending limits: settings `budgetAction` ('warn' | 'pause-background' | 'pause-all', default
  pause-background) and `agentTaskLimit` (USD, default 1.3 ≈ £1). `budgetBlock()` in shared/usage.ts
  (`BACKGROUND_FEATURES`), `UsageTracker.blocked(feature)`; checked before Agent Mode starts
  (ipc/agent.ts, which also adds up `taskSpend` per task and calls `runner.stop()` at the cap), before
  background research (toolbox `start_background_research`), before memory learning
  (`chats.onSaved`) and for chat (assistant.ts: offline model or mock with a notice). Settings › AI ›
  Spending has both controls. Next roadmap item: crash and unexpected shutdown recovery.
- **0.82** Update rollback (`shared/rollback.ts`, `services/rollback.ts`): `BootGuard` (userData/boot.json)
  is started at the top of `main/index.ts` (packaged only); `markOk()` a minute after did-finish-load
  and on before-quit; `onBoot` returns a version to go back to after `FAILS_BEFORE_ROLLBACK` (2) failed
  starts of an upgraded version. `rollBack()` fetches `releases/download/v<prev>/latest.yml`, downloads
  and SHA-512-checks the installer to `%TEMP%\ARC-rollback`, restores the `*-before-update-<current>`
  backup, runs `ARC-Setup-<prev>.exe /S --force-run`, quits. Skipped versions: `autoUpdater.autoDownload`
  is now false and `update-available` only downloads versions not in `boot.json` `skip`. IPC
  `updates.rollback`; Settings › Updates "Go back"; backups list shows damaged files. Owner asked (27 Nov)
  to start each roadmap item automatically: see ROADMAP.md, next is "API usage and spending limits".
- **0.81** Phase 1 started. Backups (`services/data-backup.ts`): all of Alton's data files
  (`BACKUP_ITEMS`), a `manifest.json` per backup (which files were readable), 7 daily + 4 weekly
  (`keepPlan`), a `before-update-<version>` copy when an update has downloaded (`ipc/updates.ts`),
  `recoverDamaged()` at the very top of `main/index.ts` (before any store reads its file) puts back an
  unreadable JSON file from the newest good backup and keeps the damaged one as
  `<file>.damaged-<time>`. Restore skips copies recorded as damaged. Paired phones and `*.bin` are
  never copied. Android self-update (`SelfUpdate.java`, `UpdateReceiver.java`): background download
  with progress events, APK checked (package name + signing certificates equal the installed app's),
  installed through a PackageInstaller session (`USER_ACTION_NOT_REQUIRED` on Android 12+; needs
  `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, and Alton must be the installer of record, which it becomes
  after its first self-install, so the first one still shows the Install screen). Phone app: auto
  download when a release with Alton.apk is found, install on `visibilitychange` hidden when silent is
  possible, "Updated to X" toast, switch in Settings › This app (`alton-auto-update`).

- **0.80** Saved mods stay saved. Found 24–27 Nov: (a) the sync used to move saved mods' files back
  into the game "so Vortex removes them on deploy", but Vortex had forgotten them, so they were simply
  active again (1,185 files of 44 mods); (b) the owner's Vortex **collection "Welcome to Night City 2.5"**
  (`collection_iszwwe_484_…`) re-enables its required mods every time Vortex starts ("start installing
  dependencies … determined unfulfilled dependencies 41"), so saved mods kept coming back. Now: the sync
  never moves saved files into the game; it switches off any saved mod Vortex has on (drift), switches off
  enabled collection entries when that happens (they're only lists), and `clearSavedFromGame` takes saved
  files out of the game when the game file IS the saved mod's staging file (same dev:ino; if the saved
  folder already has that file the extra link is dropped). `lastProfileSwitch` also reads Vortex's startup
  line "Triggering profile change health checks {profileId}". Done by hand on 27 Nov: collection entry and
  43 saved mods off, redeployed; 0 saved files left in the game.
  Crashes left: 22:15 and 22:57 on 24 Nov were `Cyberpunk2077.exe+0x2FA84E6` while driving (no mod on the
  stack), with the saved mods still active. Car mods (Authentic Shift ×5, Shift) are still off for testing.
- **0.79** Deploy guard: Vortex can come back from a restart on another game and a **new empty
  "Default" Cyberpunk profile** (log: "the active game is no longer known, resetting"); deploying that
  takes every mod out of the game (happened 24 Nov 18:47, fixed by hand: `settings.profiles.activeProfileId`,
  `lastActiveProfile.cyberpunk2077`, `nextProfileId` = "wpFTd0uli" via `--set`, then redeploy).
  `vortex-sync.json` now keeps `profileId` (from each sync); `deployWhenOpen` reads the last
  "switched to profile" line in `%APPDATA%\Vortex\vortex.log` (`lastProfileSwitch`) and only presses
  Deploy on that profile; after Alton reopens Vortex (`afterReopen`) a wrong profile is pointed back once.
  ARP turned out not to be the cause (crashes continued without it, now ~30 s after loading, in a car).
  The minidump (`%LOCALAPPDATA%\REDEngine\ReportQueue\…\Cyberpunk2077.dmp`) shows CET → Codeware → game.
  Test in progress: Authentic Shift (6823) + GUI + Sound Mixer + Realistic Vehicle Physics (beta) + Test
  Platform + Shift (22340) switched off (two transmission mods at once). Vortex's own "install missing
  requirements" re-installed the Test Platform at 18:11.
- **0.78** Crash blame by timing (`repeatedLead` in shared/cpcrash.ts, `crashLead` in the service): when
  ≥3 recent crashes hit the same game address with only frameworks on the stack, Alton reads the RED4ext
  plugin logs (`red4ext\logs\<plugin>-<date>.log`) and blames a plugin that logged the same (normalised)
  line within 8 s before nearly every crash → `ignore-plugin` with a `reason` (undoable). Frameworks never
  blamed this way, except ARP. On 24 Nov: 8 crashes at `Cyberpunk2077.exe+0x278938` (Codeware+0xB3E25 on
  the stack) since 00:30, each 2–3 s after ARP's "[FaceGraph] unregistered build … pma_paperdoll_sermo"
  (the inventory/photo-mode V model going away). ACM isn't installed (ARP in AMM-only mode). ARP added to
  RED4ext's ignore list by hand (`red4ext\config.ini` `ignored = ["RadioExt", "AppearanceRuntimePlugin"]`).
  NB: with ARP off there are no ARP crash reports; Alton falls back to CrashInfo.json.
- **0.77** Crash position: `parseCrashInfo` reads `location` X/Y/Z from CrashInfo.json; `placesNear` finds
  coordinates in a mod's Lua/redscript (`{ x =, y =, z = }`, `Vector4.new(...)`) within 5 m; after a crash
  while playing, auto-fix saves away the deployed mod that sends V there (`placeSuspects`, `save-mod`).
  On 24 Nov: **Authentic Shift Test Platform** (38671, on by default) teleported V onto a test track in the
  sky at (600, −5325, 901) on every save load and built 38 pieces + vehicles → "no buildings" and a crash
  (Codeware DynamicEntitySystem). Switched off in Vortex by hand; of 3,498 mod scripts only it matched.
- **0.76** (a) Deploying really works now: Vortex 2 has no "Deploy Mods" button; it's the menu item
  **"Manual apply (Deploy)"** in the Mods page's **"More actions"** menu (opened with a real mouse click,
  no Invoke pattern; the cursor is put back). `deployWhenOpen` opens Mods, the menu, then the item; it
  also retries every 5 min while `needsDeploy`. Earlier "deploys" only happened by luck. (b) The
  automatic dependency run no longer puts back saved mods (only the button does). On 24 Nov it had put
  back **Fake Lights No More** (0.5, June; hooks every streaming sector through Codeware) → crash on
  loading a save with no buildings. (c) Crash guard: mods Alton put back (`fixState.switchedOn`, a day)
  that hook world streaming (`hooksWorldStreaming`) or predate the game's newest base archive are
  saved away again after a crash while playing (`save-mod` fix, undoable).
- **0.75.2** Changes for Vortex no longer wait for the owner to close it: `VortexSync.applyNow()` closes
  Vortex politely (`taskkill /IM Vortex.exe`, no /F; it exits in ~1 s), syncs, reopens it and presses
  Deploy. Used for mods to switch back on (auto-fix, Put back), the Sync button, and every 10 min while
  some wait (never while Alton's updates are installing). `olderDuplicates` no longer switches off a
  main file because of its own hotfix (it had switched off RPO 3.0 BETA; switched back on by hand on
  24 Nov with `--set`).
- **0.75.1** `providesName` only counts real code (`.reds` in r6\scripts\<name>, `.dll` in
  red4ext\plugins\<name>): Immersive V Dialogue Expanded ships sounds into AudioXL's folder, so AudioXL looked
  "on" and wasn't switched back on. 0.75 fixed Ragdoll Physics Overhaul on the owner's PC (main file + hotfix).
- **0.75** Script compile failures fixed by themselves from RedRequire's report: mods that define what's
  missing are switched back on (or put back from Alton's saved list); a mod whose main file is missing is
  downloaded again. Updates now install the primary main file (+ newer hotfixes), not just a hotfix.
- **0.74** Missing Cyberpunk dependencies (Nexus "Requirements", read from Nexus' public GraphQL, no key)
  install by themselves (Premium + auto-fix, every 6 h) or from Mods › Dependencies; Vortex's "Potential
  Duplicate Mods" entries (old copies that are off) are taken out during the sync, folders kept in
  `%APPDATA%\Vortex\cyberpunk2077\_alton_old_copies\`.
- **0.73** Vortex changes were being saved but never deployed: Alton now flags a deploy and presses
  Vortex's "Deploy Mods" button the next time Vortex opens.
- **0.72** Vortex conflicts: older copies of the same Nexus mod that deploy the same files as a newer copy
  are switched off; every `--set` is read back with `--get` and only kept values count; sync runs each time
  Vortex is closed.
- **0.71** Navigation moved into Settings › Sections; layouts stack on narrow windows; compact view has
  "All sections".
- **0.70** Vortex sync (`services/vortex-sync.ts`, `shared/vortex.ts`): via Vortex's own
  `Vortex.exe --get/--set` (only while Vortex and the game are closed, after backing up
  `%APPDATA%\Vortex\state.v2`): saved mods switched off in Vortex, conflict "after" rules, Vortex
  automation on; a UI-Automation PowerShell loop presses **Continue** on Vortex's "already installed"
  (Replace) dialog while updates run.
- **0.69** Fixed the outdated-mod check that wrongly removed 115 Cyberpunk mods (see "Gotchas"); crash
  detection from `CrashInfo.json`; Premium updates download from Nexus (`download_link.json`) and call
  `Vortex.exe --install-archive`; **Minecraft tab** (Lunar Client/.minecraft, Fabric, Modrinth).
- **0.60–0.68** Cyberpunk **Mods tab**: Vortex mod list, Nexus update checks (user's own API key,
  encrypted), launch check (RED4ext logs), auto-fix (RED4ext ignore list, REDmod redeploy, load order),
  crash reports, outdated mods (remove/put back), recommendations, load order (`archive\pc\mod\modlist.txt`).
- **0.56–0.59** phone messages on the PC, money tools on the phone (payslip, selling, spending, price
  watch), moving backgrounds + UI options, Windows wallpapers, widget monitor choice, mouse-stutter fix
  (no `setIgnoreMouseEvents(…, {forward:true})`; cursor polled instead).

## Game-mod tools (map)

- **Cyberpunk** (`services/cyberpunk-mods.ts`, big): finds the GOG/Steam game and Vortex's staging folder
  (`%APPDATA%\Vortex\cyberpunk2077\mods`, same layout as the game folder). Pure helpers:
  `shared/cpmods.ts` (folder names, versions, update jobs), `cplaunch.ts` (launch logs, REDmod log),
  `cpcrash.ts` (crash reports + CrashInfo.json), `cpfix.ts` (auto-fixes, RED4ext `config.ini` ignore
  list), `cpoutdated.ts` (evidence-based outdated list, `MAX_REMOVE`=12, frameworks never),
  `loadorder.ts` (archive index reading, clashes), `cprecommend.ts`. UI: `tabs/ModsTab.tsx`.
  Alton's files: `cpmods-cache.json`, `cpfix.json`, `cpremoved.json`, `cprec.json`, `vortex-sync.json`,
  `vortex-backups\`. Saved (removed) mods' files: `<game>\_alton_removed_mods\` with
  `Removed mods (Alton).txt`.
- **Minecraft** (`services/minecraft-mods.ts`, `services/zip.ts`, `shared/mcmods.ts`, `tabs/MinecraftTab.tsx`):
  Lunar profiles under `~\.lunarclient\profiles`, Modrinth (no key, sha1 lookups), changes logged with Undo
  in `mcfix.json`; refuses while `javaw.exe` runs.

## Open / to verify on the owner's PC

- **Vortex sync confirmed working** (24 Nov, read back with `Vortex.exe --get`): old copies disabled,
  conflict rules saved, automation on. Still to confirm: the automatic "Deploy Mods" press when Vortex
  opens (`%APPDATA%\ARC\vortex-sync.json` `needsDeploy` should turn false). 179 mods had an old and a new
  copy installed side by side (updates installed as new mods rather than replacing).
- 0.74 on the owner's PC: the next sync (Vortex closed) should take out 22 duplicate entries; 3 dependencies
  should install (ME Armor System, Romanced Enhanced Showers Feature, Virtual Atelier Delivery).
- 0.75: after the next failed launch (or "Fix it for me"): AudioXL switched back on, Ragdoll Physics
  Overhaul 3.0 main file + hotfix downloaded.
- Cyberpunk state on 24 Nov: game 2.50; RadioExt switched off via RED4ext ignore list (2.92 downloaded,
  not deployed; Alton re-enables a plugin automatically when its DLL changes); NCPD Prevention's REDmod
  scripts break REDmod's compile; 102 mods saved/removed (13 frameworks were put back); TweakXL rejects
  records from Ranger Combat Boomerang, All Foods Cache, Cyber Enemies, Enemies Melee Attacks Fixes.
- Minecraft: "The Vanilla Experience" has Just Mob Heads and Searchables twice; Searchables made for 1.21.9.
- Earlier real-device checks still pending are listed in `HANDOVER.md` › Open items.

## Gotchas learned the hard way

- **RED4ext keeps only 5 launch logs** (`max_files = 5`): never infer the game-update date from "the oldest
  log"; Alton remembers it (`knownPatch`) once an older version's log is seen.
- **Script errors cascade**: if Codeware is missing, nearly every redscript mod errors. Don't treat that as
  evidence against those mods.
- **Vortex**: bare `nxm://` links handed to Vortex never started downloading here; it has no persistent
  "always replace" setting; `--get/--set` do nothing while Vortex is open (even with `--user-data`); keys
  are split on unescaped dots, values are JSON text, arrays are stored as one value.
- Shell heredocs mangle backslashes in regexes and Java strings: write scripts with the Write tool, or use
  Edit, and check the result.
- `docs/assets` old bundles must be restored after `npm run build:phone` (the phone app's update check
  needs them).

## Working with the owner

- Windows 11, Samsung Android phone, UK (South Wales). Plain words, short summaries with a **"what to
  test"** list; PowerShell commands one per code block. Cost-conscious.
- Wants fixes to happen by themselves (auto-fix on by default) but everything undoable.

## Safety rules that must stay

- Secrets (Claude, Nexus, Gmail app password, calendar link, Discord webhook, SmartThings) are stored
  encrypted in main only; never sent to the renderer, the phone or the repo.
- Agent Mode never types passwords or card numbers; asks before paying, sending, deleting or changing
  settings. Phone actions are buttons the user taps.
- Mod tools never delete mod files: removed mods are moved and kept; Vortex changes are backed up first and
  only made while Vortex is closed; downloads only from Nexus/Modrinth CDNs and are hash-checked where the
  site gives a hash.
- The phone companion serves private/Tailscale addresses only. Original designs only.
