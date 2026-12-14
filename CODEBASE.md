# Alton codebase

Written automatically by Alton from its own code (version 1.99.15); don't edit by hand.
549 source files, 116,319 lines, 278 test files.

## src/main: PC app: main process (services, system access, IPC)

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `compact.ts` | Compact mode: the main window collapses into a Spotlight-style pill near the top of the current display, pinned always-on-top. | 54 | 2 | 12 |
| `context.ts` | Everything main-process modules share. | 170 | 45 | 12 |
| `desk-icons.ts` | Small taskbar icons drawn in code (no image files): the overlay badge dots and the thumbnail toolbar buttons. | 101 | 1 | 1 |
| `desk-state.ts` | Small bits of live state the desktop widget and taskbar need, reported by the parts of the app that know them (the renderer, Agent Mode, the updater). | 14 | 5 | 1 |
| `desk.ts` | The desktop widget, the taskbar strip and the taskbar features (thumbnail toolbar, jump list, overlay badge, progress bar, live tray tooltip), all from one snapshot of what's go… | 610 | 2 | 1 |
| `holo.ts` | Notifications in Alton's own holographic style: small glowing cards that slide in at the bottom-right of the desktop widget's screen, stack, and fade after a few seconds. | 109 | 7 | 1 |
| `hotkey.ts` | Registers the show/hide shortcut. | 49 | 3 | 12 |
| `index.ts` | — | 763 | 0 | 0 |
| `ipc/agent.ts` | — | 561 | 1 | 0 |
| `ipc/app.ts` | — | 97 | 1 | 0 |
| `ipc/approval.ts` | A generic Approve / Deny card for risky steps that aren't ordinary actions (moving files, posting to Discord…). | 33 | 1 | 0 |
| `ipc/assistant.ts` | — | 768 | 1 | 0 |
| `ipc/awareness.ts` | The app in front, first-opens per day (habits) and app-triggered reminders. | 112 | 1 | 0 |
| `ipc/browse.ts` | Games › Browse mods (Stage H1/H2): browse Nexus Mods, Modrinth and the Steam Workshop for your installed games, and download a chosen file (hash-checked). | 631 | 1 | 0 |
| `ipc/calendar.ts` | — | 68 | 1 | 0 |
| `ipc/chats.ts` | — | 89 | 1 | 0 |
| `ipc/cleanup.ts` | — | 57 | 1 | 0 |
| `ipc/clipHealth.ts` | Samples health every minute (independent of the HUD, which pauses when hidden). | 84 | 1 | 0 |
| `ipc/commands.ts` | — | 130 | 1 | 0 |
| `ipc/email.ts` | — | 96 | 1 | 0 |
| `ipc/games.ts` | Where Steam is installed (from the registry), or null. | 87 | 7 | 2 |
| `ipc/gaming.ts` | — | 179 | 1 | 0 |
| `ipc/handle.ts` | Channels with a handler or listener in main (for the start-up health check). | 64 | 41 | 9 |
| `ipc/hardware.ts` | Engine Room's channels and the pc_performance tool share one Hardware service. | 78 | 1 | 0 |
| `ipc/index.ts` | Central registration: every channel group is wired here, once. | 539 | 1 | 0 |
| `ipc/info.ts` | — | 83 | 1 | 0 |
| `ipc/initiative.ts` | — | 69 | 1 | 0 |
| `ipc/keys.ts` | Settings › Keys: the CurseForge and mod.io keys. | 59 | 1 | 0 |
| `ipc/library.ts` | Games › Library (Stage G): the IPC for the game library, its search source and start-up scan. | 211 | 1 | 1 |
| `ipc/life.ts` | The Life screen's channels (EXPANSION-PLAN.md, Stage D2b). | 155 | 1 | 0 |
| `ipc/lights.ts` | The Lights tab and the pc_lights tool share one controller. | 207 | 1 | 0 |
| `ipc/media.ts` | — | 14 | 1 | 0 |
| `ipc/notes.ts` | — | 43 | 1 | 0 |
| `ipc/offsite.ts` | Encrypted backups to another drive or folder (safety gate 5): daily when a folder is chosen, plus Back up now, a new recovery code, and restore (Settings › Privacy › Backups). | 96 | 1 | 0 |
| `ipc/power.ts` | Minutes from now until "HH:MM" (today, or tomorrow if it's passed), or the given minutes. | 501 | 1 | 1 |
| `ipc/previews.ts` | — | 28 | 1 | 0 |
| `ipc/rdr2.ts` | Red Dead Redemption 2 mods screen channels (see services/rdr2-mods.ts). | 225 | 2 | 0 |
| `ipc/remote-api.ts` | — | 671 | 1 | 7 |
| `ipc/remote.ts` | MAC addresses of the adapters with a home-network address (for Wake-on-LAN apps). | 469 | 1 | 0 |
| `ipc/routines.ts` | — | 136 | 1 | 0 |
| `ipc/screen.ts` | Picture of the display under the mouse pointer, longest side ≤ 1568 px. | 59 | 3 | 0 |
| `ipc/search.ts` | Search everything (Stage F): the sources, the Ctrl+K channel and what the phone may see. | 142 | 5 | 7 |
| `ipc/settings.ts` | — | 12 | 1 | 0 |
| `ipc/skyrim.ts` | Skyrim mods screen channels (see services/skyrim-mods.ts). | 110 | 2 | 0 |
| `ipc/sorter.ts` | The playlist sorter (Tinder for songs): Spotify sign-in, your playlists, suggestions and the new playlist. | 269 | 1 | 0 |
| `ipc/sotf.ts` | Sons of the Forest mods screen channels (see services/sotf-mods.ts). | 108 | 2 | 0 |
| `ipc/system.ts` | — | 11 | 1 | 0 |
| `ipc/timers.ts` | — | 26 | 1 | 0 |
| `ipc/toolbox.ts` | — | 1345 | 1 | 0 |
| `ipc/updates.ts` | True once after Alton restarted itself while it was in the tray, so it stays there. | 146 | 2 | 0 |
| `ipc/voice.ts` | — | 137 | 1 | 0 |
| `ipc/weather.ts` | — | 40 | 1 | 0 |
| `ipc/window.ts` | — | 31 | 1 | 0 |
| `ipc/work.ts` | The Alton's work screen's channels (EXPANSION-PLAN.md, Stage D1), also used by the phone (remote-api.ts). | 186 | 2 | 7 |
| `raw.d.ts` | — | 5 | 0 | 0 |
| `services/agent-input-win.ts` | Windows mouse + keyboard for Agent Mode: one long-lived PowerShell process with a small C# helper (user32 SendInput / SetCursorPos). | 221 | 3 | 14 |
| `services/agent-runner.ts` | Agent Mode: Claude operates the PC with the computer toolset (screenshots, mouse, keyboard) until the task is done, the step limit is reached, or the user stops it. | 823 | 2 | 14 |
| `services/ai-provider.ts` | AI provider abstraction. | 630 | 3 | 33 |
| `services/anthropic-provider.ts` | Claude via the Anthropic Messages API, with ARC's actions as tools. | 1556 | 3 | 29 |
| `services/app-reader-win.ts` | Reads the controls of the app you're using (the front window that isn't Alton) through Windows UI Automation. | 167 | 1 | 1 |
| `services/app-registry.ts` | App registry: userData/apps.json, seeded with defaults on first run. | 189 | 3 | 3 |
| `services/app-volume.ts` | One app's own volume in the Windows volume mixer (not the whole PC's volume), through the Core Audio session interfaces. | 104 | 1 | 0 |
| `services/atomic.ts` | Save one of Alton's own data files without ever leaving half of it: written to a temporary file first, then renamed over the old one. | 12 | 7 | 18 |
| `services/bg-tasks.ts` | Runs background tasks (shared/bg-tasks.ts): a queue with up to MAX_RUNNING at once, saved in userData/bg-tasks.json so the list survives restarts, with pause, resume, edit and c… | 415 | 2 | 14 |
| `services/calendar.ts` | Reads a calendar from its private iCal address (fetched in main; the address is a secret), expands repeating events into the coming fortnight, refreshes every 10 minutes and rai… | 225 | 2 | 1 |
| `services/chat-store.ts` | Saved chats: userData/chats/index.json (titles, order, active chat) plus one messages file per chat. | 422 | 4 | 11 |
| `services/clean-mods.ts` | Clean Mods (Stage J): scan a game folder, then move chosen mod files to quarantine and back. | 379 | 1 | 1 |
| `services/cleanup.ts` | Sizes and clears a fixed set of cache/temp folders (contents only, never the folders themselves). | 264 | 1 | 1 |
| `services/clipboard-history.ts` | Watches the clipboard (text only) and remembers recent copies, in memory only. | 97 | 1 | 1 |
| `services/command-executor.ts` | Command executor (main process only). | 402 | 5 | 3 |
| `services/commitments.ts` | The PC's promises (see shared/commitments.ts). | 103 | 1 | 1 |
| `services/crash-reports.ts` | Crash investigation: recent app crashes / hangs and unexpected shutdowns from the Windows event logs (read-only), for Claude's get_recent_crashes tool. | 96 | 1 | 1 |
| `services/cyberpunk-mods.ts` | Cyberpunk 2077 mods: reads what Vortex has installed, asks Nexus Mods (with the user's own API key, stored encrypted) which have newer versions, and hands updates to Vortex to d… | 2446 | 4 | 0 |
| `services/data-backup.ts` | Automatic backup and recovery of Alton's own data: settings, notes and memories, routines, apps list, chats, shifts, habits, plugins and the mod tools' records. | 239 | 7 | 5 |
| `services/dev-sandbox.ts` | Sandboxed development (Phase 3, item 4): Alton makes a separate copy of its own project (a local git clone outside the project folder; dependencies linked, not copied), changes … | 377 | 3 | 3 |
| `services/diagnostics.ts` | Self-debugging: an error/warning log (main + renderer) and read-only access to ARC's own source folder, so Claude can explain problems and draft fixes. | 374 | 4 | 15 |
| `services/download-mode.ts` | Download mode: give Steam the connection. | 136 | 2 | 13 |
| `services/email.ts` | Any email provider over IMAP (Gmail, Yahoo, iCloud, BT, your own domain…; see shared/mail-servers.ts). | 182 | 5 | 29 |
| `services/extra-tool-defs.ts` | Descriptions of the local tools added in batch 6 (handled by the `extra` map in main). | 781 | 1 | 29 |
| `services/fish-tts.ts` | Text-to-speech with Fish Audio (POST https://api.fish.audio/v1/tts). | 102 | 2 | 1 |
| `services/foreground-watch.ts` | The app in front (Windows): a long-lived PowerShell reads the foreground window's process, title and whether it fills the screen every 2 s, printing a JSON line on change. | 140 | 2 | 1 |
| `services/game-library.ts` | The game library (Stage G): scans Steam, Epic, GOG, Xbox, EA app, Ubisoft Connect and Battle.net, plus games added by hand, and remembers them between scans so moves, updates an… | 271 | 2 | 12 |
| `services/gaming-sessions.ts` | Gaming performance: while gaming mode is on, sample CPU/GPU load and temperatures every 15 s; when it ends, keep a summary (last 30 sessions) for "how did my game run?". | 133 | 3 | 13 |
| `services/gaming.ts` | Watches for games; while one runs: High performance power plan, close chosen apps (politely), quiet ARC. | 125 | 2 | 1 |
| `services/gmail-imap.ts` | The real mail backend: any IMAP server (Gmail, Yahoo, iCloud, BT, your own domain…), with the INBOX opened read-only. | 83 | 1 | 0 |
| `services/guitar.ts` | The PC's `guitar` tool. | 52 | 1 | 1 |
| `services/habits.ts` | Habits: when the user first opens each app each day (to spot a regular routine worth automating), plus "remind me when I open X" reminders. | 162 | 1 | 1 |
| `services/hardware.ts` | Engine Room: performance modes, power plans and the graphics card's power limit, through powercfg and nvidia-smi only (see shared/hardware.ts for what's supported and why). | 140 | 1 | 1 |
| `services/health-check.ts` | Runs the start-up health checks (shared/health.ts) against the real app. | 155 | 1 | 1 |
| `services/history-store.ts` | Conversation history in userData/history.json (last 200 messages). | 80 | 1 | 12 |
| `services/initiative.ts` | Decides when Alton speaks up: runs the suggestion rules every couple of minutes and offers at most one suggestion at a time, with cooldowns, quiet hours and no interruptions whi… | 112 | 1 | 1 |
| `services/installed-games.ts` | Installed games from Steam (library folders + app manifests) and the Epic Games Launcher (manifests). | 123 | 8 | 16 |
| `services/job-locks.ts` | Stops Alton's automated jobs clashing: each job takes the things it uses (Vortex, the mouse and keyboard, the game's mod files…) and another job wanting one of them waits or say… | 109 | 6 | 2 |
| `services/journey.ts` | Journey times from free OpenStreetMap services: place search (Nominatim) and routes (OSRM). | 151 | 2 | 2 |
| `services/knowledge.ts` | Builds the personal knowledge graph (shared/knowledge.ts) from Alton's memories with a small, cheap model, only when the memories have changed, and keeps it in userData/knowledg… | 137 | 1 | 1 |
| `services/led-counter.ts` | "Count my LEDs": the fans and strips on a motherboard's light headers can't report how many LEDs they have (the data only goes one way), so Alton lights them one at a time and t… | 123 | 1 | 1 |
| `services/life-info.ts` | The life_info tool (EXPANSION-PLAN.md, Stage D2a): the phone's Life data on the PC, read-only. | 85 | 1 | 1 |
| `services/life-store.ts` | The PC's copy of the phone's Life data (EXPANSION-PLAN.md, Stage D2a): people, payslips, price watches, reminders, and pay and sleep settings, kept in step with the phone by syn… | 65 | 4 | 15 |
| `services/light-priority.ts` | Alton's priority over the PC lights. | 190 | 3 | 3 |
| `services/link-preview.ts` | Fetches a page's preview data (title, picture, site, price) for research answers. | 216 | 1 | 1 |
| `services/media-watch.ts` | Windows only: a long-lived PowerShell process reads the system media session (GlobalSystemMediaTransportControls) every 1.5 s and prints a JSON line when the song or play state … | 138 | 1 | 1 |
| `services/memory-learner.ts` | Learns lasting facts about the user from chats (opt-out: Settings › General). | 190 | 1 | 1 |
| `services/minecraft-build.ts` | Minecraft (Java) building: Claude designs a build as setblock/fill commands, saved into the world as a datapack function. | 88 | 1 | 2 |
| `services/minecraft-mods.ts` | Minecraft mods (Lunar Client profiles and .minecraft, Fabric): reads every mod jar, finds problems (wrong Minecraft version, missing required mods, the same mod twice, mods that… | 631 | 2 | 0 |
| `services/mod-basket.ts` | Works out a basket of mods: the chosen ones, what they need (two levels deep), what you already have, and which file of each to download. | 87 | 1 | 1 |
| `services/mod-downloads.ts` | Mod downloads (Stage H2): downloads a file the owner chose in Browse mods, one at a time, with progress, retries for network trouble, and a hash check against the site: - Modrin… | 534 | 1 | 1 |
| `services/mod-finder.ts` | "Find mods that…": Claude turns the wish into a few searches, the mod sites are searched, and Claude picks and explains the best, knowing which mods the user already has. | 196 | 1 | 1 |
| `services/mod-installer.ts` | Installing a downloaded mod (Stage H2b). | 863 | 2 | 13 |
| `services/mod-sources.ts` | Mod sources (Stage H1): browse Nexus Mods (public GraphQL, no key), Modrinth (open API) and the Steam Workshop (details of items Steam has installed; searching opens Steam). | 621 | 1 | 1 |
| `services/music-duck.ts` | While a chosen game runs (Dead by Daylight by default), turn Spotify down in the Windows volume mixer, just that app, by a share you choose. | 144 | 1 | 1 |
| `services/network-info.ts` | On-demand network details for the Network tab (only polled while it's open). | 64 | 1 | 1 |
| `services/nexus-graphql.ts` | Nexus Mods' public GraphQL search (no key needed): find mods by name, or one by number. | 93 | 3 | 2 |
| `services/notes-store.ts` | userData/notes.json: lists, quick notes and memories. | 567 | 6 | 12 |
| `services/offsite-backup.ts` | Encrypted backups to a separate place (safety gate 5): another drive, a USB stick or a synced folder the user chooses. | 310 | 1 | 1 |
| `services/ollama-provider.ts` | Offline AI: a language model running on this PC through Ollama (ollama.com). | 95 | 1 | 1 |
| `services/openrgb.ts` | PC lighting through OpenRGB's SDK server (OpenRGB › SDK Server › Start server; it listens on 127.0.0.1:6742). | 738 | 2 | 3 |
| `services/os-launch.ts` | Real OS bindings for the executor (Electron main process). | 80 | 1 | 0 |
| `services/pc-modes.ts` | Entering and leaving a PC mode. | 156 | 1 | 1 |
| `services/perf-tracker.ts` | Records Alton's own performance per version (userData/perf.json; shared/perf.ts) and says when a version is clearly slower than the one before. | 80 | 2 | 13 |
| `services/phone-messages.ts` | Phone messages on the PC: the phone sends each new message here (POST /api/phone-messages). | 170 | 5 | 9 |
| `services/phone-status.ts` | The phone's latest status (battery, unread messages, next payday), from its sync. | 38 | 4 | 9 |
| `services/plugins.ts` | Plugins: JSON files in userData/plugins. | 98 | 1 | 1 |
| `services/project-folder.ts` | Writes a bigger project's files into its own folder under Documents/Alton projects. | 30 | 2 | 8 |
| `services/project-update.ts` | "Update Alton from my phone": unpack an Alton zip over the project folder, then git add, commit and push. | 208 | 3 | 4 |
| `services/projects.ts` | Keeps Alton's multi-day projects (userData/projects.json; shared/projects.ts) and starts their runs as background tasks when they're due. | 260 | 2 | 15 |
| `services/proposals.ts` | Alton's improvement ideas for itself (userData/proposals.json): made weekly from its own diagnosis and code map, then accepted, dismissed or marked done by the person. | 105 | 1 | 0 |
| `services/rdr2-batch.ts` | Set up a whole list of RDR2 mods, and keep them up to date (owner's requests). | 518 | 1 | 1 |
| `services/rdr2-installer.ts` | Setting up RDR2 mods for the owner: get the archive (Nexus, a file, or the newest download), unpack it into Alton's own staging folder with Windows' tar, plan where everything g… | 760 | 3 | 3 |
| `services/rdr2-mods.ts` | Red Dead Redemption 2 mods (see shared/rdr2.ts for how RDR2 modding works). | 366 | 1 | 1 |
| `services/regression.ts` | Daily self-test (Phase 3, item 5): a fresh copy of the project's last commit (its own DevSandbox, separate from the one chat uses), every check run in full, the result recorded … | 122 | 1 | 1 |
| `services/remote-page.ts` | The phone app (one self-contained page, served by RemoteServer). | 6 | 1 | 9 |
| `services/remote-server.ts` | Phone companion: a small web app served on the home network (off by default). | 409 | 2 | 9 |
| `services/rollback.ts` | Going back to the previous version when an update is broken. | 207 | 3 | 0 |
| `services/rota-reader.ts` | Reading a rota from pictures on the PC (1.55): Claude looks at screenshots of the user's shift app and fills in a form of shifts. | 95 | 1 | 1 |
| `services/routine-service.ts` | Saved routines (userData/routines.json) and the runner. | 287 | 1 | 3 |
| `services/safe-json.ts` | Loading Alton's data files safely. | 75 | 14 | 34 |
| `services/save-backups.ts` | Game-save backups: after a gaming session, files changed during it in the usual save folders are copied to userData/save-backups/<game>/<date-time>. | 86 | 1 | 1 |
| `services/screen-watch.ts` | Screen awareness: keeps the latest picture of what the user is looking at (never ARC itself), in memory only, so Claude can look when a question needs it. | 83 | 3 | 30 |
| `services/search-index.ts` | Search everything (Stage F): one index in main over notes, lists, goals, memories, Alton's work, chat titles, installed games and mods. | 65 | 3 | 12 |
| `services/self-change.ts` | Approval-based code changes (Phase 3, item 6): a change Alton made and checked in its development copy goes into the real project only like this: 1. | 196 | 1 | 1 |
| `services/session-guard.ts` | Keeps userData/session.json up to date while Alton runs: a heartbeat every 30 s, the work in progress (Agent Mode task, background research) and whether it quit properly. | 88 | 3 | 0 |
| `services/settings-store.ts` | Settings held in main (the source of truth), persisted to userData/settings.json, with change notifications so the tray, hotkey and renderer stay in sync. | 77 | 2 | 14 |
| `services/shift-store.ts` | Work shifts synced from the phone app (userData/shifts.json), so the PC's Claude knows the user's rota ("am I working tomorrow?", the morning briefing). | 86 | 2 | 13 |
| `services/skills.ts` | Routes commands to skills, in registration order. | 66 | 2 | 1 |
| `services/skyrim-mods.ts` | Skyrim Special Edition mods, together with Vortex (see shared/skyrim.ts for how Skyrim is modded). | 808 | 1 | 1 |
| `services/sorter-host.ts` | What the phone's routes may do with the playlist sorter. | 23 | 1 | 12 |
| `services/sorter-suggest.ts` | Suggesting songs for the playlist sorter: Claude names songs that fit what you kept (more by the same artists, and new artists in the same style), then each one is looked up on … | 148 | 1 | 1 |
| `services/sotf-installer.ts` | Sons of the Forest: a mod list, updates, and installing (see shared/sotf.ts for the layout). | 909 | 1 | 1 |
| `services/sotf-mods.ts` | Sons of the Forest mods through RedLoader (see shared/sotf.ts for the layout). | 264 | 1 | 2 |
| `services/spotify.ts` | Spotify for the playlist sorter: sign in once (PKCE, no password and no secret key ever touches Alton), read playlists and liked songs, search, and make a new private playlist. | 515 | 1 | 1 |
| `services/startup-apps.ts` | What starts with Windows: the Run keys and Startup folders, with the on/off state Task Manager keeps (StartupApproved: an odd first byte means off). | 49 | 1 | 0 |
| `services/steam-watch.ts` | Steam downloads: which games are updating (from the app manifests), and a watcher that does something (shut down, sleep, or just tell the user) once they've all finished. | 196 | 2 | 14 |
| `services/storage-info.ts` | Storage helpers: recent downloads and on-demand folder sizes (time-boxed). | 119 | 2 | 2 |
| `services/system-actions.ts` | OS actions beyond launching: closing apps, volume, media keys, folders, file search, timers and locking. | 330 | 10 | 5 |
| `services/system-stats.ts` | Stage 2: a basic snapshot from `os` (CPU, memory, uptime). | 76 | 3 | 34 |
| `services/task-manager.ts` | Full process list for the Task Manager tab, grouped by app. | 48 | 3 | 1 |
| `services/telemetry.ts` | Live telemetry. | 374 | 2 | 14 |
| `services/timer-service.ts` | Timers & reminders: persisted to userData/timers.json so they survive restarts. | 187 | 4 | 19 |
| `services/tool-outcomes.ts` | userData/tool-outcomes.json (see shared/tool-outcomes.ts). | 31 | 1 | 0 |
| `services/toolbox.ts` | Assorted local abilities for Claude: tidy a folder (with undo), search inside documents, check Minecraft mods, optimisation tips and a quick benchmark. | 542 | 1 | 3 |
| `services/usage-tracker.ts` | Records what Claude costs, per day and per feature (userData/usage.json), and warns once when the month passes 80% and 100% of the user's limit. | 147 | 2 | 13 |
| `services/usual-use.ts` | Samples what's running every 10 minutes and keeps each app's normal in userData/usual-use.json. | 43 | 2 | 12 |
| `services/vortex-sync.ts` | Keeping Vortex in step with Alton, through Vortex's own command line (Vortex.exe --get / --set), only while Vortex and the game are closed, after backing up Vortex's state: - mo… | 771 | 1 | 0 |
| `services/wallpapers.ts` | Windows desktop wallpapers: list the user's previous ones (and Windows' own) with previews, and set one when the user taps it in Settings › Appearance. | 86 | 1 | 1 |
| `services/weather.ts` | Weather from Open-Meteo: place search (geocoding) and forecast. | 224 | 2 | 1 |
| `services/whisper.ts` | Local speech-to-text with Whisper (Transformers.js + onnxruntime on the CPU). | 299 | 1 | 1 |
| `services/win-processes.ts` | Fast per-app CPU on Windows. | 121 | 4 | 3 |
| `services/windows.ts` | Reading and moving app windows (Windows' own user32). | 145 | 2 | 0 |
| `services/work-tool.ts` | Work in Alton's PC chat (1.55): the rota, pay per shift, and changes to shifts and at-work notes. | 232 | 3 | 2 |
| `services/workflows.ts` | Alton's memory of how it did things (userData/workflows.json; shared/workflows.ts). | 78 | 2 | 12 |
| `services/zip.ts` | A tiny read-only zip reader (mod .jar files): list entries and read one, using Node's zlib. | 63 | 1 | 0 |
| `tray.ts` | System-tray icon: click toggles the window; menu has Show/Hide, compact, mute, settings, quit. | 110 | 1 | 0 |
| `window-state.ts` | Returns saved bounds if they are still on a connected display; otherwise null (centre). | 70 | 2 | 12 |

## src/renderer: PC app: the window (React UI)

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `App.tsx` | — | 324 | 1 | 0 |
| `components/core/avatarKit.ts` | Shared bits for the avatars: moods (pleased / confused), the user's motion setting, and colour helpers. | 80 | 10 | 17 |
| `components/core/bgMotion.ts` | Moving backgrounds: a light canvas layer over the painted (still) background. | 354 | 2 | 4 |
| `components/core/BootSequence.tsx` | Should the boot sequence play? | 154 | 2 | 1 |
| `components/core/codeRing.ts` | Draws the avatar on the canvas until the returned function is called. | 300 | 2 | 4 |
| `components/core/CoreCanvas.tsx` | — | 60 | 1 | 4 |
| `components/core/CoreCode.tsx` | — | 44 | 1 | 4 |
| `components/core/CoreDisplay.tsx` | The central core: canvas rings + HTML readout + SVG leader lines. | 302 | 4 | 4 |
| `components/core/CoreEngine.tsx` | React wrapper for the canvas engines (wave, swarm, orb, head). | 52 | 1 | 4 |
| `components/core/CoreFace.tsx` | — | 53 | 1 | 4 |
| `components/core/CoreSphere.tsx` | — | 47 | 1 | 4 |
| `components/core/DevStateSwitcher.tsx` | Development-only: force the assistant state to review the core's motion. | 76 | 1 | 0 |
| `components/core/engines.ts` | Four more avatars, drawn on canvas without React (so the phone app can use them too): a sound-wave line, a particle swarm, a liquid orb and a 3D wireframe head. | 363 | 2 | 4 |
| `components/core/face.ts` | Draws the avatar on the canvas until the returned function is called. | 364 | 2 | 4 |
| `components/core/geometry.ts` | Polar helpers. | 14 | 1 | 4 |
| `components/core/motion.ts` | Pure motion model for the core. | 88 | 2 | 16 |
| `components/core/rings.ts` | The classic rings, drawn until the returned function is called (framework-free). | 353 | 2 | 4 |
| `components/core/spaceArt.ts` | Realistic space backgrounds, painted once onto a canvas (no animation, so no battery cost): stars with real colours and brightness spread, noise-based nebulae, shaded planets wi… | 869 | 2 | 3 |
| `components/core/sphere.ts` | Draws the avatar on the canvas until the returned function is called. | 378 | 2 | 4 |
| `components/hud/AgentPanel.tsx` | Agent Mode card (bottom right): the task, progress, Stop, and its questions. | 202 | 1 | 0 |
| `components/hud/Ambient.tsx` | Weather and seasons behind the HUD: rain or snow falling, frost on the edges when it's cold, a warm glow around sunset, and snow all through December. | 157 | 1 | 0 |
| `components/hud/ApprovalCards.tsx` | "yes"/"no" typed or said while a card is waiting answers the oldest one. | 78 | 6 | 15 |
| `components/hud/Background.tsx` | Grid + vignette (CSS) and a sparse drifting particle field (canvas). | 172 | 2 | 3 |
| `components/hud/CommandPalette.tsx` | Ctrl+K (EXPANSION-PLAN.md, Stage C): go to any section or settings page, run a quick action, or search every setting. | 300 | 1 | 2 |
| `components/hud/CompactView.tsx` | The 420×120 always-on-top pill: core + one-line status + command input. | 172 | 1 | 0 |
| `components/hud/DesktopWidget.tsx` | The desktop widget window (#widget): see-through, clicks pass through except on tiles. | 661 | 2 | 4 |
| `components/hud/DownloadChip.tsx` | "⬇ Download 45% · 32 MB/s" in the top bar while download mode is on; click to end it. | 46 | 2 | 2 |
| `components/hud/DropZone.tsx` | Drag files anywhere onto ARC to attach them to the next message. | 54 | 1 | 0 |
| `components/hud/GamingChip.tsx` | "🎮 Gaming" in the top bar while gaming mode is on; click to end it. | 20 | 2 | 2 |
| `components/hud/OpenMicChip.tsx` | "MIC ON" in the top bar while open mic is listening; click to switch it off. | 21 | 2 | 2 |
| `components/hud/Palette.tsx` | — | 55 | 2 | 2 |
| `components/hud/QuickActions.tsx` | Home's quick actions (EXPANSION-PLAN.md, Stage C): what's waiting for you, and one-click shortcuts. | 68 | 1 | 3 |
| `components/hud/RingingBanner.tsx` | "Time's up" banner over every tab, with Dismiss (focused, so Enter works) and Snooze. | 73 | 2 | 0 |
| `components/hud/Screensaver.tsx` | Main → "show/hide the screensaver" (detail: boolean). | 86 | 1 | 0 |
| `components/hud/SetupGuide.tsx` | Settings › Advanced › Run setup again. | 324 | 2 | 3 |
| `components/hud/Sidebar.tsx` | The sidebar (EXPANSION-PLAN.md, Stage C): every section grouped (Home, Assistant, Alton's work, Life, PC, Games), collapsible to icons, with search and settings at the bottom. | 153 | 1 | 1 |
| `components/hud/SpendChip.tsx` | Claude spending this month in the top bar, with a bar towards the monthly limit. | 90 | 2 | 2 |
| `components/hud/StatusBar.tsx` | — | 55 | 2 | 1 |
| `components/hud/SuggestionToast.tsx` | Alton speaks up (Settings › General › Offer help unprompted). | 78 | 1 | 0 |
| `components/hud/TabBar.tsx` | Ctrl/Cmd+1…9 jumps to a section from anywhere. | 47 | 2 | 2 |
| `components/hud/TimerChip.tsx` | Next timer's countdown beside the clock, visible from every tab. | 45 | 3 | 2 |
| `components/hud/TopBar.tsx` | — | 101 | 1 | 1 |
| `components/hud/UpdateChip.tsx` | "Update ready" in the top bar once a new version has downloaded. | 20 | 2 | 2 |
| `components/hud/WindowControls.tsx` | — | 54 | 3 | 2 |
| `components/input/CommandInput.tsx` | Clipboard shortcut: show the saved prompts for the copied text (detail = the text). | 370 | 4 | 5 |
| `components/input/slashCommands.ts` | A saved prompt as a slash command. | 157 | 2 | 6 |
| `components/input/SlashPalette.tsx` | — | 48 | 1 | 5 |
| `components/orbit/OrbitShell.tsx` | The orbit layout (EXPANSION-PLAN.md, stage X: the owner's pick, "Mix" in LAYOUT-OPTIONS.md). | 834 | 1 | 1 |
| `components/orbit/TodayGlance.tsx` | Today in the orbit layout: a glance, not a dashboard (owner's pick: "few big things"). | 309 | 1 | 1 |
| `components/panels/ActivityLogPanel.tsx` | — | 51 | 1 | 3 |
| `components/panels/AgendaPanel.tsx` | "in 25 min", "in 2h 05m", "in 3 days". | 148 | 3 | 7 |
| `components/panels/Chip.tsx` | — | 37 | 27 | 20 |
| `components/panels/CleanupPanel.tsx` | A scan run elsewhere ("free up space" by voice) shows here when the tab opens. | 254 | 2 | 15 |
| `components/panels/ClipboardPanel.tsx` | Recent copies: click one to copy it again. | 125 | 1 | 0 |
| `components/panels/GoalsPanel.tsx` | Long-term goals with progress bars. | 91 | 1 | 0 |
| `components/panels/Icon.tsx` | — | 57 | 2 | 2 |
| `components/panels/InboxPanel.tsx` | Newest messages from the connected email account (read-only). | 81 | 1 | 3 |
| `components/panels/NowPlayingPanel.tsx` | What's playing in Spotify / a browser / any media app, with transport buttons. | 67 | 1 | 3 |
| `components/panels/Panel.tsx` | Parent container that staggers its Panels in by 60ms. | 53 | 27 | 21 |
| `components/panels/RingGauge.tsx` | Thin segmented arc gauge (270° sweep) with a centred readout. | 82 | 2 | 0 |
| `components/panels/SegmentBar.tsx` | Segmented HUD bar. | 41 | 6 | 3 |
| `components/panels/ShiftsPanel.tsx` | Work shifts synced from the phone app: what's next, and hours this week. | 82 | 1 | 3 |
| `components/panels/Sparkline.tsx` | Responsive SVG line chart; stroke width stays crisp at any size. | 100 | 3 | 3 |
| `components/panels/Stat.tsx` | Small label-over-value readout used in panel stat rows. | 34 | 6 | 3 |
| `components/panels/TimersPanel.tsx` | Live countdowns with +5 / cancel, ringing rows with Dismiss / Snooze, and quick-start. | 197 | 1 | 3 |
| `components/panels/WeekView.tsx` | Your week at a glance: shifts as bars on a timeline, plus hours per week. | 75 | 1 | 3 |
| `components/settings/AiSection.tsx` | Provider, model and API key. | 280 | 1 | 3 |
| `components/settings/CalendarSection.tsx` | Connect a calendar by its private iCal address (stored encrypted in main). | 136 | 1 | 3 |
| `components/settings/controls.tsx` | Settings controls now live in the shared component kit (components/ui). | 3 | 19 | 3 |
| `components/settings/DeskSection.tsx` | Settings › Appearance › Desktop & taskbar: the widget (with a live preview) and the taskbar features. | 289 | 1 | 3 |
| `components/settings/DiscordSection.tsx` | Discord: a channel webhook, so Alton can post messages you approve. | 61 | 1 | 3 |
| `components/settings/EmailSection.tsx` | Any email account over IMAP (read-only, stored encrypted). | 119 | 1 | 3 |
| `components/settings/GamingTab.tsx` | — | 327 | 1 | 3 |
| `components/settings/HotkeyRecorder.tsx` | Display form: "CommandOrControl+Space" → "Ctrl + Space". | 104 | 1 | 4 |
| `components/settings/KeysTab.tsx` | Settings › Keys: every key and private link in one place. | 216 | 1 | 3 |
| `components/settings/OtherTabs.tsx` | Screen, clipboard and health awareness; initiative, learning and Agent Mode. | 1242 | 1 | 3 |
| `components/settings/PersonalityTab.tsx` | — | 219 | 1 | 3 |
| `components/settings/PhoneMsgsSection.tsx` | Settings › Connections › Phone messages: reading the phone's messages aloud on the PC. | 63 | 1 | 3 |
| `components/settings/PrivacyTab.tsx` | Privacy & permissions: everything Alton can see or do, in one place, plus what it did. | 659 | 2 | 3 |
| `components/settings/PromptsSection.tsx` | Settings › Smart › Saved prompts: your own slash commands. | 138 | 1 | 3 |
| `components/settings/QrCode.tsx` | A QR code drawn as SVG squares (no HTML injection). | 40 | 2 | 3 |
| `components/settings/SectionsTab.tsx` | Settings › Sections: every part of Alton, one tap away at any window size. | 64 | 1 | 3 |
| `components/settings/SettingsPanel.tsx` | Settings window: a page list on the left (with search across every setting), the page on the right. | 395 | 2 | 3 |
| `components/settings/SmartHomeSection.tsx` | Smart home: a SmartThings personal access token, so Alton can control lights, plugs, heating… | 61 | 1 | 3 |
| `components/settings/SpendingSection.tsx` | Estimated Claude spending (from the token counts on each reply) and a monthly limit. | 155 | 1 | 3 |
| `components/settings/UpdatesSection.tsx` | — | 95 | 1 | 3 |
| `components/settings/VoiceSection.tsx` | Who speaks (Windows voice or Fish Audio) and the local Whisper mic. | 347 | 1 | 3 |
| `components/settings/VoiceTraining.tsx` | Voice training: read phrases out loud; whatever the speech model gets wrong is learnt as a correction ("necklion" → "Lunar Client") and fixed in everything you say from then on. | 214 | 1 | 3 |
| `components/tabs/AppsTab.tsx` | — | 386 | 1 | 0 |
| `components/tabs/BrowseTab.tsx` | Games › Browse mods (Stage H1/H2): search Nexus Mods, Modrinth and the Steam Workshop for an installed game, read a mod's details (description, files, what it needs), and downlo… | 1043 | 4 | 4 |
| `components/tabs/ChatTab.tsx` | — | 309 | 1 | 0 |
| `components/tabs/CleanTab.tsx` | Games › Clean Mods (Stage J): look through a game's folder, tick mod files, and move them to quarantine. | 378 | 1 | 1 |
| `components/tabs/Columns.tsx` | The 3 / 6 / 3 HUD grid. | 36 | 12 | 9 |
| `components/tabs/HardwareTab.tsx` | — | 346 | 1 | 0 |
| `components/tabs/InstalledGames.tsx` | Games › Installed mods: the Cyberpunk (Vortex) and Minecraft lists, folded in from their own screens. | 281 | 1 | 1 |
| `components/tabs/InstalledTab.tsx` | Games › Installed mods (Stage H3): the mods Alton installed through Browse mods (its own records: update, switch off and on, take out), the ones the Red Dead tool set up, and th… | 416 | 1 | 1 |
| `components/tabs/LibraryTab.tsx` | Games › Library (Stage G): every installed game from every store, in the orbit look. | 219 | 1 | 1 |
| `components/tabs/LifeTab.tsx` | Life on the PC (EXPANSION-PLAN.md, Stage D2b), in the orbit look: no boxes, big glances at the top (payday, next shift, sleep), then one area at a time. | 1251 | 1 | 2 |
| `components/tabs/LightsTab.tsx` | — | 528 | 1 | 0 |
| `components/tabs/MinecraftTab.tsx` | Minecraft tab: Lunar Client / .minecraft mods, problems, Modrinth updates and fixes. | 316 | 1 | 1 |
| `components/tabs/ModsTab.tsx` | Mods tab: Cyberpunk 2077 mods from Vortex, updates from Nexus Mods. | 1192 | 1 | 1 |
| `components/tabs/NetworkTab.tsx` | — | 250 | 1 | 0 |
| `components/tabs/NotesTab.tsx` | — | 472 | 1 | 0 |
| `components/tabs/OverviewTab.tsx` | Overview panels that can be hidden (Settings › Appearance › Dashboard). | 337 | 2 | 3 |
| `components/tabs/PlayInTime.tsx` | Life › Guitar tuner: strum along to a beat on screen and see how close you were. | 129 | 1 | 0 |
| `components/tabs/Rdr2List.tsx` | "Set up a list" and "Check for updates" on the Red Dead page. | 332 | 3 | 1 |
| `components/tabs/Rdr2Setup.tsx` | "Set up a mod" on the Red Dead page: get a mod (Nexus link, newest download, or a file), see exactly what goes where, then Install. | 323 | 1 | 0 |
| `components/tabs/Rdr2Tab.tsx` | Red Dead Redemption 2 mods (Games › Red Dead mods), in the orbit look. | 332 | 1 | 0 |
| `components/tabs/registry.ts` | — | 65 | 7 | 5 |
| `components/tabs/RoutinesTab.tsx` | — | 902 | 1 | 2 |
| `components/tabs/SkyrimTab.tsx` | Skyrim Special Edition mods (Games › Skyrim mods), in the orbit look. | 323 | 1 | 0 |
| `components/tabs/SorterTab.tsx` | Life › Playlist sorter: go through an old Spotify playlist one song at a time, keep or skip each (swipe, arrow keys or buttons), let Alton suggest more songs in the same style, … | 880 | 1 | 1 |
| `components/tabs/SotfTab.tsx` | Sons of the Forest mods (Games › Sons of the Forest), in the orbit look. | 223 | 1 | 0 |
| `components/tabs/StorageTab.tsx` | — | 184 | 1 | 0 |
| `components/tabs/SystemTab.tsx` | — | 275 | 1 | 0 |
| `components/tabs/TasksTab.tsx` | — | 445 | 1 | 0 |
| `components/tabs/TryTab.tsx` | New features: what to try, how, and whether it worked. | 81 | 1 | 1 |
| `components/tabs/TunerTab.tsx` | Life › Guitar tuner: listens through the microphone while this page is open and shows which string you played and whether to tighten or loosen it. | 199 | 1 | 0 |
| `components/tabs/WorkTab.tsx` | Alton's work (EXPANSION-PLAN.md, Stage D1): background tasks and projects (the same ones the chat tools manage), Agent Mode, and approvals, in one place. | 748 | 1 | 2 |
| `components/transcript/CommandCard.tsx` | Inline transcript card for an action ARC runs: "▸ LAUNCHING · Visual Studio Code". | 123 | 1 | 6 |
| `components/transcript/ConsolePanel.tsx` | — | 69 | 1 | 3 |
| `components/transcript/JourneyMapCard.tsx` | A small glowing route map for "how long to get to…": the route on a dark grid, home and destination marked, with the time to allow. | 103 | 1 | 6 |
| `components/transcript/Markdown.tsx` | ARC's replies: Markdown (no raw HTML), HUD-styled, links open in the browser. | 106 | 1 | 6 |
| `components/transcript/Transcript.tsx` | Put text in the message box (Edit on your last message). | 360 | 4 | 6 |
| `components/transcript/Typewriter.tsx` | Reveals streamed text at ~20ms/char. | 71 | 2 | 6 |
| `components/ui/Button.tsx` | Alton's one button (Stage B kit): the HUD button look, four variants, two sizes, an optional icon, and a busy state that keeps its width and tells screen readers it's working. | 48 | 4 | 6 |
| `components/ui/ConfirmDialog.tsx` | In-app confirmation (Stage B kit), replacing the browser's plain confirm() pop-up: a proper dialog in Alton's look, keyboard and screen-reader friendly, with an optional "type t… | 139 | 12 | 7 |
| `components/ui/controls.tsx` | The settings search text; rows that don't match hide themselves. | 221 | 3 | 5 |
| `components/ui/index.ts` | Alton's shared component kit (EXPANSION-PLAN.md, Stage B). | 6 | 0 | 0 |
| `components/ui/States.tsx` | Nothing to show yet (Stage B kit): what this is, and what to do next. | 73 | 2 | 3 |
| `components/weather/PlaceSearch.tsx` | Town search → pick a result → saved as settings.weatherPlace (only its coordinates leave the PC). | 89 | 2 | 3 |
| `components/weather/WeatherChip.tsx` | "☁ 9°" beside the clock; hidden until a town is set and a reading exists. | 25 | 1 | 1 |
| `components/weather/WeatherIcon.tsx` | — | 43 | 4 | 6 |
| `components/weather/WeatherPanel.tsx` | Live weather for the saved town (Open-Meteo), with an inline town search when none is set. | 166 | 1 | 3 |
| `emergency.ts` | "Stop everything": Agent Mode, a running routine, speech, listening and open mic. | 17 | 2 | 15 |
| `env.d.ts` | / <reference types="vite/client" /> | 11 | 0 | 0 |
| `hooks/useAppCommands.ts` | Handles requests from the main process (global hotkey, tray menu). | 174 | 2 | 5 |
| `hooks/useAvatarLife.ts` | Keeps the avatars alive: movement setting, music pulsing (only while music plays), and moods: pleased when an action or Agent Mode task works, confused when it didn't follow. | 54 | 1 | 0 |
| `hooks/useClock.ts` | Current time, re-rendering every `intervalMs`. | 12 | 12 | 12 |
| `hooks/useElementSize.ts` | — | 19 | 1 | 4 |
| `hooks/useFakeAudio.ts` | Speech-like amplitude from layered sines, so `listening` and `speaking` look alive before real audio exists. | 38 | 1 | 1 |
| `hooks/useGreeting.ts` | Header salutation for the current time of day (the personality adds the title). | 20 | 2 | 5 |
| `hooks/usePersona.ts` | The active personality plus how it addresses you ("sir", your first name, or nothing). | 9 | 3 | 5 |
| `hooks/usePoll.ts` | Fetch now and then every `ms` while mounted (i.e. | 25 | 1 | 0 |
| `hooks/useReducedMotion.ts` | True when motion should be reduced: the Settings override wins, else the OS preference. | 19 | 7 | 7 |
| `hooks/useTelemetry.ts` | Feeds systemStore from the main process: static machine info once, then live stats every ~2s (main pauses them while the window is hidden). | 22 | 1 | 0 |
| `hooks/useTween.ts` | Eases a number toward `target` so telemetry values glide instead of jumping. | 50 | 6 | 5 |
| `hooks/useWindowState.ts` | Tracks maximised / compact state (title-bar glyph, shell radius, compact layout). | 18 | 1 | 0 |
| `lib/attachments.ts` | A file ready to send (pictures shrunk), or a plain reason it can't be. | 72 | 2 | 15 |
| `lib/format.ts` | Threshold tone for a 0–100 load/usage value. | 42 | 13 | 16 |
| `lib/frame.ts` | One shared frame clock for the decorative animations, at most 30 a second. | 36 | 8 | 6 |
| `lib/name.ts` | The assistant's name for interface text ("Alton"), from Settings › General. | 7 | 11 | 8 |
| `lib/navigation.ts` | Alton's navigation (EXPANSION-PLAN.md, Stage C): sidebar groups for every section, settings pages grouped under headings, and the Ctrl+K search over sections, settings and quick… | 110 | 4 | 4 |
| `lib/tunerMic.ts` | Listens to the microphone for the tuner and reports a steady pitch about ten times a second. | 94 | 2 | 0 |
| `main.tsx` | — | 34 | 0 | 0 |
| `mocks/dashboard.ts` | Sample data for panels whose real sources need an online service or account access (calendar) or haven't been built yet (routine execution). | 106 | 0 | 0 |
| `mocks/telemetry.ts` | Mock telemetry (SystemStats-shaped). | 87 | 0 | 1 |
| `session.ts` | — | 72 | 1 | 1 |
| `stores/agentStore.ts` | Keep the store in step with main, and narrate starts, questions and endings. | 79 | 5 | 16 |
| `stores/appsStore.ts` | Renderer view of userData/apps.json (main owns the file). | 53 | 3 | 15 |
| `stores/assistantStore.ts` | Non-reactive read for render loops (no React re-render per frame). | 62 | 15 | 16 |
| `stores/calendarStore.ts` | `remind(text)`: a heads-up before an event (shown and spoken like ARC's other lines). | 40 | 5 | 7 |
| `stores/chatsStore.ts` | The saved-chats list (main owns it; this mirrors it). | 16 | 6 | 15 |
| `stores/clipboardStore.ts` | `alert(text)`: a PC health heads-up, shown (and spoken) as the assistant's line. | 16 | 2 | 0 |
| `stores/composerStore.ts` | Files and pictures waiting to be sent with the next message. | 36 | 2 | 5 |
| `stores/conversationStore.ts` | The active personality and how it addresses you, read outside React. | 771 | 27 | 15 |
| `stores/emailStore.ts` | — | 17 | 4 | 4 |
| `stores/gamingStore.ts` | Gaming mode is on and ARC should stay silent (no speech, sounds or wake word). | 19 | 7 | 24 |
| `stores/mediaStore.ts` | — | 10 | 5 | 4 |
| `stores/notesStore.ts` | — | 18 | 3 | 0 |
| `stores/routinesStore.ts` | Mirror of main's RoutineService. | 69 | 3 | 15 |
| `stores/settingsStore.ts` | Keep in sync with changes made elsewhere (tray menu, main process). | 29 | 52 | 26 |
| `stores/systemStore.ts` | — | 45 | 12 | 16 |
| `stores/timersStore.ts` | Mirror of main's TimerService (main owns the clock and persistence). | 50 | 5 | 6 |
| `stores/uiStore.ts` | — | 90 | 33 | 24 |
| `stores/updatesStore.ts` | — | 17 | 3 | 5 |
| `stores/voiceStore.ts` | — | 23 | 8 | 15 |
| `stores/weatherStore.ts` | Mirror of main's WeatherService (main fetches, caches and refreshes every 15 min). | 28 | 7 | 5 |
| `themes/themes.ts` | Swaps CSS variables only — components never change. | 22 | 4 | 7 |
| `voice/alarm.ts` | Timer alarm: a bright two-tone chime repeating every ~1.4 s while any timer is ringing, for at most two minutes. | 62 | 2 | 3 |
| `voice/arcActions.ts` | Carry out a command for ARC itself; the message is what ARC says back. | 142 | 1 | 15 |
| `voice/fishSpeech.ts` | Plays replies in the Fish Audio voice: clips are fetched one sentence-group ahead of playback, so speech starts after the first short clip arrives. | 164 | 1 | 16 |
| `voice/mic.ts` | Decides when the user has finished talking, from per-frame loudness (RMS). | 110 | 3 | 18 |
| `voice/musicLevel.ts` | The level of whatever the PC is playing (Spotify, YouTube…), for avatars that pulse to music. | 56 | 2 | 4 |
| `voice/providers.ts` | The Windows (Web Speech) voice. | 74 | 2 | 15 |
| `voice/sfx.ts` | Sound effects synthesised with Web Audio: no audio files to ship or license. | 73 | 6 | 24 |
| `voice/useSfx.ts` | Sound-effect hook (mute via Settings › Voice › Sound effects). | 7 | 0 | 0 |
| `voice/useSpeechInput.ts` | Mic button: click to talk (stops when you pause), or hold and release to send. | 167 | 4 | 15 |
| `voice/useSpeechOutput.ts` | Stop whatever ARC is saying (e.g. | 149 | 6 | 15 |
| `voice/useWakeWord.ts` | A request was just spoken (push-to-talk counts too). | 233 | 5 | 15 |
| `voice/wakeWord.ts` | Spellings Whisper may use for the assistant's name ("ARC" → arc, ark, a r c). | 182 | 1 | 17 |

## src/shared: Shared logic (pure, tested)

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `agent.ts` | Agent Mode: Alton operates the PC (screen, mouse, keyboard) to finish a task. | 319 | 10 | 51 |
| `ambient.ts` | The HUD's ambient look: weather you can see, colours that follow the time of day, and seasonal touches. | 53 | 2 | 1 |
| `app-controls.ts` | Reading an app's buttons, boxes and text (Windows UI Automation) as a short outline, so Alton can tell what's ticked, selected or greyed out instead of guessing from a picture. | 90 | 2 | 1 |
| `arcCommands.ts` | Commands that control ARC itself ("new chat", "open notes", "start gaming mode"…). | 219 | 3 | 45 |
| `attachments.ts` | Files and pictures added to a chat message. | 57 | 6 | 122 |
| `audit.ts` | One entry in Alton's action history (Settings › Privacy). | 9 | 4 | 48 |
| `auto-docs.ts` | Automatic documentation (Phase 3, item 8): Alton writes its own docs from its code, so they never drift. | 105 | 1 | 2 |
| `auto-restart.ts` | When the PC app may restart itself to put a downloaded update in. | 18 | 1 | 1 |
| `backdrops.ts` | Backgrounds for the PC (and their ids, shared with the phone): space scenes painted by spaceArt.ts over CSS (src/shared/space-backdrops.css), and the phone's original CSS backgr… | 36 | 5 | 122 |
| `basket.ts` | Picking several mods (Stage I): the basket works out what's needed, then everything is downloaded in one go. | 64 | 4 | 44 |
| `bg-tasks.ts` | Background tasks (Phase 4): work Alton does on its own while you carry on: research now, and longer projects later. | 239 | 7 | 53 |
| `big-project.ts` | A bigger project: one finished piece of work, split into steps done by specialists, checked by a reviewer who can send steps back once, then written up. | 162 | 5 | 53 |
| `brain.ts` | The central engine for each message: one place that works out how to answer it, from everything Alton knows. | 50 | 2 | 31 |
| `calendar.ts` | Calendar: read-only, from a calendar's private iCal address (Google Calendar's "Secret address in iCal format"). | 101 | 14 | 77 |
| `catchup.ts` | "While you were away": a short catch-up when the PC starts, wakes or is unlocked (and on the phone after 30+ minutes). | 38 | 1 | 1 |
| `chats.ts` | Saved conversations ("chats"), like ChatGPT's sidebar. | 115 | 12 | 122 |
| `chord-check.ts` | Listening to a strummed chord: which of its notes ring, which are missing and what else is sounding. | 204 | 3 | 1 |
| `clean-mods.ts` | Clean Mods (Stage J): sort a game folder's files into mod / likely mod / unknown / game file / your data, so mod leftovers can be moved into quarantine (never deleted). | 220 | 4 | 45 |
| `cleanup.ts` | "Free up space": known-safe places to clear, sized first, cleared only when the user ticks them and confirms. | 69 | 4 | 44 |
| `clipboard.ts` | Recent copied text (kept in memory only; cleared when ARC quits). | 72 | 5 | 46 |
| `code-map.ts` | Source code analysis (Phase 3, item 2): a map of Alton's own code from its files, so it can answer "where is X done?", "what uses this?", "what would a change here affect?", "wh… | 186 | 2 | 17 |
| `commands.ts` | Command pipeline contracts: AI raw intent -> canonIntent() -> CanonicalCommand -> executor -> CommandResult. | 276 | 16 | 122 |
| `commitments.ts` | Things you've promised ("I'll send Sam the invoice by Friday"): kept with who it's for and when it's due, so Alton can say what's overdue or due soon and mention it once. | 213 | 8 | 61 |
| `compat.ts` | Will this mod work with my game? | 378 | 9 | 50 |
| `confidence.ts` | Knowing when an answer needs checking: questions about facts that change (prices, opening times, "latest", news, results, release dates, delays…) get a note to look them up firs… | 49 | 4 | 127 |
| `context.ts` | Alton's one picture of what's going on right now, built from everything it already knows (the app in front, gaming, music, the next calendar event, unread email, timers, today's… | 78 | 1 | 1 |
| `cpcrash.ts` | Cyberpunk crashes while playing: reads the crash reports AppearanceRuntimePlugin writes (red4ext\plugins\AppearanceRuntimePlugin\Logs\crash-*.txt: where it crashed and which mod… | 268 | 2 | 46 |
| `cpdeps.ts` | Cyberpunk mod dependencies: what each installed mod needs (Nexus Mods' own "Requirements" list, the one Vortex's health check reads) and which of those aren't installed. | 179 | 5 | 48 |
| `cpfix.ts` | Fixing Cyberpunk launch problems by itself: what to do about a crashing RED4ext plugin or a failing REDmod deploy, and editing RED4ext's ignore list. | 147 | 2 | 44 |
| `cplaunch.ts` | "Why won't Cyberpunk start?": reads RED4ext's launch logs (one per launch), the plugins' file dates and the redscript log, and says where launches stop, which plugin is older th… | 212 | 3 | 45 |
| `cpmods.ts` | Cyberpunk 2077 mods: what Vortex has installed (from its mod folder names), what Nexus Mods says is newest, and which ones have updates. | 207 | 4 | 46 |
| `cpoutdated.ts` | "Remove outdated mods": Vortex mods with real evidence they don't work on the current game version (not just "old"): RED4ext plugins older than the update, REDmods whose scripts… | 144 | 3 | 44 |
| `cprecommend.ts` | Cyberpunk mod recommendations: Nexus Mods' trending, newly updated and newly added mods, plus the user's tracked mods, minus what's installed, ranked for this user. | 123 | 2 | 44 |
| `design-tokens.ts` | Alton's design tokens, shared by the PC app and the phone companion (EXPANSION-PLAN.md, Stage B): the theme palettes (11 colour roles each), light variants derived from them, sp… | 316 | 4 | 122 |
| `desk.ts` | Desktop widget and taskbar: settings, the data the windows show (one snapshot pushed from main), and the pure decisions (layout, snapping, overlay badge, taskbar progress, tray … | 379 | 9 | 125 |
| `dev-roadmap.ts` | Development roadmap management (Phase 3, item 7): Alton reads its own plan (ROADMAP.md in the project: phases with ✅ done / 🔶 part-done / ⬜ to-do items), knows where it's up to… | 99 | 1 | 1 |
| `diagnostics.ts` | Phone health check: the readings from the Android app, turned into plain words and the things worth fixing (with how). | 123 | 3 | 1 |
| `disagree.ts` | Constructive disagreement (Phase 5, item 5): Alton isn't a yes-man. | 24 | 3 | 126 |
| `drift.ts` | Noticing changes nobody asked for: a sudden big drop or jump in what's installed in the game folder (e.g. | 51 | 1 | 1 |
| `email.ts` | Email (any provider over IMAP, read-only). | 47 | 10 | 70 |
| `features.ts` | What Alton on the phone can do and where each thing lives, for the Settings search box and for "what can you do?" (the alton_features tool). | 325 | 2 | 7 |
| `game-library.ts` | The game library (EXPANSION-PLAN.md §3.1, Stage G): every installed game from every store, kept between scans so moves, updates and uninstalls can be noticed. | 285 | 8 | 48 |
| `game-mix.ts` | Turning the music down while a chosen game runs (so small game sounds can be heard). | 24 | 1 | 1 |
| `game-updates.ts` | Which updated games to warn about: any with mods, once per new version. | 23 | 1 | 2 |
| `gaming.ts` | Gaming mode: spot a running game, then boost and quieten the PC until it closes. | 128 | 8 | 53 |
| `goal-ops.ts` | Goals editable on the phone too (EXPANSION-PLAN.md, stage E). | 46 | 4 | 62 |
| `guitar.ts` | Help for learning guitar: chord shapes drawn as text, a practice plan for your level, and a practice log with a streak. | 307 | 9 | 63 |
| `hardware.ts` | Engine Room: Alton's own hardware page. | 166 | 5 | 45 |
| `headsups.ts` | Watch heads-ups: notifications the phone app schedules so a paired watch (e.g. | 331 | 1 | 3 |
| `health.ts` | PC health alerts: things worth a heads-up, with cool-downs so they don't nag. | 115 | 2 | 44 |
| `humour.ts` | Context-sensitive humour (Phase 5, item 2): Alton's humour setting is a ceiling, not a rule. | 54 | 4 | 47 |
| `initiative.ts` | Independent initiative: small, rule-based suggestions Alton offers unprompted. | 373 | 6 | 47 |
| `injection.ts` | Spotting instructions hidden in outside content (emails, web pages, documents, files, the clipboard, messages, calendar invites) before it reaches the AI: invisible characters a… | 105 | 3 | 38 |
| `intended.ts` | Intended against actual changes for Alton's own automated jobs (safety gate 2). | 128 | 3 | 17 |
| `ipc-trust.ts` | Which pages may use Alton's IPC: only Alton's own interface (the built renderer file, or the dev server in a development copy). | 21 | 2 | 11 |
| `ipc.ts` | Single source of truth for renderer <-> main communication. | 2028 | 58 | 43 |
| `knowledge.ts` | Alton's personal knowledge graph: the people, places, projects, things and events the user has mentioned, and how they connect ("Will — shares shifts with — the user", "Alton — … | 171 | 3 | 33 |
| `life-edit.ts` | Editing Life data on the PC (EXPANSION-PLAN.md, Stage D2b). | 223 | 6 | 51 |
| `life-sync.ts` | Sync v2 for "Life" data (EXPANSION-PLAN.md, Stage D2a): the phone's people, payslips, price watches, reminders, and pay and sleep settings, kept the same on the PC and the phone. | 309 | 10 | 61 |
| `lights.ts` | PC lighting (RGB): colour names, brightness, and picking devices by name. | 406 | 11 | 129 |
| `loadorder.ts` | Cyberpunk 2077 archive load order. | 172 | 2 | 44 |
| `log-dedupe.ts` | Interface messages repeat (one deprecation warning filled 90% of the owner's log, and the log keeps only the last 500 lines, so real errors were pushed out). | 19 | 1 | 1 |
| `looks.ts` | Theme accent colours (kept in step with src/renderer/themes/themes.ts), so the PC can tell the phone app how to look. | 71 | 4 | 13 |
| `mail-servers.ts` | Which IMAP server goes with an email address, and how to sign in to it. | 242 | 3 | 4 |
| `mcmods.ts` | Minecraft mods (Lunar Client and .minecraft, Fabric): what each mod jar says about itself (fabric.mod.json), Fabric version ranges, and the problems that stop a modded game: mod… | 226 | 4 | 47 |
| `media.ts` | What's playing (from Windows' media controls: Spotify, browsers, media apps…). | 74 | 8 | 66 |
| `memory-tidy.ts` | Keeping Alton's memories tidy: near-duplicates are merged (the newest wording wins, since it's usually the most up to date), and memories tied to a moment ("tomorrow", "today", … | 107 | 4 | 59 |
| `messages.ts` | Phone messages (from the phone's notifications): how they're read out, grouped and summarised, on the phone and on the PC. | 149 | 7 | 11 |
| `mod-checkup.ts` | "Check all my mods": each game's own checks, gathered into one plain-words report. | 150 | 7 | 46 |
| `mod-downloads.ts` | Mod downloads (Stage H2): one list of downloads from the mod sites, with progress, retries and a hash check on every file. | 99 | 4 | 47 |
| `mod-finder.ts` | "Find mods that…" (Stage I): turning a wish like "make it more realistic" into searches, and merging what comes back. | 119 | 6 | 47 |
| `mod-install.ts` | Install plans (Stage H2b): before anything in a game changes, the owner sees where a downloaded mod would go and why, what it adds, what it would replace (kept, never overwritte… | 227 | 9 | 52 |
| `mod-keys.ts` | The CurseForge and mod.io keys: what a valid one looks like. | 30 | 3 | 44 |
| `mod-sources.ts` | Mod sources (EXPANSION-PLAN.md §3.2, Stage H1): one shape for browsing mods on Nexus Mods, Modrinth and the Steam Workshop. | 201 | 15 | 56 |
| `model-pick.ts` | Picking the Claude model for each message: the cheap, fast one for everyday requests, a stronger one (up to the user's chosen ceiling) when the message needs more thought. | 53 | 1 | 32 |
| `money.ts` | Money helpers for the phone app: payslip vs rota, a real take-home rate from past payslips, subscriptions and repeat payments, spending by category, and price watching. | 276 | 5 | 62 |
| `names.ts` | The assistant's name as it reads in a sentence: "ALTON" → "Alton" (a short all-capitals name like "ARC" or "HAL" stays as it is). | 9 | 1 | 9 |
| `notes.ts` | Lists (shopping, to-do…), quick notes, and things ARC has been asked to remember. | 168 | 12 | 71 |
| `pc-checkup.ts` | The PC check-up: what starts with Windows and whether it's worth it. | 156 | 2 | 2 |
| `pc-modes.ts` | The four PC modes: what each one changes, said before it happens. | 43 | 4 | 44 |
| `perf.ts` | Performance benchmarking (Phase 3, item 9): Alton records how fast it really is in use, per version (start-up time, time to the first word of a reply, full reply time, memory an… | 130 | 1 | 14 |
| `personal-touch.ts` | Personalised interactions (Phase 5, item 7): Alton follows up on things the person told it about. | 84 | 1 | 1 |
| `personalities.ts` | Personality is data, not code. | 283 | 17 | 126 |
| `phone-guard.ts` | The phone's side of the outside-content lock (shared/tool-guard.ts): once Alton has read messages, a calendar, a shift app or the web, actions that save, change or send somethin… | 50 | 1 | 2 |
| `phone-mods.ts` | An install plan as the phone sees it (Stage K): what would be copied, what would be moved aside, what is skipped, and whether it can go ahead. | 77 | 4 | 14 |
| `phone-sorter.ts` | The playlist sorter as the phone sees it: the song on screen and the counts, never the whole deck. | 39 | 2 | 8 |
| `phone-update.ts` | Which version the Android app should update to. | 38 | 1 | 1 |
| `phone.ts` | The phone-only app (works with the PC off): the sync format shared with the PC, and the links that hand an action to the phone's own apps (Messages, WhatsApp, Phone, Mail, Maps,… | 526 | 10 | 61 |
| `photos.ts` | Rules for the phone's photo tools: which group a picture belongs in, which ones are copies of each other, and which match a photo you picked. | 336 | 4 | 2 |
| `plan.ts` | A plan Alton makes from a chat request: a few background tasks, some waiting for earlier ones (shared/bg-tasks.ts). | 34 | 1 | 1 |
| `play-along.ts` | Play along in time: a count-in, then one strum on each beat while the chords change, and a plain account of how close each strum landed. | 134 | 3 | 1 |
| `playlist-sorter.ts` | Playlist sorter (Tinder for songs): go through an old playlist, keep or skip each song, then make a new playlist from what you kept, with suggested songs mixed in. | 452 | 8 | 49 |
| `preview.ts` | Picture cards for the pages and products a research answer links to. | 44 | 5 | 123 |
| `profile-sync.ts` | Your name, the assistant's name and its personality, kept the same on PC and phone. | 73 | 4 | 62 |
| `project-files.ts` | A bigger project's folder: the plan with where it has got to, each step's result, and simple checks on the finished piece. | 63 | 3 | 16 |
| `project-sources.ts` | Text files you attach to a bigger project, for its steps to work from. | 65 | 4 | 53 |
| `projects.ts` | Long-running projects (Phase 4, item 3): a goal Alton keeps working on over several days, e.g. | 139 | 6 | 52 |
| `prompts.ts` | Saved prompts: the user's own slash commands ("/fix", "/summarize"...). | 94 | 6 | 122 |
| `proposals.ts` | Improvement proposals (Phase 3, item 3): Alton suggests changes to itself from what it finds: problems in its own log (shared/self-diagnosis.ts), and the shape of its code (shar… | 119 | 2 | 1 |
| `rdr2-install.ts` | Setting RDR2 mods up from a downloaded archive (owner's request): work out where every file goes, from the archive's layout alone. | 516 | 7 | 55 |
| `rdr2.ts` | Red Dead Redemption 2 modding (owner's request). | 258 | 18 | 53 |
| `regression.ts` | Automated regression testing (Phase 3, item 5): each run of Alton's own checks is recorded, test by test, and compared with the run before, so a test that used to pass and now f… | 105 | 2 | 4 |
| `remote-input.ts` | Remote control from the phone: what it can send, checked, and mapped onto the PC's screen. | 63 | 3 | 8 |
| `remote-link.ts` | How a phone reaches Alton's phone server, and whether that link is encrypted. | 42 | 2 | 10 |
| `roadmap.ts` | The user's feature wish-list, seeded once into Notes as the "Alton roadmap" list (ticked = built). | 54 | 1 | 0 |
| `rollback.ts` | Rolling back a broken update: watching the first starts of a new version, and the facts needed to put the previous one back. | 94 | 2 | 1 |
| `routine-check.ts` | Checking a routine without running it: does each step have what it needs, and can the apps and websites in it be opened? | 29 | 3 | 44 |
| `routine-share.ts` | Routines as files you can pass on. | 136 | 3 | 44 |
| `routines.ts` | Routines: a named list of steps run in order with one phrase ("work mode") or a click. | 542 | 15 | 70 |
| `sandbox-rules.ts` | What Alton may change in its development copy (Phase 3, item 4). | 74 | 1 | 4 |
| `search.ts` | Search everything (EXPANSION-PLAN.md §4, Stage F): one scorer for the PC's Ctrl+K, the index in main and the phone, so they all rank results the same way. | 117 | 7 | 45 |
| `self-diagnosis.ts` | Self-diagnosis (Phase 3, item 1): Alton reads its own error log and works out what's actually wrong. | 193 | 3 | 2 |
| `session.ts` | Noticing that Alton didn't close properly last time (a power cut, Windows crashing, or Alton itself crashing), and what was interrupted. | 58 | 2 | 1 |
| `settings.ts` | Pure validation for stored settings: unknown keys dropped, wrong types replaced by defaults, so a hand-edited or corrupted settings.json can't break the app. | 325 | 1 | 30 |
| `shiftChart.ts` | Shift charts as SVG markup (shared by the PC and the phone app): a week timeline with each shift as a bar, and hours (and pay) per week. | 147 | 2 | 4 |
| `shiftFit.ts` | Open shifts and trades (e.g. | 120 | 2 | 1 |
| `shifts.ts` | Work shifts read from a screenshot of the user's rota/shift app, turned into calendar entries: one .ics file with every shift (one tap imports them all), plus a Google Calendar … | 642 | 23 | 68 |
| `skills.ts` | Plugin / skill contract. | 29 | 1 | 1 |
| `skyrim.ts` | Skyrim Special Edition modding (owner: "I don't know how to mod it, I'd love Alton to"). | 326 | 5 | 48 |
| `sleep.ts` | Sleep planner for shift work: when to wind down and be in bed before a shift's alarm, a nap before night shifts, and short gaps between shifts (UK rules give 11 hours' rest). | 134 | 3 | 3 |
| `smartthings.ts` | Smart home through Samsung SmartThings (api.smartthings.com, a personal access token). | 287 | 4 | 30 |
| `sotf.ts` | Sons of the Forest mods, the way RedLoader (the game's mod loader) lays them out: - The loader itself is `_RedLoader/` plus `version.dll` and `doorstop_config.ini` next to the g… | 249 | 6 | 48 |
| `specialists.ts` | Specialised agents (Phase 4, item 7): each background task is done by a specialist suited to it, chosen from what was asked (or named). | 111 | 6 | 56 |
| `spending.ts` | Spending from bank-app notifications ("You spent £4.20 at Tesco"). | 132 | 5 | 63 |
| `status.ts` | "Right now": what Alton is doing, why, and what it's waiting on you for, in plain words, put together from the parts that already know. | 69 | 2 | 46 |
| `sync-stamp.ts` | A short fingerprint of what the phone copies from the PC. | 9 | 1 | 1 |
| `tasks.ts` | The built-in Task Manager: processes grouped by app, like Windows Task Manager. | 277 | 7 | 48 |
| `tool-guard.ts` | Prompt-injection protection at the tool and permission level (safety gate 4). | 225 | 5 | 37 |
| `tool-levels.ts` | Every tool Alton has, with its permission level. | 115 | 3 | 37 |
| `tool-outcomes.ts` | How Alton's tools have been going: uses and failures of each, kept on this PC, so "which of your tools keep failing?" has an answer. | 38 | 1 | 1 |
| `try-list.ts` | "New features": the things added lately that nobody has tried for real yet. | 121 | 1 | 1 |
| `tuner.ts` | A guitar tuner: finds the pitch in a short piece of microphone sound and says which string it is closest to and how far off. | 181 | 5 | 3 |
| `types.ts` | Shared domain types used by main, preload and renderer. | 769 | 73 | 122 |
| `ui-style.ts` | Interface customisation shared by the PC and the phone app: font, glass panels, chat look, tab bar, spacing and motion. | 461 | 7 | 124 |
| `update-health.ts` | Health checks after each start (safety gate 3): not just "it opened", but the key parts working: saved data readable, settings loaded, the app's internal links (IPC) in place, t… | 77 | 2 | 2 |
| `updates.ts` | Automatic updates from the GitHub Releases of the ARC repo. | 24 | 3 | 43 |
| `usage.ts` | Claude spending: what each request cost, from the token counts Anthropic returns. | 210 | 12 | 86 |
| `usual-use.ts` | What each app normally uses on this PC, learnt from samples, so Alton can say when one is well past its own normal (rather than past a fixed number). | 77 | 2 | 13 |
| `verify-result.ts` | Automatic result verification (Phase 4, item 5): every finished background result is checked before it's saved: simple rules first (not empty, not a refusal, sources listed, lin… | 109 | 3 | 54 |
| `verify.ts` | Checking a change after making it: what was asked for against what the PC reports now. | 36 | 2 | 4 |
| `vocab.ts` | Helping speech recognition with your voice: a vocabulary hint for Whisper (your words and app names), corrections learnt from voice training ("necklion" → "Lunar Client"), and a… | 163 | 6 | 122 |
| `voice-style.ts` | Dynamic voice expression (Phase 5, item 3): how Alton's voice sounds for each reply. | 77 | 2 | 16 |
| `voice.ts` | Voice: speech-to-text with a local Whisper model (runs on this PC, free) and text-to-speech with Fish Audio (the user's chosen voice) or the Windows voices. | 103 | 12 | 123 |
| `vortex.ts` | Talking to Vortex through its own command line (Vortex.exe --get / --set, used only while Vortex is closed): escaping state paths, reading --get output, and working out file con… | 176 | 2 | 3 |
| `wallpapers.ts` | Windows desktop wallpapers: the ones the user had before (Windows keeps the last few in the registry) and Windows' own. | 50 | 3 | 44 |
| `weather.ts` | Weather types and pure helpers shared by main (fetch/parse) and renderer (display). | 136 | 21 | 125 |
| `window-layout.ts` | Window layouts: remember where your windows are and put them back, or tile a few side by side. | 143 | 3 | 2 |
| `work.ts` | "Alton's work" (EXPANSION-PLAN.md, Stage D1): what the PC screen shows of Alton's own background work: research tasks (shared/bg-tasks.ts) and multi-day projects (shared/project… | 201 | 8 | 45 |
| `workflows.ts` | Learning from successful workflows (Phase 4, item 6): Alton remembers how it did things. | 140 | 3 | 13 |

## src/preload: PC app: the bridge between window and main

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `index.ts` | — | 480 | 0 | 0 |

## phone/src: Phone app

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `app.ts` | The phone app's core actions, for the screen modules. | 64 | 14 | 1 |
| `backup.ts` | Backup: everything on this phone (except the Claude key) to a file, and back. | 84 | 1 | 0 |
| `camera.ts` | Live camera: point it at something and ask straight away. | 58 | 1 | 0 |
| `contacts.ts` | Android app: search your contacts and tap one to save it. | 64 | 1 | 0 |
| `dom.ts` | Small page helpers every phone screen uses. | 28 | 19 | 2 |
| `env.d.ts` | Set by the build from package.json. | 9 | 0 | 0 |
| `health.ts` | Phone health check (Android app). | 48 | 1 | 0 |
| `main.ts` | Alton on the phone, without the PC: talks to Claude directly with the key saved on this phone. | 7762 | 0 | 0 |
| `md.ts` | Tiny, safe Markdown → HTML: everything is escaped first and only known tags are added. | 107 | 1 | 1 |
| `mods.ts` | Mods on the phone (Stage K): pick a game, see what's installed, ask for suggestions, search, check a mod will work, and start a hash-checked download on the PC. | 310 | 1 | 1 |
| `money.ts` | Money on the phone (Life › Work › Money): payslip check, selling, spending check and price watching. | 336 | 1 | 0 |
| `native.ts` | The Android app's native features, with the browser's own as the fallback, so the same phone app works both as a web page and inside the app (Capacitor). | 517 | 8 | 0 |
| `opentrades.ts` | Open shifts and trades (the shift app’s Shift Trade tab). | 38 | 1 | 0 |
| `pc.ts` | Talking to the PC's Alton straight from the phone app (over Tailscale HTTPS). | 154 | 5 | 2 |
| `photoClean.ts` | "Clean up my phone" (Settings › Phone health): scan, show groups, and move what you tick to Android's recycle bin. | 285 | 1 | 1 |
| `photoKit.ts` | Shared pieces of the two photo screens: the full-screen panel, previews loaded as they come into view, the permission step and the scan with its progress bar. | 188 | 2 | 1 |
| `photoNative.ts` | The bridge to the phone's photo tools (Android app only). | 72 | 3 | 1 |
| `photoPrivate.ts` | "Private photo cleanup" (Settings › Privacy & backup): find every copy of chosen photos, delete them for good or move them into the encrypted vault, and tick off the cloud places. | 368 | 1 | 1 |
| `practice.ts` | Guitar practice on the phone: chord shapes, a session to follow and the practice log, which is the same one the PC has (shared/guitar.ts; it syncs with the Life records). | 51 | 1 | 1 |
| `project.ts` | Update the Alton project from the phone (the PC unpacks, commits and pushes). | 50 | 1 | 0 |
| `promises.ts` | Promises on the phone: the same list as the PC's (shared/commitments.ts), kept in step by sync. | 68 | 1 | 0 |
| `reminders.ts` | Reminders: listed here, and pinged by the app if it’s open at the time. | 57 | 1 | 0 |
| `remote.ts` | Remote control on the phone: the PC's screen live, tap to click, swipe to scroll, type. | 236 | 1 | 0 |
| `routes.ts` | Routes: a little map in the chat, and Google Maps buttons. | 180 | 1 | 0 |
| `search.ts` | Search everything on the phone (Stage F): the phone's own data always, plus the PC's when paired (GET /api/search; an older PC or no connection just means phone results only). | 167 | 1 | 1 |
| `sleep.ts` | Sleep planner (Work › Sleep, Today, bedtime notifications). | 61 | 1 | 0 |
| `smarthome.ts` | Smart home on the phone: SmartThings, with a token kept on this phone only. | 90 | 1 | 0 |
| `sorter.ts` | The playlist sorter on the phone: swipe or tap through the songs of an old playlist, and make a new private one from the ones you keep. | 224 | 1 | 1 |
| `state.ts` | The phone app's saved state (S) and its defaults. | 453 | 11 | 1 |
| `tools.ts` | Phone tools for Claude. | 967 | 1 | 6 |
| `tuner.ts` | The guitar tuner on the phone: uses the phone's microphone while the card is open, shows the string you played and whether to tighten or loosen it. | 274 | 1 | 0 |
| `work.ts` | "Alton's work" on the phone's PC screen (Stage E): what Alton is doing in the background on the PC, with Pause / Carry on / Stop for each task and project, and a box to ask for … | 154 | 1 | 1 |
| `workmap.ts` | A small street map (OpenStreetMap tiles, no library): drag to move, + / − to zoom, tap to put the pin, and the circle Alton watches drawn to scale. | 217 | 1 | 1 |

## scripts

| File | What it does | Lines | Used by | Tests |
| --- | --- | ---: | ---: | ---: |
| `ensure-electron.cjs` | Ensures Electron's binary is downloaded. | 26 | 0 | 0 |
| `publish-after-check.cjs` | Publish to main only once the Android app has opened on a virtual phone. | 62 | 0 | 0 |
