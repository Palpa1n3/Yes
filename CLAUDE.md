# Alton: notes for Claude

Alton (code, installer and data folder still say **ARC**) is a Windows voice/chat assistant:
Electron + React 18 + TypeScript + Tailwind + Zustand, Claude via `@anthropic-ai/sdk`, local
Whisper for speech. Plus a phone app (`phone/`, Vite, also wrapped for Android by Capacitor).
Repo `Palpa1n3/Yes`, branch `main`.

**Save tokens: use the map below to go straight to the right files. Don't search the whole repo.**

## Never read these whole (grep for the symbol, then read only those lines)

`phone/src/main.ts` (266 KB) · `phone/index.html` (146 KB) · `src/main/services/cyberpunk-mods.ts` ·
`src/main/services/remote-app.html` · `src/shared/ipc.ts` · `src/main/services/anthropic-provider.ts` ·
`src/renderer/components/settings/OtherTabs.tsx` · `src/renderer/components/tabs/ModsTab.tsx` ·
`android/.../AltonNativePlugin.java` · and the big docs: `WHATS-NEW.md`, `README.md`, `ROADMAP.md`,
`HANDOVER*.md`, `EXPANSION-PLAN.md`, `CODEBASE.md`.

## Skip these folders when searching

`docs/` (built phone bundles, generated) · `node_modules/` · `out/` · `dist/` · `android/app/build/` ·
`resources/` (images).

## Where things are

Paths are under `src/` unless they start with `phone/`, `android/` or `tests/`.
`S/` = `src/main/services/`, `I/` = `src/main/ipc/`, `T/` = `src/renderer/components/tabs/`.

| Area | Files |
| --- | --- |
| App start, window, tray | `main/index.ts`, `main/tray.ts`, `main/compact.ts`, `main/window-state.ts` |
| IPC contract (typed) | `shared/ipc.ts` (grep only); preload `preload/`; wiring `I/index.ts` |
| Claude chat + tools | `S/anthropic-provider.ts` (grep only), `S/ai-provider.ts`, `I/assistant.ts`, tool defs `S/extra-tool-defs.ts`, many handlers in `I/toolbox.ts` |
| Offline AI | `S/ollama-provider.ts` |
| Agent Mode | `S/agent-runner.ts`, `S/agent-input-win.ts`, `I/agent.ts`, `hud/AgentPanel.tsx`, `shared/agent.ts` |
| Task Manager | `S/task-manager.ts`, `S/win-processes.ts`, `T/TasksTab.tsx`, `shared/tasks.ts` |
| Hardware page | `S/hardware.ts`, `shared/hardware.ts`, `T/HardwareTab.tsx` |
| RGB lighting | `S/openrgb.ts`, `S/light-priority.ts`, `shared/lights.ts`, `T/LightsTab.tsx` |
| Voice in (speech-to-text, wake word) | `S/whisper.ts`, `renderer/voice/` (`useSpeechInput.ts`, `useWakeWord.ts`, `wakeWord.ts`, `mic.ts`) |
| Voice out | `S/fish-tts.ts`, `renderer/voice/fishSpeech.ts`, `useSpeechOutput.ts`, `shared/voice.ts` |
| Chats + research | `S/chat-store.ts`, `I/chats.ts`, `T/ChatTab.tsx`, `stores/chatsStore.ts` |
| Notes, lists, memory | `S/notes-store.ts`, `S/memory-learner.ts`, `S/knowledge.ts`, `T/NotesTab.tsx` |
| Shifts / work (PC side) | `shared/shifts.ts`, `shared/work.ts`, `S/shift-store.ts`, `panels/ShiftsPanel.tsx`, `panels/WeekView.tsx`, `T/WorkTab.tsx` |
| Timers, routines | `S/timer-service.ts`, `S/routine-service.ts`, `shared/routines.ts`, `T/RoutinesTab.tsx` |
| Calendar, email, weather, journeys | `S/calendar.ts`, `S/email.ts` + `S/gmail-imap.ts`, `S/weather.ts`, `S/journey.ts` |
| Spending / usage | `S/usage-tracker.ts`, `shared/usage.ts`, `shared/spending.ts`, `settings/SpendingSection.tsx` |
| Gaming, Steam | `S/gaming.ts`, `S/gaming-sessions.ts`, `S/steam-watch.ts`, `S/download-mode.ts`, `S/installed-games.ts` |
| Mods | browse `I/browse.ts` + `T/BrowseTab.tsx` + `shared/compat.ts`; installed `T/InstalledTab.tsx`; Cyberpunk `S/cyberpunk-mods.ts` (grep only); Minecraft `S/minecraft-mods.ts`; Skyrim `S/skyrim-mods.ts`; RDR2 `S/rdr2-*.ts`; Sons of the Forest `S/sotf-*.ts` |
| Phone link on PC | `S/remote-server.ts`, `S/remote-app.html` (grep only), `I/remote.ts`, `I/remote-api.ts`, `S/phone-messages.ts` |
| Self-improvement / dev | `S/dev-sandbox.ts`, `S/self-change.ts`, `S/regression.ts`, `S/diagnostics.ts`, `shared/code-map.ts`, `shared/auto-docs.ts` |
| Updates, backups, rollback | `I/updates.ts`, `S/data-backup.ts`, `S/offsite-backup.ts`, `S/rollback.ts` |
| Settings pages | `renderer/components/settings/` (`SettingsPanel.tsx` has `PAGES`) |
| HUD bits (top bar, chips, widget, screensaver) | `renderer/components/hud/` |
| Avatars | `renderer/components/core/` (`engines.ts`, `codeRing.ts`, `CoreDisplay.tsx`) |
| Phone app | `phone/src/` by topic: `work.ts` (shifts), `money.ts`, `pc.ts`, `remote.ts`, `tools.ts`, `state.ts`, `reminders.ts`, `contacts.ts`, `camera.ts`, `smarthome.ts`, `sleep.ts`, `backup.ts`; everything else is in `main.ts` (grep only) |
| Android native | `android/app/src/main/java/com/alton/phone/` (widgets, `Announcer`, `AutoRota`, `MessageListener`, `PcLink`) |
| Tests | `tests/` (mirrors `src/`); `tests/arcMock.ts` mocks `window.arc` |

For a file not listed here, grep `CODEBASE.md` for its name or topic. Don't read it whole. It's out
of date (written at 1.25.2), so ask Alton's own "update documentation" tool to regenerate it.

## Changes that touch several files

- **New section (tab):** `T/registry.ts` + `renderer/stores/uiStore.ts` (`TAB_IDS`) +
  `renderer/App.tsx` (`VIEWS`) + `shared/arcCommands.ts` + `renderer/voice/arcActions.ts`.
- **New IPC group:** `shared/ipc.ts` + `I/index.ts` + `tests/ipc.test.ts` + a mock in `tests/arcMock.ts`.
- **New settings page:** `settings/SettingsPanel.tsx` (`PAGES`) + `SETTINGS_TABS` in `uiStore.ts`.

## Checks before every push

`npm run typecheck` · `npm run lint` · `npx vitest run` · `npx electron-vite build` ·
`npm run build:phone` (then restore deleted old bundles: `git ls-files -d docs/assets | xargs -r git checkout --`) ·
`npx prettier --write <changed files>`. Bump `package.json` version for a release. The owner wants it
pushed to `main` without asking once all checks pass. Never push failing work.

## Roadmap and keeping this file right

- `ROADMAP.md` is the plan. When an item is finished, mark it done there with a one-line summary.
  New ideas go under its Ideas section rather than being built straight away.
- **When you add, move or split a feature's files, update the "Where things are" table above.**
