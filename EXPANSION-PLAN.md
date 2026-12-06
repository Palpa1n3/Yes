# Alton major expansion: audit and staged roadmap

Phase A (audit and architecture) of the owner's brief of 29 Nov 2026: a unified PC and phone
interface, every phone feature on the PC, a responsive phone redesign, and universal game mod
management (library, browsing and downloads, installed mods, recommendations, compatibility,
Clean Mods).

**Status: reviewed. The owner's decisions are in section 10.** Building starts with Stage B.

---

## 1. What exists today

### 1.1 PC app (Electron, React, TypeScript, Tailwind; version 1.29.0)

**Navigation.** A top bar with a section button that opens Settings › Sections, the list of
every part of Alton. Ctrl+1…9 jumps to a section. There is no sidebar. Settings is a
full-window panel with 12 tabs.

**13 sections (tabs):**

| Section     | What it does                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------- |
| Overview    | Dashboard: vitals, weather, agenda, inbox, now playing, network, drives, shifts, timers, console, activity log |
| Chat        | Conversations with Claude, research mode, voice in/out, attachments, history and search                        |
| Notes       | Lists, notes, goals, memories, clipboard history                                                               |
| System      | CPU, GPU, memory and temperatures, live                                                                        |
| Tasks       | Process manager: apps / background apps / services / Windows, end task                                         |
| Apps        | App launcher, folders                                                                                          |
| Network     | Throughput and latency                                                                                         |
| Storage     | Drives, space clean-up scan, downloads                                                                         |
| Routines    | Routines (steps, triggers, schedules)                                                                          |
| Mods        | Cyberpunk 2077: Vortex, Nexus updates, crashes, load order, fixes, outdated, recommendations                   |
| Minecraft   | Lunar Client / .minecraft: scan, Modrinth updates, fixes, undo                                                 |
| Lights      | OpenRGB: colour, effects, priority over ASUS, LED counting                                                     |
| Engine Room | Performance modes, power plans, GPU power limit                                                                |

**Settings (12 tabs):** Sections · General (you, weather, window, conversation) · AI (model,
spending, saved prompts) · Smart (initiative and suggestions) · Connections (calendar, email,
Discord, smart home, phone messages, updates) · Personality (presets, preview, identity,
behaviour) · Appearance (theme, space looks, dashboard, avatar, effects, timer alarm, sounds) ·
Voice (speech, voice input, training) · Gaming (gaming mode, while gaming, game profiles) ·
Hotkeys · Privacy & safety (what Alton can see and do, emergency stop, action history, backups,
encrypted off-site backup, phone companion, permissions, wake from phone) · Advanced.

**Beyond the tabs:** compact view, desktop widget and taskbar strip, approval cards, suggestion
toasts, Agent Mode panel (mouse/keyboard automation), screensaver, boot sequence, drop zone,
ringing timers, update chip.

**Capabilities:** 84 Claude tools (see TOOLS.md), 37 IPC groups, about 900 tests. Roughly 5,600
lines in the tab screens.

### 1.2 Phone companion (vanilla TypeScript web app plus a Capacitor Android shell)

About 14,100 lines (main.ts alone is 8,400). It is **not** React, and it shares 26 of the 98
`src/shared` modules (shifts, money, spending, personalities, looks, ui-style, voice, usage and
others).

**6 screens (bottom bar):**

| Screen          | Contents                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chat            | Chat with Claude (its own key) or through the PC's Alton, camera, photos, voice                                                                                                                                                                        |
| Today           | Alarm (phone/Alexa), Work summary, spending, "while you were away", coming up, weather, lists, PC status                                                                                                                                               |
| Work (your job) | Money (payslips, sell, spending, price watch, offers), Sleep, Get my shifts (shift app, photo, calendar, trades), coming up, payday and pay, your shift app, the "at work" list with a map                                                             |
| Lists (People)  | People and contacts, Snapchat friends, lists, reminders, goals, notes, what Alton remembers                                                                                                                                                            |
| PC              | Pair & sync, wake the PC, approvals ("Waiting for you"), media, remote control, mute, lock, screen, Agent Mode, routines and timers, power (sleep, restart, off, download mode), send a file                                                           |
| Settings        | About you & Alton, PIN lock, phone powers, messages, alarms, watchers (evening, rota, leave, payday, summary, morning), hands-free, lock-screen widget, smart home, spending apps, health, account & data, updates, voice (Fish), interface/background |

**Phone-only native powers (Android):** read/reply to messages, SMS, WhatsApp/Snapchat, alarms,
calendar, contacts, location and "at work" geofence, bank notifications (spending), lock-screen
widget, wallpaper, Alexa, wake-on-LAN, music, reading the shift app, in-app updates.

**Phone tools (37):** messages, calls, email, directions, calendar, shifts, reminders, Alexa,
timers, alarms, location, nearby, weather, payslips, listings, spending, price watch, contacts,
Snapchat, shift app and trades, shift fit, at-work reminders and more.

### 1.3 Feature parity: phone → PC

| Phone feature                                   | On the PC today                                | Needs                                                           |
| ----------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| Chat                                            | ✅ full (more tools)                           | Nothing; shared history already syncs                           |
| Lists, notes, memories                          | ✅ Notes tab                                   | Redesign only                                                   |
| Goals                                           | ⚠ PC owns them; the phone can't edit them back | Two-way sync                                                    |
| Timers                                          | ✅ (PC timers)                                 | The phone's alarms are phone-only (native)                      |
| Shifts (view)                                   | ⚠ Overview panel, read-only                    | A full shifts screen; reading the shift app stays phone-only    |
| Payday and pay, payslips                        | ❌                                             | PC screen; payslips and pay settings must sync                  |
| Money (sell, price watch, offers, spending log) | ❌                                             | PC screens; data must sync (bank notifications stay phone-only) |
| Sleep                                           | ❌                                             | PC view; data must sync                                         |
| At-work list and geofence                       | ❌                                             | Show and edit on PC; the geofence stays on the phone            |
| People / contacts                               | ❌                                             | PC view needs sync (contact actions stay on the phone)          |
| Reminders                                       | ❌ (PC has app reminders)                      | Merge or sync                                                   |
| Watchers, alarms, PIN, widget, messages         | phone-only                                     | Show their state on the PC; settings stay on the phone          |
| "While you were away"                           | ✅ PC catch-up                                 | Unify                                                           |

**Gap the brief describes but neither app has:** a screen for **Alton's own work**: background
tasks, background projects, specialists, verification, approvals history and Agent Mode tasks.
Today these exist only as chat tools (`list_background_tasks`, `manage_background_task`,
`background_project`, `schedule_agent_task`) plus the phone's "Waiting for you" and "Agent Mode"
cards. Building this screen is the real "bring Work to the PC" job (see question 1).

### 1.4 Mods and games today

- **Game library:** `installed-games.ts` reads **Steam and Epic only**: name, folder, size,
  launch link. No GOG, Xbox, EA, Ubisoft or Battle.net, no versions, no move or uninstall
  detection, no manual games.
- **Cyberpunk 2077** (`cyberpunk-mods.ts`, 2,444 lines, plus shared `cpmods.ts`, `vortex.ts`,
  `vortex-sync.ts`):
  - **Nexus and Vortex:** reads Vortex's installs, checks Nexus for updates with the owner's
    encrypted key, and installs through Vortex (Premium nxm:// links, or the mod's Files page
    for free accounts).
  - **Crashes and fixes:** crash and launch diagnosis, load order, automatic fixes with undo,
    and watching for unexpected changes.
  - **Clean-up:** finds outdated mods; removes them into **quarantine with "Put back"**
    (`cpremoved.json`), with job locks and a refusal while the game runs.
  - **More:** recommendations, dependency install, and Vortex kept in step (backed up first,
    only while Vortex is closed).
- **Minecraft** (`minecraft-mods.ts`, `mcmods.ts`): Lunar and .minecraft profiles; finds wrong
  versions, missing or duplicate mods and crash suspects; Modrinth updates by file hash;
  **downloads only from Modrinth's CDN, hash-checked**; backups in `_alton_backup` with undo.
- **"Download Mode" today means Steam**, not mods: it gives Steam the bandwidth, pauses
  bandwidth-hungry apps, and can shut down or sleep afterwards (`download-mode.ts`,
  `steam-watch.ts`). The brief uses the name for the mod system (see question 2).

**Takeaway:** most of the safety ideas in the brief (quarantine, undo, hash-checked downloads,
never running mod files, Vortex backups, job locks) already exist, but separately for two games.
The expansion should **generalise these proven pieces**, not start again.

### 1.5 Sync today

- **Transport:** the phone pairs by code (32-byte token, stored as a hash), over Tailscale HTTPS
  (or local Wi-Fi if allowed), and syncs with `POST /api/import` and `GET /api/sync`.
- **Phone → PC:** chats, memories, list items and ticks, notes, shifts, phone status, phone
  spending on Claude.
- **PC → phone:** name, prompt, model, memories, lists, chats, goals, notes, shifts, prompts,
  look, voice, personality, voice fixes, shared spending limit.
- **Missing:** goals back to the PC; money, payslips, sleep, people, reminders and at-work
  settings to the PC; any background-work data; any mod data. Merging is "append and dedupe" per
  type; nothing uses change timestamps, so editing the same note on both sides could conflict.
  Tested in 1.25.3.

### 1.6 Design system today

- **PC:** a "HUD" look: panels with codes (e.g. "LGT.01"), small capital labels, 8 colour
  tokens in Tailwind, 10 themes plus space backdrops, `ui-style` (corners, text size, panels,
  compact mode). Components exist (Panel, Chip, Stat, Sparkline, SegmentBar), but buttons and
  inputs are styled by hand in each screen (e.g. three different dropdown styles).
- **Phone:** its own CSS (12 variables) in index.html, cards ("lbl" headings), a bottom bar.
  It shares `looks` and `ui-style` with the PC (accent, avatar, theme), but not components.
- **Light mode:** neither app has a true light theme (both are dark-first).

### 1.7 Usability issues found

1. Sections are hidden behind one button (Settings › Sections), so discovery is hard; there is
   no persistent navigation.
2. Settings has 12 tabs and some sections are deep (Privacy has 11 groups).
3. Alton's own work (background tasks, projects, approvals history) has no screen.
4. Two mod screens (Mods = Cyberpunk only, Minecraft) instead of one Games area.
5. Personal life features are split: Notes on the PC, Work/Lists/Today on the phone.
6. "Work" and "Download Mode" mean different things in different places.
7. Some controls are hand-styled per screen (inconsistent sizes and focus styles).
8. No universal search on the PC (the phone has a settings search; the PC has chat search).
9. On the phone, main.ts is 8,400 lines in one file, which is hard to change safely.

### 1.8 Safety systems that must be preserved (and reused)

- **Approvals and confirmation:** the approval cards and `riskyTool`/prompt-injection guard
  (outside content can't trigger risky actions without asking); the emergency stop; the action
  history.
- **Secrets and IPC:** secrets encrypted in main only; IPC only from Alton's own interface.
- **Self-changes:** the dev sandbox → approval → apply chain for Alton's own code.
- **Limits and locks:** job locks; agent cost caps and the shared spending limit.
- **Recovery:** backups (local and encrypted off-site), damaged-file recovery, boot
  health-checks and rollback.
- **Phone pairing security** as in 1.5.

---

## 2. Proposed design

### 2.1 One design language, two layouts

- **Shared tokens** in `src/shared/design-tokens.ts`: colours per theme, spacing, type scale,
  radii and motion durations. Both apps read them: Tailwind on the PC, CSS variables on the phone.
- **PC component kit:** Button, IconButton, Input, Select, Toggle, Segmented, Card/Panel,
  Dialog, Toast, EmptyState, ErrorState, Skeleton, ListRow, Badge, plus rules for focus rings
  and keyboard use.
- **Phone component kit** (vanilla TypeScript): the same components and names, built for touch
  (44 px targets).
- **Keep the HUD character** (it's Alton's identity), but calmer: optional panel codes, fewer
  borders, more whitespace.
- **Themes:** keep all 10 and the space looks. Add a true **light** variant per theme, chosen
  manually or from Windows/Android.
- **Accessibility:** contrast checked per theme, visible focus, reduced-motion honoured, labels
  on every control.

### 2.2 PC navigation (proposed)

A collapsible **left sidebar** (icons and labels, collapses to icons), a central content area,
an optional right-hand **context panel** (details of the selected item), and **Ctrl+K search**.

| Group                              | Contains (today's screens in brackets)                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Home**                           | New dashboard: status, today (shifts, payday, agenda, weather), approvals waiting, Alton's work in progress, quick actions, recent activity |
| **Assistant**                      | Chat (Chat), Memory (from Notes), Personality (from Settings), Voice                                                                        |
| **Alton's work** _(name to agree)_ | Background tasks, projects, Agent Mode, approvals and history, results, routines (Routines), recurring jobs                                 |
| **Life** _(name to agree)_         | Notes, lists, goals, reminders, timers, work (shifts, payday, payslips), money, sleep, people                                               |
| **PC**                             | System and performance (System, Network, Storage), Tasks, Engine Room, Lights, Apps                                                         |
| **Games**                          | Library, Browse & download, Installed mods, Recommended, Compatibility, Clean mods, Downloads, Download Mode (Steam)                        |
| **Settings**                       | Regrouped: You & Alton, Appearance, Voice, Connections & phone, Privacy & security, Notifications, Advanced                                 |

Nothing is removed. Every current screen keeps a home, and the old section list stays in search.

### 2.3 Phone navigation (proposed)

Keep a bottom bar of **5**: Home (today), Chat, Life (your job, money, lists, notes, goals,
people), PC & Games (PC remote, approvals, Alton's work, mods companion), More (settings and
search). Sub-tabs inside each, a shared header with search, the same components as the PC kit,
and 44 px touch targets. All existing functions stay. main.ts is split into modules **as
screens are redesigned** (not one big rewrite).

### 2.4 Shared architecture

- **Rule:** shared logic and data models go in `src/shared` (already 98 modules); each platform
  keeps its own UI. Rewriting the phone in React is **not** proposed: high risk for little gain.
- **New shared models:** background work items (status, progress, result), money/payslips/sleep
  records, people, the game library, mod records, compatibility reports, removal history.
- **Sync v2:** extend the same paired, encrypted channel with **per-record `updatedAt` and
  deletion markers**, so edits from both sides merge without duplicates or lost updates. Covers
  goals, money, payslips, sleep, people, reminders, at-work settings, a summary of Alton's work,
  and mod library summaries (read-only on the phone). Backwards compatible: older phones keep
  working.

---

## 3. Game library and mod system architecture

### 3.1 Game library

- **Detector per store:**
  - **Steam and Epic:** already done; add versions (build id), moves and uninstalls.
  - **GOG Galaxy:** its registry keys and database.
  - **Xbox PC / Game Pass:** packaged games; folders are often locked, so mods are limited
    (said plainly).
  - **EA app, Ubisoft Connect, Battle.net:** registry and manifests.
  - **Manual games:** pick a folder.
- **Library record per game:** store, id, name, folders (several installs allowed), version,
  last seen, mod support profile.
- **Refresh:** on start-up, on demand, and when Steam or Epic finishes an update (existing
  watchers). "Can't detect" cases are shown, not hidden.

### 3.2 Mod sources (adapters)

One `ModSource` interface: search, details (files, versions, dependencies, images, changelog),
download link, and the hash check it supports.

| Source         | Access                                           | Notes                                                                                                                    |
| -------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Nexus Mods     | The owner's API key (already stored encrypted)   | Premium: direct download; free accounts: browser "Mod manager download" (Nexus terms). MD5 shown by Nexus where provided |
| Modrinth       | Open API                                         | Already used: CDN-only, SHA-1/SHA-512 checked                                                                            |
| CurseForge     | Needs an approved API key (CurseForge's process) | Adapter ready, switched on once a key exists; otherwise links to the browser                                             |
| mod.io         | API key per game (mod.io's terms)                | Where the game uses mod.io                                                                                               |
| Steam Workshop | No third-party downloads                         | Opens steam:// subscribe pages; Steam installs. Alton only tracks                                                        |

Each adapter respects rate limits, never bypasses paywalls or login walls, and treats all text it
returns (descriptions, names) as **untrusted data**, never as instructions.

### 3.3 Install profiles (game-aware installation)

One **profile per game** says where mods go and how: folder layout, loader (e.g. RED4ext,
Fabric, BepInEx, SKSE), plugins and load order, and whether a manager (Vortex, MO2) owns the
game. Unknown games get "ask the user", never a guess.

- **Install plan before any change:** destination, dependencies, conflicts, files that would be
  overwritten, reversibility, and evidence levels. Nothing is committed until approved.
- **Archive handling:** zip and 7z, unpacked in a staging folder. Path traversal, absolute
  paths, symlinks and odd names are rejected. Executables and scripts are **never run**, and
  are flagged.
- **Files installed by Alton** are tracked per mod (path and hash), so uninstall and Clean Mods
  are exact.
- **Games owned by Vortex/MO2:** Alton works through them (as for Cyberpunk today) and doesn't
  fight them.

### 3.4 Compatibility and recommendations

- **Evidence levels, always shown:** Verified · Evidence-supported · Likely · Unknown · Known
  incompatible, each with its source (version metadata, dependency lists, file conflicts, known
  issue lists, loader version).
- **Checks:** game and loader version, missing dependencies/frameworks, file conflicts,
  duplicate functionality, plugin load order, known incompatibilities.
- **Recommendations:** Claude turns "make Skyrim more realistic" into searches across the
  sources, then filters against the installed setup and ranks with reasons. It reuses the
  Cyberpunk recommender's ideas, the verification second look, and specialist research. Results
  are suggestions only; installs go through the install plan.

### 3.5 Clean Mods (generalising Cyberpunk's quarantine)

1. **Scan:** classify files as Identified mod / Likely mod / Unknown / Protected game file /
   User data. Sources: Alton's install records, manager records, loader folders and manifests.
   Unknown and protected files are never pre-selected. Saves, screenshots and configs are
   always protected.
2. **Review screen:** each item shows name, location, size, confidence, who installed it,
   dependants, removal risk, and whether a backup is possible.
3. **Confirmation 1:** the full selection, risks and dependants.
4. **Confirmation 2:** the exact operation; you type or choose the game's name to confirm.
5. **Voice and agents:** they can _prepare_ a clean-up but **can't confirm** it (enforced in
   main, not just the UI; added to `riskyTool` and the approval system).
6. **Execution:** files are **moved to quarantine** (never deleted at first), the game is
   checked to be closed, a job lock is held, and a full report covers removed, skipped, failed,
   backup location and how to undo.
7. **History and restore:** a removal history with one-click restore; quarantine is emptied
   only on request (itself confirmed).

### 3.6 Phone mod companion

Browse recommendations, view the library and installed mods, compatibility reports, download
progress and notifications, and **review** install and removal plans. Approving a plan from the
phone uses the existing phone-approval card. The second Clean Mods confirmation stays
**PC-only**, and nothing is installed on the phone itself.

---

## 4. Universal search

- **One index in main** over features and settings (from tab and section registries), notes,
  lists, goals, memories, projects and background work, games and mods, and chats (titles).
- **Privacy:** results respect it (the clipboard and email content aren't indexed unless
  already shown elsewhere).
- **Where:** Ctrl+K on the PC; search in the phone's header (through the PC when paired, its own
  local data otherwise).

---

## 5. Implementation stages

Each stage: dev copy first, tests, a gated release, notes, and a report (changes, files, tests,
limitations, risks, next stage). Mod stages always use **simulated game folders** before real
ones, and nothing destructive touches real installs.

| Stage  | Scope                                                                                                                                                                    | Depends on     | Size             |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- | ---------------- |
| **A**  | This audit and plan                                                                                                                                                      | none           | ✅ done          |
| **B**  | Design tokens, PC component kit, light variants, accessibility basics                                                                                                    | A              | M                |
| **C**  | PC shell: sidebar, layout, Home dashboard, settings regrouped, Ctrl+K (features and settings)                                                                            | B              | L                |
| **D1** | "Alton's work" screen on PC: background tasks, projects, approvals, Agent Mode, results (existing services)                                                              | C              | M                |
| **D2** | Life on PC: shifts, payday, payslips, money, sleep, people, reminders, goals two-way, plus sync v2                                                                       | C, sync v2     | L                |
| **E**  | Phone redesign: tokens and components, new bottom bar, split main.ts by screen, mirror of D1/D2                                                                          | B, D           | L                |
| **F**  | Universal search across data (PC and phone)                                                                                                                              | C, D           | M                |
| **G**  | Game library: all store detectors, versions, moves, manual games                                                                                                         | C              | M                |
| **H**  | Mod sources and downloads: adapters, browsing, downloads queue with hash checks, install profiles and plans, installed mods, updates (Cyberpunk and Minecraft folded in) | G              | XL (split H1–H3) |
| **I**  | Compatibility checker and recommendations                                                                                                                                | H              | L                |
| **J**  | Clean Mods (scan, review, two confirmations, quarantine, restore, history)                                                                                               | G, H (records) | M                |
| **K**  | Phone mod companion                                                                                                                                                      | E, H, I, J     | M                |
| **L**  | Integration, security, performance, accessibility, long-run and crash testing                                                                                            | all            | M                |

**Order rationale:**

- **Design and the PC shell first,** so every later screen (including mods) is built once in
  the new UI, as the brief asks.
- **Alton's work and Life on the PC next:** your top parity request.
- **The phone redesign after those,** so it mirrors finished PC structures.
- **Mods after the library:** they need it.
- **Clean Mods can come straight after the library and records,** because it reuses quarantine
  code that already exists.

---

## 6. Risks

- **Size:** this is many releases. Mitigation: small gated stages, and nothing working is
  removed until its replacement is tested.
- **Navigation change:** muscle memory changes. Mitigation: Ctrl+K and the old section names
  stay searchable.
- **Phone code (one large file):** regression risk while redesigning. Mitigation: split screen
  by screen with tests, and the dev phone build tested against the dev PC copy, as in 1.25.3.
- **Sync v2:** data loss if merging is wrong. Mitigation: versioned format, backups before
  migration, and tests for conflicts, offline use and reconnection.
- **Mod installs:** game damage. Mitigation: staging, plans, hash checks, quarantine, and
  simulated games first.
- **Third-party APIs:** terms and keys (CurseForge, mod.io) may limit features; said plainly in
  the app.
- **Malware:** a mod from a known site can still be harmful. Alton never runs mod files and says
  so; it doesn't claim files are safe.

---

## 7. Testing plan (per stage, then stage L)

- **UI:** navigation, sidebar collapse, resizing and scaling (100–200%), keyboard-only use,
  contrast per theme, the light variant, reduced motion.
- **Phone:** 360–430 px widths, touch targets, every screen reachable, offline, PIN lock.
- **Cross-platform:** each synced type edited on both sides; duplicates; deletes; offline then
  reconnect; interrupted sync; older phone app against the new PC.
- **Mods (simulated games):**
  - **Library:** detection per store, moved and uninstalled games, multiple installs.
  - **Downloads:** interrupted or failed downloads, hash mismatches.
  - **Plans and installs:** overwrite protection, traversal and symlink archives, executables
    flagged and not run.
  - **Updates:** updating and uninstalling mods.
  - **Clean Mods:** unknown and protected files, saves, shared dependencies, quarantine and
    restore.
- **Security:**
  - **Bypass attempts:** voice, agents, the phone and outside content trying to approve installs
    or removals; prompt injection in mod descriptions.
  - **IPC and pairing:** the IPC sender guard; pairing.
- **Regression:** the full suite, plus the test-copy sweep, soak, voice and wake word, lights,
  Engine Room, tasks and phone sync each release.

---

## 8. What stays the same

All current features, tools, safety gates, approvals, encryption, logging, backups, recovery,
pairing, voice and wake word, personality, memory and themes. Nothing is removed without your
explicit approval.

---

## 9. First stage proposed

**Stage B (design system)**, then **C (PC shell)**. B ships no visible layout change: it just
makes every later screen consistent. C is the first visible change (sidebar, Home, Ctrl+K), built
alongside the old navigation until you're happy with it.

---

## 10. Owner's decisions (29 Nov 2026)

1. **Work:** build **both**, separately: **"Alton's work"** (background tasks, projects,
   approvals, Agent Mode, results) and your job's Work (shifts, payday, payslips, money, sleep)
   under **Life** on the PC.
2. **Naming:** **Download Mode stays the Steam feature**; the mod side is **"Mods"** (Browse,
   Installed, Recommended, Compatibility, Clean) inside **Games**.
3. **Order:** **design system and PC shell first** (B → C → D1/D2 → E → F → G → H → I → J → K →
   L).
4. **Mod sources:** **all of them**. Nexus, Modrinth and Steam Workshop first. CurseForge and
   mod.io adapters are built ready, and switched on once the owner has applied for their API keys
   (Alton can't create accounts or accept terms for the owner; the app shows the steps).
5. _(default unless the owner says otherwise, 6 Dec 2026)_ Which games get install profiles
   first: downloads go to each game's existing mod tool (Minecraft, Red Dead, Sons of the
   Forest); Vortex games (Skyrim, Cyberpunk) are added in Vortex; every other game installs only
   into a folder the owner picks inside that game's folder.
6. _(default unless the owner says otherwise)_ The phone stays a separate lightweight app sharing
   logic and design tokens, not rewritten in React.

## Original questions

1. **"Work":** the phone's Work tab is **your job** (shifts, pay, money, sleep). The brief's
   Work list (requests, active and queued tasks, agents, approvals, projects) describes
   **Alton's own background work**, which has no screen yet. Proposal: build both on the PC, as
   "Alton's work" and "Life › Work". Is that right, and what should they be called?
2. **"Download Mode"** today means "give Steam the bandwidth, then shut down". Proposal: keep
   that as Download Mode, and call the mod side "Mods" (Browse, Installed, Recommended,
   Compatibility, Clean). Or should the mod system take the name?
3. **Priority:** design and the PC shell first (as above), or the Games and mods work first?
4. **Mod sources:** should Alton apply for a CurseForge API key and get mod.io keys (each has its
   own terms), or start with Nexus, Modrinth and Steam Workshop links?
5. **Games:** which games matter most to you for install profiles first (e.g. Cyberpunk,
   Minecraft, Skyrim, others)?
6. **Phone redesign:** happy with keeping the phone as a separate lightweight app sharing logic
   and design tokens (not rewritten in React)?

---

## 10b. Design exploration (owner's request, 29 Nov 2026)

The owner doesn't like generic AI dashboard designs, nor the current cockpit look. Before any more
screens are built, **Stage X** explores at least three genuinely different directions as working
previews in the dev environment. Each previews Home, Chat, Work, navigation, personal utilities,
system tools, and Games and Mods, and is evaluated for navigation, usability, visual appeal,
screen space, accessibility, discoverability, desktop, mobile and scalability.

- **No assumed design:** no sidebar, dashboard or cards by default, chat doesn't have to be the
  centre, no copy of the current cockpit or of other AI apps.
- **The owner decides;** the chosen design becomes the foundation for PC and phone.

**Effect on the order:**

- **D2 splits:** **D2a** (sync v2 and Life data on the PC, design-independent) continues now;
  **D2b** (Life screens) waits for X.
- **E and the mod screens** are built in the chosen design.
- **What was built in B–D1 is the baseline, not the answer.** The shared tokens, the components'
  behaviour (dialogs, accessibility), the navigation model, the work model and the IPC all carry
  over to any design. The sidebar and HUD look are just the current skin.

## 11. Stage reports

### Stage B: unified design system (1.30.0, 29 Nov 2026)

**Changes:**

- **Shared design tokens** (`src/shared/design-tokens.ts`): the 10 theme palettes moved here
  from the PC renderer (the phone imported them from there). `renderer/themes/themes.ts`
  re-exports them, so existing imports still work.
- **Scales:** spacing (4-px grid), type, radius, motion and a 44-px touch target.
- **WCAG contrast check** (`contrast`, `luminance`).
- **Light variants** (`lightVariant`, `themeColors`) derived from each theme, so all 10 themes
  get a light version automatically.
- **Light / Dark / Match Windows** setting (`themeMode`, Settings › Appearance › Theme). Default
  Dark, so nothing changes unless chosen. It follows Windows live when set to Match Windows.
- **Phone:** now applies the **whole** theme palette (backgrounds, panels, lines, text, status
  colours). Before, only the accent followed it, so Solar Gold looked different on the phone.
  Light/dark follows the PC's choice (`look.mode` in the sync), and "system" follows the phone.
- **Component kit** (`src/renderer/components/ui/`):
  - **New:** Button (variants, sizes, busy state), ConfirmDialog with `askConfirm()`
    (accessible, Esc cancels, Cancel focused first, Tab trapped, optional **type-to-confirm**
    for Clean Mods), EmptyState, ErrorState (with retry), Skeleton.
  - **Moved in:** Field, Section, Toggle, TextField, Select, Segmented and Slider, from Settings
    (re-exported from the old path).
- **Accessibility:**
  - **Contrast:** every theme, dark and light, is tested: body text ≥ 7:1, muted text ≥ 4.5:1 on
    panels and raised panels, and accents/status colours ≥ 3:1.
  - **Two greys too faint:** Arc Cyan's and Deep Space's muted greys were nudged slightly
    (4.34 → 4.60 and 4.49 → 4.66 on raised panels).
  - **Already in place:** focus rings and reduced motion.
- **First adopters:** Lights and Engine Room use the new dialog instead of the browser's
  `confirm()` pop-up.

**Files:**

- **New:** `src/shared/design-tokens.ts`, `src/renderer/components/ui/{Button,ConfirmDialog,
States,index}.tsx|ts`.
- **Moved:** `ui/controls.tsx` (from settings).
- **Changed:** `renderer/themes/themes.ts`, `themes/tokens.css`, `App.tsx`,
  `settings/OtherTabs.tsx`, `LightsTab.tsx`, `HardwareTab.tsx`, `shared/types.ts`,
  `shared/settings.ts`, `shared/phone.ts`, `ipc/remote-api.ts`, `phone/src/main.ts`.
- **Tests:** `tests/design-tokens.test.ts` (23), `tests/uiKit.test.tsx` (6).

**Tests:** 958 passing; typecheck and lint clean; both builds. In the dev copy: light mode and
the dialog checked on screen, then back to dark.

**Limitations:**

- **Remaining pop-ups:** 8 other places still use `confirm()` (Mods, Minecraft, Updates). They
  move to the dialog as those screens are rebuilt in later stages.
- **Phone light mode:** the phone's CSS still has a few hand-written colours, which get tidied
  in Stage E.
- **Light variant look:** it is derived automatically, and some HUD effects (glows, space
  backdrops) are designed for dark.

**Risks:** low. Everything is opt-in (Dark is the default), and the phone palette change only
shifts colours towards your chosen theme.

**Next: Stage C**, the PC shell: sidebar, Home dashboard, regrouped settings, and Ctrl+K search
over features and settings.

### Stage C: PC shell (1.31.0, 29 Nov 2026)

**Changes:**

- **Sidebar** (`hud/Sidebar.tsx`):
  - **Groups:** Home · Assistant · Alton's work · Life · PC · Games. Every section is in
    exactly one place, with clearer names ("System & performance", "Cyberpunk mods").
  - **Navigation:** the current page is highlighted (`aria-current`), and arrow keys move
    between sections.
  - **Bottom:** search, settings and collapse buttons.
  - **Collapsing:** it collapses to icons (saved), and windows narrower than 1360 px show
    icons only automatically, so the dashboard keeps its room.
  - **Classic option:** Settings › Appearance › Navigation still offers the old sections button.
- **Ctrl+K search** (`hud/CommandPalette.tsx`): all sections and settings pages, quick actions
  (new chat, research chat, lights on/off, 5-minute timer, 25-minute focus, light/dark mode),
  and "Search all settings for …", which opens Settings already searching. Arrow keys and Enter;
  Esc closes. Risky actions are deliberately not in it (they open their section instead).
- **Home:** a quick-actions row under the greeting (new chat, search, focus 25 min, Lights,
  Engine Room), with an amber "N waiting for your approval" chip when anything is waiting.
- **Settings:** the page list is grouped under headings (You & Alton, Look, Smarts,
  Connections, Games, Safety, More), and arrow keys follow that order. The search text now
  lives in the UI store, so other screens can open Settings already searching.
- **Fixed on the way:** Ctrl+1…9 only worked while the old sections button was on screen. It
  now works with either navigation.
- **Navigation model:** in `renderer/lib/navigation.ts` (groups, labels, keywords, settings
  groups, search scoring), one place for later stages to add sections.

**Files:**

- **New:** `lib/navigation.ts`, `hud/Sidebar.tsx`, `hud/CommandPalette.tsx`,
  `hud/QuickActions.tsx`.
- **Changed:** `App.tsx`, `hud/TopBar.tsx`, `hud/TabBar.tsx`, `settings/SettingsPanel.tsx`,
  `settings/OtherTabs.tsx`, `tabs/OverviewTab.tsx`, `stores/uiStore.ts`, `shared/types.ts`,
  `shared/settings.ts`.
- **Tests:** `tests/navigation.test.tsx` (7); `tests/TopBar.test.tsx` updated for both
  navigation styles.

**Tests:** 966 passing; typecheck, lint and builds clean. In the dev copy: Home with the
sidebar, Ctrl+K searching "perf", and the automatic icons-only sidebar at 1280 px.

**Limitations:**

- **Groups waiting for content:** "Alton's work" only has Routines and "Life" only has Notes
  for now. Stage D1 and D2 fill them.
- **Home:** it is still the existing dashboard plus quick actions. Today's shift, payday and
  work-in-progress summaries come with D1 and D2, when that data reaches the PC.
- **Search:** searches sections, settings and actions. Personal data (notes, lists, memories)
  is Stage F.

**Risks:** low. The new layout is the default but Classic is one click away, and nothing was
removed.

**Next: Stage D1**, "Alton's work" on the PC: background tasks and projects, approvals and
their history, Agent Mode, and results.

### Stage D1: Alton's work on the PC (1.32.0, 29 Nov 2026)

**Changes:**

- **New "Work & projects" section** (sidebar › Alton's work; `tabs/WorkTab.tsx`, tab id
  `agents`; voice: "open my work", "background tasks"). It has:
  - **New request:** what to do, plus who does it (or "Choose for me").
  - **Agent Mode:** what it's doing, step x of y, pause/resume and stop.
  - **Tasks:** Active / Queued / Finished / All with counts, "x of 3 running", and a
    spending-limit warning at 80%.
  - **Details:** who did it, timings, steps and cost, the checked result (confidence, issues),
    the start of the result, and Open in Notes. Actions are pause/resume, cancel (asks first),
    priority, and editing queued work.
  - **Projects:** runs, next run, until; pause/resume/cancel (asks first); start a project
    (every N hours for N days).
  - **Approvals:** what's waiting, and the history of approved/denied answers from the action
    history.
- **Same work as chat:** `ipc/work.ts` (state, add, task, project, startProject) goes through
  the existing BackgroundTasks and Projects instances and their own commands (now exposed as
  `ctx.work`). Chat and the screen therefore always agree, and limits, budget hold-back,
  recovery and audit logging are unchanged.
- **Shared model** (`src/shared/work.ts`): filters, counts, allowed actions per state, durations.
  The phone uses it later.
- **Accessibility:** task and project buttons have distinct names ("Pause task",
  "Pause project: …").
- **Progress checklist:** `EXPANSION-CHECKLIST.md` (asked for during this stage).

**Files:**

- **New:** `src/shared/work.ts`, `src/main/ipc/work.ts`, `tabs/WorkTab.tsx`,
  `EXPANSION-CHECKLIST.md`.
- **Changed:** `context.ts`, `ipc/toolbox.ts`, `ipc/index.ts`, `shared/ipc.ts`, `preload`,
  `arcMock`, `uiStore`, `arcCommands`, `registry`, `App.tsx`, `arcActions`, `lib/navigation.ts`,
  the anthropic-provider control_arc text.
- **Tests:** `tests/work.test.tsx` (7).

**Tests:** 973 passing; typecheck, lint and builds clean. In the dev copy, the screen showed the
two real finished jobs (the Switch price search and the Great Wall fact-check) with their checked
results.

**Limitations:**

- **Agent Mode tasks** are still started from chat (the panel shows and controls them).
- **Full results** are in Notes; the screen shows the start.
- **Recurring routines** stay in Routines (same sidebar group).
- **Phone:** Alton's work comes to the phone in Stage E.

**Risks:** low. It adds a screen over existing services, with no change to how work runs.

**Next: Stage D2**, Life on the PC: shifts, payday and pay, payslips, money, sleep, people,
reminders, goals two-way, and better sync.

### Stage D2a: sync v2 and Life data on the PC (1.33.0, 29 Nov 2026)

**Changes:**

- **Sync v2** (`src/shared/life-sync.ts`):
  - **Records:** every Life item becomes a record with a key, the time it last changed, and a
    deleted marker.
  - **Merging:** the later change wins per record (ties keep what's there), and deletions carry
    across.
  - **Detecting changes:** the phone spots its own changes at sync time (`detectChanges`, a
    fingerprint per item), so none of its many edit points had to change.
  - **Taking in the PC's changes:** `applyRecords` brings the PC's newer changes back and updates
    the phone's memory, so nothing echoes back. Junk and unknown record types are refused.
- **What syncs:**
  - **Collections:** people, payslips, price watches, reminders, pay settings (rate, break,
    cycle, payday week, travel) and sleep settings.
  - **The phone's payday working-out** (it has every shift, worked ones included; the PC only
    gets upcoming shifts).
  - **Phone-only:** PIN, alarms, spending apps and the like stay on the phone.
- **PC:**
  - **`LifeStore`** (`life.json`, atomic saves, damaged-file recovery) is wired into
    `/api/import` and `/api/sync` (`life` in SyncToPc / SyncFromPc), with the import log and
    reply counting Life records.
  - **New read-only tool `life_info`:** payday (as the phone worked it out), payslips, pay
    settings, people, price watches, reminders and sleep. Alton on the PC can already answer
    "when's my next payday and how much?".
- **Phone:** `lifeData()` and `takeLife()`. It sends Life records when anything changed (or on
  the first sync) and takes the PC's newer ones back.

**Files:**

- **New:** `shared/life-sync.ts`, `main/services/life-store.ts`, `main/services/life-info.ts`.
- **Changed:** `context.ts`, `index.ts`, `safe-json.ts`, `shared/phone.ts`, `ipc/remote-api.ts`,
  `extra-tool-defs.ts`, `anthropic-provider.ts`, `ipc/toolbox.ts`, `phone/src/main.ts`.
- **Tests:** `tests/life-sync.test.ts` (6), `tests/main/life-store.test.ts` (4),
  `tests/main/phoneApi.test.ts` updated.

**Tests:**

- **Suite:** 983 passing; typecheck, lint and both builds clean.
- **End to end over the dev copy's real phone link** (port 47616, paired by code):
  - **Arrival:** 3 records taken in.
  - **No duplicates:** resending the same records changed nothing.
  - **Order respected:** an older edit was ignored and a newer one won.
  - **Deletion:** kept and passed on.

**Limitations:**

- **Goals:** still owned by the PC (the phone shows them). Two-way goal editing comes with the
  Life screens (D2b).
- **No Life screens yet:** they wait for the chosen design (Stage X). Until then the data is
  visible through Alton (`life_info`).
- **Spending log:** bank notifications stay on the phone (only spending on Claude syncs, as
  before).

**Risks:**

- **Merging:** low to medium; it's new merging logic, but tested both in units and end to end.
  Older phone apps that don't send `life` keep working.

**Next: Stage X**, three design prototypes for you to choose from.

### Stage X: design exploration and the new layout (1.34.0, 29 Nov 2026)

**What happened:**

- **First try:** three standalone designs. The owner disliked them: too plain and office-like,
  and they didn't feel like Alton.
- **Second try:** three layouts built inside the dev copy from Alton's real parts (the backdrop,
  the live core, the real screens): Orbit, Horizon and Presence. The owner liked Orbit and asked
  for a mix, so a fourth, the **Mix**, was built: Orbit's home, Horizon's section switching and
  Presence's calm.
- **Feedback addressed:** backgrounds show through (labels have a dark halo), phone width was
  checked (moments line, swipe between sections), and the boxed Today screen was redone
  unboxed.

**Changes:**

- `components/orbit/OrbitShell.tsx`:
  - **Home:** the orbit, with 9 moons (Today, Chat, Work, Life, PC, Lights, Games, Tasks,
    Settings), lock-on focus, an approvals badge on Work, and annotations.
  - **Inside a section:** a strip of groups with each group's pages, Q/E and arrows, Esc
    home, and swipe on touch.
  - **Top strip:** all the old top bar's chips. The status bar shows inside sections.
- **Section state:** it follows `useUiStore.tab`, so Ctrl+K, Ctrl+number, voice and quick
  actions all keep working. Keys are ignored while typing or while a dialog, Settings or
  Ctrl+K is open.
- **Settings:** `navStyle` gains 'orbit' (default), and `layoutVersion` switches older
  settings once. Sidebar and Classic are unchanged and still selectable.
- **Today:** `TodayOrbit` uses the same Home panels, unboxed via `.orbit-today`, so no Home
  function is lost.

**Tested:**

- **Automated:** 6 new tests (tests/orbit.test.tsx) for the default and migration, every
  section being reachable, moons and Esc, following outside section changes, Q/E and number
  keys, and keys being ignored while Settings is open.
- **Dev copy:** older settings switched to orbit; Today, PC › Engine Room and Esc home all
  worked; phone-width screenshots were checked.

**Not yet:** section screens other than Today still use their boxed panels (to be restyled as
each stage touches them: D2b next), and the phone app gets this layout in stage E.

### Stage D2b: Life screens on the PC (1.35.0, 29 Nov 2026)

**Changes:**

- **Life screen** (`tabs/LifeTab.tsx`, tab `life`, in the Life group before Notes; the orbit's
  Life moon opens it): glances for payday, next shift and sleep, then Shifts & pay, Payslips,
  People, Reminders, Price watches and Sleep. It's unboxed with halos, like Today.
- **Channels** (`main/ipc/life.ts`): `life.state`, `life.save` (people, reminders, pay, sleep),
  `life.remove` (people, reminders, payslips, price watches) and `life.addShift`. Each change is
  logged in the audit trail.
- **Checks** (`shared/life-edit.ts`): every PC edit is checked before it becomes a sync v2
  record, because the phone puts records straight into its lists. Renames remove the old key.
  Removals are deletion records. Shifts are built from day and times (overnight works) and must
  not be over already.

**Tested:**

- **Automated:** tests/life-edit.test.ts (4) covers the checks, a rename agreeing on the phone
  through `applyRecords`, a removal winning, and shifts. tests/life-tab.test.tsx (3) covers the
  payday glance, adding a shift and a person, and a rename passing the old key. 997 passing in
  all.
- **Dev copy:** a person, a reminder and a shift saved, then a paired test phone's `/api/sync`
  received them (`people:…`, `reminders:…`, `pay:settings`, `payday:next`, plus the shift). The
  test items were removed afterwards.

**Not done (moved):**

- **Goals two-way:** needs the phone side, so it moves to stage E.
- **Shifts:** can only be added on the PC; changing or removing them stays on the phone, which
  owns the rota.
- **Spending:** stays on the phone, as before.
