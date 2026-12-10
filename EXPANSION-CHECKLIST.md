# Alton expansion: progress checklist

How far the big expansion has got. Ticked = built **and** tested, then released. Updated after every
stage. The full plan and each stage's report are in EXPANSION-PLAN.md.

**Progress: 13 of 14 stages done** (A, B, C, D1, X, D2, E, F, G, I, J, K, L) · last updated 10 Dec 2026 · version 1.72.0 (H done apart from CurseForge and mod.io, which need their keys)

---

## ✅ A. Audit and plan

- [x] Everything on the PC listed (13 sections, 12 settings pages, 84 tools)
- [x] Everything on the phone listed (6 screens, phone-only powers, 37 tools)
- [x] What the phone has that the PC doesn't
- [x] Mods, game detection, sync and safety checked
- [x] Design, navigation and the order of work agreed with you

## ✅ B. Design system (1.30.0)

- [x] One set of colours, spacing and text sizes shared by the PC and phone
- [x] Light mode (Dark / Light / Match Windows)
- [x] Phone follows your whole theme, not just the accent
- [x] Shared buttons, dialogs, empty/error/loading states
- [x] Every theme checked for readability

## ✅ C. New PC layout (1.31.0)

- [x] Sidebar with grouped sections (collapses; icons only on smaller windows)
- [x] Ctrl+K search (sections, settings, quick actions)
- [x] Quick actions on Home
- [x] Settings grouped under headings
- [x] Classic layout still available

## ✅ D1. Alton's work on the PC (1.32.0)

- [x] New "Work & projects" screen
- [x] Ask Alton to work on something (pick who does it, or let it choose)
- [x] Active, queued and finished work, with details and checked results
- [x] Pause, resume, cancel (asks first), change priority, edit queued work
- [x] Projects: start, pause, resume, cancel, next run
- [x] Agent Mode status with pause and stop
- [x] Approvals waiting, and the history of what you approved or denied

## ✅ X. Design exploration (your request: comes before more screens)

_First try (three plain standalone designs) dropped: too office-like, not Alton. Second try keeps Alton's look (space, the core, your themes) and changes the layout._

- [x] Three genuinely different layouts: Orbit, Horizon, Presence (no sidebar, no dashboard grid)
- [x] A fourth, "Mix", from your feedback: Orbit home, Horizon-style switching inside sections, Presence calm
- [x] Working previews inside the dev copy with live data and the real screens: Home, Chat, Work, Life, PC, Lights, Games and Mods, Tasks
- [x] How each would look on the phone (phone-width screenshots)
- [x] Pros and cons of each (LAYOUT-OPTIONS.md)
- [x] You picked the Mix: it's now Alton's layout on the PC (1.34.0); the phone gets it in stage E
- [x] Your background, theme and avatar show through it
- [x] One tidy top row; themes behind one colour button (1.34.3)
- [x] Sections use the full width, with Alton as a small core in the strip (1.34.1)
- [x] Today redone as a calm glance: next shift or event, timers, weather, music (1.34.2); every old panel under "All panels"
- [x] Old layouts kept: Settings › Appearance › Navigation (Orbit, Sidebar, Classic)

## ✅ D2. Life on the PC (your job, money, personal)

_Split: the data and sync part now; the screens after you've picked a design._

- [x] Shifts: see them, and add one on the PC (1.35.0); change and remove them too (1.55.0)
- [x] Payday and pay (every 4 weeks, payday week not included), editable on the PC (1.35.0)
- [x] Payslips (1.35.0)
- [x] Money: price watches (1.35.0). Spending from bank notifications stays on the phone; offers and selling come with the phone redesign (E)
- [x] Sleep (1.35.0)
- [x] People, with renames that don’t leave duplicates (1.35.0)
- [x] Reminders (1.35.0)
- [x] Goals editable on both PC and phone (1.42.0)
- [x] Phone lock has a number pad (1.42.0); smoother, unlocks by itself (1.42.2)
- [x] Each mod you have says what it does (Skyrim, Red Dead) (1.42.0); ask Alton in chat too (1.42.1)
- [x] Better sync: no duplicates or lost edits when both sides change (1.33.0)
- [x] Pay settings, payday, payslips, people, price watches, reminders and sleep reach the PC (1.33.0)
- [x] Alton on the PC can answer "when's my next payday and how much?" (1.33.0)
- [x] Your work on the PC too (your request): a month rota calendar, change and remove shifts, at-work notes and work settings, synced both ways (1.55.0; needs the 1.55 phone app)
- [x] Ask Alton in chat on the PC about your rota and pay, and add, move or remove shifts (asks first) (1.55.0)
- [x] Read your rota from screenshots on the PC, checked by you before adding (1.55.0)

## ✅ Extra: Red Dead Redemption 2 mods (your request)

- [x] Finds RDR2 (Steam, Epic, Rockstar launcher, or a folder you choose) (1.36.0)
- [x] Shows Script Hook, the ASI loader, Lenny’s Mod Loader, script mods and LML mods (1.36.0)
- [x] Mods on and off by moving them, never deleting (1.36.0)
- [x] “Ready for Online” and “Mods back on” (1.36.0)
- [x] Warns when the game was updated after Script Hook (1.36.0)
- [x] Sets mods up for you: Nexus link, newest download or a file; unpacks, places every file, shows a preview first (1.37.0)
- [x] Checks files against Nexus, never runs anything from a mod, keeps what it replaces, "Take out" (1.37.0)
- [x] In-game keys and notes pulled from the mod's readme (1.37.0)
- [x] Give it a list: finds each mod (Nexus, GitHub, Script Hook’s site), skips what you already have, one yes installs them all (1.39.0)
- [x] Updates: checks your mods against Nexus/GitHub and updates them (1.39.0)
- [x] Fixed: RDR2 folders only administrators can change (one-time “Let Alton manage mods here”) (1.39.0)
- [x] Script Hook RDR2 from its own site (you allowed dev-c.com): shows your version and the newest, one-press update (1.38.0)

## ✅ Extra: Skyrim mods (your request)

- [x] Finds Skyrim SE, reads Vortex’s mods, checks they’re actually in the game (1.40.0)
- [x] Plain-words problems with a fix button: not deployed, SKSE missing, Address Library mismatch (1.40.0)
- [x] Crash logs: says which mods the last crash points at (1.40.0)
- [x] Play with mods (through SKSE) (1.40.0)
- [x] Plugins that won’t load: which mod, update or switch off in Vortex, with save warnings (1.42.3)
- [x] Mod list and updates, with Vortex doing the installing (1.40.0)

## ✅ Extra: Sons of the Forest mods (your request)

- [x] Finds the game in Steam, checks RedLoader (the mod loader) is in place (1.43.0)
- [x] Every mod with what it does, from its own description (1.43.0)
- [x] Missing mods other mods need (SimpleNetworkEvents for Banking and Shops), with a Nexus search (1.43.0)
- [x] Switch mods on and off (moved aside, never deleted; warns which mods need it) (1.43.0)
- [x] Alton can read them in chat (1.43.0)
- [x] Install from a mod list (Nexus, GitHub, sotf-mods.com by hand) and update mods, with a preview and backups (1.44.0)

## ✅ E. Phone redesign

- [x] Phone uses the shared design: themes, space backgrounds and now the orbit (1.41.0)
- [x] New bottom bar: Home, Chat, Life, PC, More; Home is the orbit (1.41.0)
- [x] Bigger touch targets on the bar and Home; Life pages behind one tab with swipe (1.41.0)
- [x] Alton's work on the phone: see tasks and projects, pause / carry on / stop, ask for new work (1.45.0)
- [x] Phone code split up so it's safer to change (1.46.0)

## ✅ F. Search everything

- [x] Search notes, lists, goals and memories (1.47.0)
- [x] Search work and projects, and chat titles (1.47.0)
- [x] Search games and mods: installed games; RDR2, Skyrim, Sons of the Forest and Cyberpunk mods (not Minecraft) (1.47.0)
- [x] Search from the phone too: its own data, plus the PC's when connected (1.47.0)

## ✅ G. Game library

- [x] Steam and Epic (with versions, moves, uninstalls) (1.48.0)
- [x] GOG, Xbox, EA, Ubisoft, Battle.net, plus Rockstar (1.48.0; Ubisoft and Battle.net games checked with sample data, as none are installed here)
- [x] Add a game by hand (1.48.0)
- [x] Refresh button, and clear messages for what can't be detected (1.48.0)

## ⬜ H. Mods: browse, download, install

- [x] Mod sources: Nexus, Modrinth, Steam Workshop (1.49.0; the Workshop shows installed items, and searching it opens Steam)
- [ ] CurseForge and mod.io (switched on once you have their keys)
- [x] Browse, search and mod details (1.49.0)
- [x] Downloads with progress, retry and hash checks (1.50.0; Modrinth checked with a real download; Nexus Premium downloads checked with sample answers, as this test copy has no Nexus key)
- [x] Install plan reviewed before anything changes (1.51.0; a real install checked into a test game folder; Red Dead, Sons of the Forest and Minecraft installs checked with tests, not pressed on the real games)
- [x] Installed mods: update, disable, uninstall (1.52.0; switch off, on, take out and an update with renamed files checked live in a test game folder; Red Dead take out and Minecraft checked with tests)
- [x] Cyberpunk and Minecraft moved into the new Games area (1.53.0; their lists, updates and switch off/on are in Installed mods; checked live with your 615 Cyberpunk mods and 5 Minecraft profiles, buttons checked with tests, not pressed on your real games)

## ✅ I. Compatibility and recommendations

- [x] Compatibility checker (clearly says how sure it is) (1.54.0; "Will it work?" on each mod in Browse mods; checked live with your Minecraft, Red Dead, Sons of the Forest, Skyrim and Cyberpunk mods; 1.54.1 fixed wrong "already installed" matches. 1.71.0: install plans name which mod Alton installed each replaced file came from; unit-tested, not pressed on your real games)
- [x] "Find mods that make … more realistic" style requests (1.56.0; box in Browse mods and in chat; searches checked live on Modrinth, Claude's ranking checked with tests)
- [x] Recommendations that take your installed mods into account (1.57.0; "Suggest for me" in Browse mods, on the Installed mods screen (1.57.1), for any game even with no mods yet (1.57.2), and in chat; sees your mod lists live, Claude's ranking checked with tests)
- [x] Pick several, one install plan with dependencies (1.58.0; a basket that adds what your picks need, skips what you have, picks the right file and downloads all at once; each download still gets its own install plan to review; checked live on Modrinth, Nexus and the downloads button with tests)

## ✅ J. Clean Mods (1.59.0)

- [x] Scan a game and sort files (mod / likely mod / unknown / game file / your data) (1.59.0; Cyberpunk, Skyrim, Red Dead and Sons of the Forest; other games say so instead of guessing)
- [x] Review screen (unknown and protected files never ticked) (1.59.0; they can't be ticked, and the check is repeated before anything moves)
- [x] First confirmation (1.59.0)
- [x] Second confirmation (type the game's name; voice and agents can't confirm) (1.59.0)
- [x] Moved to quarantine, not deleted (1.59.0)
- [x] History and one-click restore (1.59.0; never overwrites; checked live on a scratch game folder, not your real games)

## ✅ K. Mods on the phone

- [x] Recommendations, installed mods and compatibility on the phone (1.60.0; tested in unit tests, not yet on a real phone)
- [x] Download progress and notifications (1.60.0; start a hash-checked download from the phone, see progress, and a message when it finishes)
- [x] Review install and removal plans (final removal confirm stays on the PC) (1.63.0; the phone shows the install plan and an Install button that asks first. For removal it only says what taking out would do: taking out is done on the PC. Unit-tested, not yet tried on a real phone)

## ✅ L. Final testing

- [x] PC and phone sync tested both ways (1.69.1; automated tests on the real sync code: shifts made, edited and removed on either side, newer change wins, repeats change nothing, junk is ignored, no keys or passwords are sent. Not yet timed with your real phone)
- [x] Security and bypass attempts (1.69.1; automated attacks on the real phone server: every route refused without pairing, 10 kinds of wrong token, path tricks, oversized or broken requests, pairing code reuse and lock-out, other websites, upload names. Nothing got through. Not a penetration test by an outside expert)
- [x] Speed and accessibility (1.70.0; automatic checker on every PC screen and the main phone screens, problems fixed except one calendar-button wording; window up in 1.4 s, screens switch in under 35 ms on this PC. Not tried with real screen reader software, and speed not measured on your phone)
- [x] Long-running and crash-recovery tests (1.70.0; 15 minutes and 1,153 screen changes with steady memory, hundreds of record changes across restarts, half-written and damaged files recovered. Not a days-long run or a real power cut)

## ✅ Extras you asked for

- [x] Turn the music down while Dead by Daylight runs, so quiet game sounds can be heard (1.61.0; only Spotify's own volume in the Windows mixer, restored when the game closes; checked live on this PC's mixer, and a real game session is for you to try)
- [x] Playlist sorter: swipe through an old Spotify playlist or Liked Songs, keep or skip, and make a new private playlist (1.62.0; unit-tested only: it needs your own Spotify developer app and Premium, so I couldn't sign in to test it live)
- [x] The playlist sorter on your phone (1.72.0; run by the PC, so the Spotify sign-in stays there; tested with sample answers and looked at on a phone-sized page, not with a real Spotify account or your phone)
- [x] Song suggestions from what you kept: more by the same artists, and new artists in the same style (1.62.0; Claude names the songs and each is found on Spotify, since Spotify's own recommendations are closed to new apps)
- [x] Songs from a friend's playlist in the sorter: paste song links or "Title - Artist" lines, sort several playlists together (1.64.0; Spotify won't let any app read a playlist you don't own or share, so pasting is how a friend's songs get in)
- [x] A second Spotify account (can be a free one) alongside the first, switch between them (1.64.0; the free account has to be added under User Management in your Spotify developer app; not tried with a real account yet)
- [x] Sort songs from both Spotify accounts at once, and choose which account gets the new playlist (1.65.0; unit-tested, not tried with your real accounts yet)
- [x] Add songs by a specific artist, and pick from artists you have few songs by (1.66.0; unit-tested, not tried against live Spotify yet)
- [x] Change or remove shifts by asking on the phone, and changed times survive a rota re-read (1.68.0; unit-tested, not tried on your phone yet)
- [x] Add already-worked shifts from the PC (1.68.1) and sync phone and PC within seconds while the app is open (1.69.0; unit-tested, not timed on your phone yet)
- [x] Check all my mods in one press, and open a suggested mod straight in Browse mods (1.67.0; unit-tested, not tried on your real mod folders yet)

## Added after the plan

- [x] One page for every key (Settings › Keys), including CurseForge and mod.io
- [x] A "New features" page listing what to try
- [x] Phone app update check copes with a refused or unfinished release
- [ ] PC and phone install updates by themselves (built; not yet seen working on a real update)
