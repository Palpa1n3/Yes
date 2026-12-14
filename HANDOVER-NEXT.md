# Handover: where things stand (6 Dec 2026, version 1.54.1)

This is for whoever (a new Claude session or a developer) picks up Alton next. Read it first, then
`HANDOVER-QUICK.md` (how the code is laid out and how to release) and `HANDOVER.md` (the full
history). The owner's own view of progress is `EXPANSION-CHECKLIST.md`; plain-words release notes
are in `WHATS-NEW.md`.

## How the owner likes to work

- **Push without asking:** commit and push to `main` once every check passes. Gate on the exit
  codes, never on piped output.
- **Keep going:** after each roadmap item, start the next one. They often add requests
  mid-task. Handle those, then carry on.
- **After every stage:** tick `EXPANSION-CHECKLIST.md` (only items built and tested), update its
  "Progress / version" line, and send it plus `WHATS-NEW.md` with SendUserFile.
- **Plain words** in everything the owner reads. They're new to modding, so explain mods simply.
- **Never** type passwords or API keys; never approve Alton's own approval cards; never kill
  `ARC.exe` (the real installed Alton). Only kill the test copy's
  `arc-latest\arc\node_modules\electron\...\electron.exe`.

## Release recipe (works; follow exactly)

**Never `git push` to main directly.** Commit, then run `node scripts/publish-after-check.cjs`:
it runs the Android check on GitHub first, so the phone web page only goes live if it passes.

1. Run the checks:

   ```sh
   npm run -s typecheck && npm run -s lint && npx vitest run   # 1175 tests at 1.54.0
   ```

2. Bump the version and lockfile:

   ```sh
   npm version X.Y.Z --no-git-tag-version && npm install --package-lock-only --ignore-scripts
   ```

3. Build, then restore the old phone bundles the phone build deletes:

   ```sh
   npm run -s build && npm run -s build:phone
   git ls-files -d docs/assets | xargs -r -n 200 git checkout --
   ```

   **Always `xargs -n 200`.** A `$(cat …)` once hit "argument list too long" and a push deleted
   1,118 old phone files (restored in the next commit). Afterwards, check
   `git ls-files -d | wc -l` is 0.

4. Run `npx prettier --write` on the changed files.
5. Update `WHATS-NEW.md` (newest first, with "What to test"), `HANDOVER-QUICK.md` ("Recent work"),
   `EXPANSION-CHECKLIST.md`, and `ROADMAP.md` or `EXPANSION-PLAN.md` §11 for stage work.
6. Commit with a message ending in `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`,
   then push. Check `git show --name-status --format= HEAD | grep -c "^D"` is 0.

Gotcha: bash heredocs strip backslashes (`\\`, `\n`) from TypeScript. Write scripts with the Write
tool, or fix lines with Edit afterwards.

## The test copy (for checking things for real)

- **Start it:**

  ```sh
  ALTON_REMOTE_PORT=47616 ./node_modules/.bin/electron . --user-data-dir="<scratch>/alton-test-profile" --remote-debugging-port=9223
  ```

  Run it in the background; it reuses the real game folders read-only unless you press buttons.

- **Drive it:** `node <scratch>/cdp.mjs eval "<js>"` and `node <scratch>/cdp.mjs shot out.png`.
  The scratch folder may have been cleared; `cdp.mjs` is a small DevTools-protocol client on port 9223.
- **Restart it after main-process changes:** kill only the test copy's electron.exe (see above),
  then start again.
- **Phone app in a browser:** `npm run build:phone`, serve `docs/` on 127.0.0.1:5199 (a tiny
  static server), and use the in-app browser at the mobile size.
  - **Test data:** seed it from a 404 page on the same origin, then navigate to `/`. The app
    overwrites storage on unload, so seeding from the app page itself doesn't stick.
  - **API key:** use a fake `alton-key` like `sk-ant-test-local-only-…` to get past the setup
    screen.

## What was done in this run (newest first)

- **1.45.0 Alton's work on the phone:**
  - A card on the phone's PC screen: tasks and projects, Pause / Carry on / Stop (Stop asks
    first), and "ask for new work".
  - It goes through the same `workCommands` as the PC screen. The card is in
    `phone/src/work.ts`.
  - Tested in unit tests (routes and the card in jsdom). Not seen on the real phone yet.
- **1.44.0 Sons of the Forest lists and installing** (`services/sotf-installer.ts`):
  - Sources:
    - Nexus (gameId 5165, only about 280 mods).
    - GitHub releases (sha256-checked).
    - sotf-mods.com by hand: open the page, then pick up the next new archive in Downloads.
      Most SotF mods are there.
  - Unpacks into `sotf-staging`, then previews, then installs only under `Mods/` after one yes.
    Old versions are copied to `sotf-backups`. The loader and unsafe paths are refused.
  - Updates only cover mods from Nexus or GitHub. On the owner's PC, Flashlight 1.2.1 → 1.2.2.
  - The owner installed SimpleNetworkEvents themselves on 1 Dec.
- **1.43.0 Sons of the Forest** (`shared/sotf.ts`, `services/sotf-mods.ts`, `tabs/SotfTab.tsx`):
  - RedLoader layout: `_RedLoader/`, `version.dll`, and `Mods/<id>.dll` with `Mods/<id>/manifest.json`
    (id, name, author, version, description, type, dependencies, url).
  - The page shows every mod with its manifest description. It finds missing dependencies from
    the manifests and the log, and switches mods on and off by moving them to
    `Alton switched-off mods/`.
  - **On the owner's PC:** 52 mods. Banking and Shops need SimpleNetworkEvents, which is missing.
    FrankyModMenu's folder is a leftover (no dll).
  - **Not built yet:** mod lists, installing and updating for SotF. Next would be the Nexus
    gameId via `game(domainName:"sonsoftheforest"){id}`, then reusing `Rdr2List`.
- **1.42.3 Skyrim plugins that won't load:**
  - `skse64.log` is parsed, and each refused DLL is matched to its Vortex mod through
    `Data/vortex.deployment.json`.
  - Per mod: Update (when Nexus has a newer version) or Switch off in Vortex. Vortex must be
    closed; `%APPDATA%/Vortex/state.v2` is backed up first, then `Vortex.exe --set
persistent.profiles.<pid>.modState.<folder>.enabled=false` runs.
  - Advice warns about saves when a mod has `.esp/.esm/.esl` files.
  - **On the owner's PC:** CACO (19924), FLM (74037) and Skyrim Cheat Engine (70159) have no
    newer versions on Nexus.
- **1.42.2:** the phone PIN pad unlocks by itself (no ✓). Older PINs are checked quietly from 4
  digits and `S.pinLen` is learned. Keys respond on pointerdown with a buzz, and the lock fades
  out.
- **1.42.1 Skyrim:**
  - Vortex moves its mod storage to the game's drive on deploy. The owner's is
    `D:\Vortex Mods\skyrimse`, read from `vortex.deployment.json` `stagingPath`.
  - "Your mods and what they do" sits at the top.
  - New read-only chat tool `game_mods` (skyrim | rdr2).
- **1.42.0:**
  - Phone: goals are two-way (`shared/goal-ops.ts`), the PIN number pad, and Alton's avatar in
    the orbit centre.
  - Mod descriptions come from `services/nexus-graphql.ts` `nexusDescribe`, using aliased
    GraphQL `mod()` queries, 20 per request.
- **1.41.0:**
  - Phone stage E1: Home is the orbit, and the bar is Home / Chat / Life / PC / More.
  - Life = Today + Shifts & pay + Lists, with a strip and swipe.
- **1.40.0 Skyrim SE with Vortex** (`services/skyrim-mods.ts`, `tabs/SkyrimTab.tsx`):
  - Status and problems, SKSE, Address Library, crash logs, and Play with mods (starts
    skse64_loader).
  - A mod list and updates that get mods into Vortex.
- **1.36–1.39.1 Red Dead Redemption 2:**
  - The mods page: Script Hook, ASI, LML (the newer LML installs as version.dll).
  - Ready for Online and Mods back on.
  - The installer (unpacks with Windows tar, previews, installs, takes out) and Script Hook from
    dev-c.com.
  - Mod lists, updates and GitHub releases.
  - A one-time folder permission (Rockstar's folder is admin-only).
- **1.34–1.35:** the orbit layout became the PC default (stage X), and the PC Life screen (stage
  D2b).

## Allowed mod download sources (owner decisions)

- **Nexus:** the default, MD5-checked.
- **dev-c.com:** Script Hook RDR2 only.
- **GitHub:** release assets, sha256-checked against GitHub's digest. A match found by name is
  never automatic.
- Everything else (rdr2mods.com, Discord) is by hand: Alton opens the page, and the owner uses
  "Install a file".

Saved in Claude's memory as `rdr2-scripthook-source`.

## Useful facts about the owner's PC

- **RDR2:** `D:\Red Dead Redemption 2`, Rockstar launcher.
  - The folder is admin-only until "Let Alton manage mods here" is pressed.
  - Script Hook is 1.0.1491.17, the newest. The game was updated on 29 Nov, so script mods may
    fail until Script Hook updates. Nexus 1472 "ScriptHookRDR2 V2" is a community alternative.
- **Skyrim SE:** Steam, `D:\SteamLibrary\...\Skyrim Special Edition`, game version 1.7.104.
  - Vortex keeps 61 mods in `D:\Vortex Mods\skyrimse`, deployed. SKSE 2.3.1 is installed.
- **Nexus GraphQL game ids:** RDR2 3024, Skyrim SE 1704. Look-ups by mod number need `gameId`.

## Next up

1. **sotf-mods.com stays by hand** (the owner decided on 5 Dec; don't ask again).
2. **Stages H–L** (`ROADMAP.md` Phase 7): the rest of H (CurseForge/mod.io once the owner has keys), the rest of I (the compatibility checker is done in 1.54.0: next "find mods that make … more realistic", recommendations, several mods in one plan), Clean Mods (quarantine, two confirmations with the game's name typed,
   no voice/agent/phone confirms), the phone mod companion, then final testing.

## Known loose ends

- The `game_mods` chat tool and the Skyrim descriptions were checked through the test copy and
  unit tests, not in a live chat.
- Switching a mod off in Vortex: the owner must close Vortex first and press Deploy after. A mod
  switched off this session isn't counted until SKSE writes a new log; then it disappears from
  the log anyway.
- Phone features were tested in a browser at phone size, not on the real phone.
