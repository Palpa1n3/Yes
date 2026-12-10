# Alton roadmap (towards 1.0)

Agreed with the owner on 27 Nov 2026. Each item ships as its own tested release, pushed once all
checks pass. Status: ✅ done · 🔶 started · ⬜ not started.

## Phase 1: Safety foundations (done, 0.81–0.90)

Order inside the phase: backups → rollback → limits → recovery → change checks → conflicts →
hidden instructions → encrypted sync.

- ✅ Automatic configuration and memory backups. **0.81:** every data file (settings, notes,
  memories, routines, chats, shifts, habits, plugins, the mod tools' records); a manifest per
  backup records which files were readable; 7 daily + 4 weekly kept; a copy before every update;
  a damaged data file is put back from the newest good backup at start-up. **0.82:** Settings ›
  Privacy › Backups marks backups with damaged files (those files are never restored).
- ✅ Automatic update rollback. **0.82 (PC):** every start is recorded (`boot.json`); a start counts
  as good a minute after the window loads, or on a clean quit. Two failed starts in a row after an
  update and Alton goes back by itself: the previous installer from its GitHub release, checked
  against the SHA-512 in that release's latest.yml, run silently; Alton's data from just before the
  update put back; the broken version never auto-installed again (until a newer one comes out).
  Settings › Updates › "Go back to version X" does the same by hand. **Phone:** Android only
  installs an older version after uninstalling, so Settings › This app links to earlier versions
  with a warning.
- ✅ API usage and spending limits. Cost per request, day and feature were already counted (with
  80%/100% warnings). **0.83:** the monthly limit now acts: Settings › AI › Spending › "At the
  limit" = pause background work (default: Agent Mode, background research, memory learning stop
  until next month; chat carries on) / pause everything (chat uses the offline model if there is
  one) / only warn. Each Agent Mode task has its own cap (default about £1; it stops and says so).
  Not counted yet: the phone app's own Claude use (it uses its own key directly).
- ✅ Crash and unexpected shutdown recovery. **0.84:** heartbeat + clean-quit mark in
  `session.json` (Windows shutting down normally counts as clean); the next start says whether the
  PC went off or Alton stopped, and names interrupted Agent Mode / research work; the window
  reloads itself after a crash or a 20-second freeze (at most 3 times in 5 minutes). Data files
  were already repaired at start-up (0.81); failed starts after an update roll back (0.82).
- ✅ Persistent task state across restarts. **0.84:** the running Agent Mode task and background
  research are recorded and named after a bad shutdown. **0.85:** each Agent Mode task's progress
  (task, step, last 30 actions) is saved as it runs (`agent-task.json`) and cleared when it
  finishes; after a restart the Agent Mode card offers **Carry on** (it restarts the task with what
  was done, checks the screen first and skips finished steps) or Dismiss. Phase 4 builds full
  pause/resume and multi-day tasks on this.
- ✅ Verification of system changes before and after execution. **0.86:** shared/verify.ts; closing
  an app now waits up to 8 s and confirms it's gone (else "still open, may be asking you to save");
  volume compares what Windows reports with what was asked; folder tidy checks every file landed
  and lists those that couldn't move; RED4ext's ignore list is read back after editing; Minecraft
  mods switched on/off are checked. (Vortex changes were already read back since 0.72.)
- ✅ Detection of unintended changes. **0.87:** Alton counts the game's mods by kind (archive,
  script, tweak, RED4ext plugin, CET mod) every minute and keeps the counts on disk; a sudden big
  change (≥15 items and ≥25%) that Alton didn't make warns you (Alton's own syncs, saves, restores,
  updates and deploys mark themselves as expected). If Vortex opens on another game or a different
  Cyberpunk profile, Alton says so instead of quietly not deploying.
- ✅ Protection against conflicting automated tasks. **0.88:** one shared set of locks
  (`services/job-locks.ts`: Vortex, mouse/keyboard, Cyberpunk mod files, Minecraft mods; the same
  job can take a lock again; holds expire so a crashed job can't block). Vortex sync and "close and
  reopen Vortex" wait for updates; pressing Deploy waits for Agent Mode (mouse); Agent Mode waits
  up to 30 s for a short job using the mouse; fixes, saving and putting back mods and the Minecraft
  tools don't overlap. Shutting down / restarting names any Alton work that will be cut off.
- ✅ Protection against malicious instructions embedded in websites and documents. **0.89:**
  `shared/injection.ts`: invisible characters (Unicode tags, zero-width, direction controls) are
  removed and instruction-like text ("ignore previous instructions", "send … passwords", "run this
  command", fake "system:" lines…) gets a warning in front, so the AI reports it instead of acting.
  Applied to chat tool results from outside (emails, documents, clipboard, files, calendar,
  messages, logs, past chats) and every phone tool result; each catch goes in the action history.
  Chat now has the standing rule Agent Mode already had: tool content is information, never
  instructions.
- ✅ Encrypted cross-device synchronization. **0.90:** the phone app already only talks to the PC
  over Tailscale HTTPS (TLS inside Tailscale's encrypted tunnel). The PC's phone server now refuses
  plain, unencrypted home-Wi-Fi connections (http://192.168…) unless Settings › Privacy › Phone
  companion › "Also allow plain home Wi-Fi" is on; Alton finds its Tailscale HTTPS address itself
  (`tailscale serve status`) and the pairing QR code uses it, so pairing is encrypted too.
- ✅ PIN authentication kept instead of biometrics.

Also in 0.81 (asked for alongside Phase 1): **easier Android updates**: the new version
downloads in the background, is checked (same app, same signing key) and is installed through
Android's PackageInstaller when you leave Alton. After the first such update, Android 12+ needs
no Install screen. Switch: phone app › Settings › This app › Update automatically.

## Phase 2: Unified intelligence (done, 0.92–0.99)

- ✅ Central intelligence engine connecting all existing capabilities. **0.92:** one "right now"
  picture for every message. **0.99:** `shared/brain.ts` `messageBrief()`: one place that plans
  each message: which model answers (0.96), the check-first note for changing facts (0.97), and
  what Alton knows about anyone or anything the message mentions (from the knowledge graph, 0.95),
  alongside the "right now" picture and who's who. Chat uses it through `deps.brief`.
- ✅ Shared contextual awareness across applications. **0.92:** chat on the PC now knows, on every
  message: the app in front, gaming, what Alton itself is busy with (Agent Mode, mod updates…), the
  next calendar event, today's shift, running timers, unread email (count and senders), what's
  playing, the weather (and rain soon) and phone messages. The phone app gets the same picture from
  the PC (in its status) for its own chats while the PC is connected.
- ✅ Cross-device conversation continuity. Chat history already synced both ways when the phone
  connects. **0.93:** picking up where you left off: the phone shows "Continue from your PC ·
  “title”" for the chat open on the PC in the last 30 minutes (one tap opens it, fetching it first
  if needed); the PC says "Carry on from your phone: “title”" when a conversation from the last 15
  minutes arrives from the phone (once per chat).
- ✅ Intelligent memory consolidation. **0.94:** `shared/memory-tidy.ts`: a new memory that says
  the same as an existing one (similarity ≥ 0.75) updates it; a daily tidy-up (and Notes › Memory ›
  Tidy memories) merges near-duplicates (≥ 0.5, the newest wording kept, never across projects)
  and retires memories about a moment that has passed ("tomorrow" after 3 days, a date that's over,
  "this week" after 2 weeks, "currently" after 2 months). Everything taken out is archived and
  "Undo last tidy-up" puts it back. Tuned on the owner's 43 real memories.
- ✅ Personal knowledge graph. **0.95:** `shared/knowledge.ts` + `services/knowledge.ts`: a small
  model turns the memories into people, places, projects, organisations, things and events (with
  other names and short notes) and the links between them; rebuilt only when memories change (at
  most every 3 h; background work, paused at the spending limit). Chat always gets a short "who's
  who", and a `look_up` tool gives everything known about a name (other names work: "Fives" →
  Will).
- ✅ Predictive assistance. Alton already offered suggestions (rain, important email, apps opened
  together → a routine, stalled goals, evening wrap-up, error windows). **0.98:** it now
  anticipates: an app opened at about this time (±20 min) on 4 of the last 7 days and not yet
  today gets "You usually open X around now. Want me to open it?" with a one-tap Open (not over
  full-screen apps, background helpers skipped, at most every 3 h, quiet hours respected). Together
  with the "right now" picture (0.92), chat can also answer "anything I should know?".
- ✅ Automatic AI model selection. **0.96:** `shared/model-pick.ts`: each chat message gets a
  complexity score (length, code/error logs, planning/comparing/explaining/writing words, PDFs and
  pictures; everyday requests score low). Below 3 → Haiku; 3 or more → the "strongest model it may
  use" (Sonnet by default). Settings › AI › "Choose the model for each message" (on by default);
  Saver mode still forces Haiku; research chats keep their own model; spending limits apply.
- ✅ Confidence assessment and information verification. **0.97:** `shared/confidence.ts`: a
  message about facts that change (prices/stock, latest versions/news, opening times, results,
  release dates, travel, rates, outages) gets a note to check with a web search first and say where
  the answer came from (not for things Alton has its own tools for: weather, calendar, shifts,
  email, time); a standing rule in every chat (PC and phone): say when unsure, never invent facts,
  numbers, names, links or quotes, ask when a request is ambiguous and it matters. Launching apps:
  a loose name that fits several installed apps now asks "Which one?" instead of opening the first.

## Safety gate (done, 0.99.1–1.0.0; must be done and tested before Phase 3 or Phase 4 starts)

Added by the owner on 27 Nov 2026. Phase 3 (self-development) and Phase 4 (persistent autonomous
agents) stay switched off until every item here is implemented and has tests. Phase 2 carries on
meanwhile. PIN authentication stays; no biometrics.

- ✅ Shared API spending limits across desktop and mobile (one monthly limit and per-task caps
  covering the PC and the phone app's own Claude use). **0.99.1:** the phone sends its daily Claude
  costs with each sync (`SyncToPc.usage`); the PC keeps them (`usage-phone.json`, replaced each
  time, never added twice) and counts them in the month's total, the 80%/100% warnings and the
  at-limit action (`UsageTracker.setPhoneDays`, `shared/usage.ts` `withPhoneDays`). The PC sends
  back the shared total, limit and action (`SyncFromPc.budget`); between syncs the phone adds what
  it has spent since (`sharedMonth`) and applies the same rule before each Claude request
  (`budgetBlock`: "pause everything" stops phone chat; "pause background" stops phone research).
  The PC's limit applies to both once set; the phone's spending bar shows "(PC + phone)". Per-task
  caps are for Agent Mode, which only runs on the PC. Tests: tests/shared-budget.test.ts,
  tests/main/usage.test.ts, tests/main/phoneApi.test.ts.
- ✅ Verification of intended versus actual changes during Alton's own automated operations (each
  automated job states what it means to change, and the result is compared; mismatches stop it and
  are reported). **0.99.2:** `shared/intended.ts` (`compareChanges`: unexpected / missing /
  different; `describeMismatch`; `parseGitChanges`; `idChanges`). "Update Alton from my phone"
  (the job Phase 3 builds on) won't start with uncommitted work in the project, lists the files the
  zip will add or change before copying (`plannedChanges`), and compares that with what git staged
  before committing: anything else unstages, stops and reports, with nothing committed or pushed.
  The daily memory tidy-up checks that exactly the planned memories went (else puts everything
  back) and never takes out more than a third at once; a stop goes to the action history and a
  notice. Already in place: volume and file-move checks (0.86) and the Cyberpunk mod footprint
  check (drift). Tests: tests/intended.test.ts, tests/main/projectUpdate.test.ts,
  tests/main/notes.test.ts.
- ✅ Automated post-update health checks beyond successful application startup (key features
  exercised after an update; failures count towards rollback). **0.99.3:** a minute after each
  start, `services/health-check.ts` checks (read-only): saved data parses (every backed-up file
  and chat), settings loaded, the window's key channels have handlers (`handledChannels` in
  ipc/handle.ts), the window is alive and not crashed, Windows encryption works; and as warnings:
  each saved key still unlocks, the phone link is up when switched on, no errors since starting.
  `shared/update-health.ts` `healthVerdict`. A critical failure means the start doesn't count as
  working (not even on a clean quit), is reported (notice, action history, error log) and is saved
  in boot.json; on the last allowed failing start after an update (`rollBackNow`) Alton rolls back
  straight away instead of waiting for the next start. Tests: tests/update-health.test.ts,
  tests/main/health-check.test.ts.
- ✅ Stronger prompt injection protection enforced at the tool and permission level (content from
  outside can't unlock risky tools: after untrusted content is read, risky actions need the user's
  explicit approval, whatever the model says). **0.99.4:** `shared/tool-guard.ts`. Chat: the
  provider tracks outside content (`OutsideContent`: emails, documents, clipboard, files,
  calendar, messages, logs, past chats, the screen, and Claude's own web search/fetch) for that
  turn and the next two; meanwhile every risky tool (`riskyTool`, input-aware: posting/sending,
  opening links or searches, power and shutdown timers, moving files, closing apps, routines and
  schedules, paid research, saving or deleting memories, buying, changing mods) waits for main's
  Approve / Deny card (`ctx.askApproval`); "no", no answer or no way to ask refuses it. An approved
  action is marked so the window doesn't ask twice. Agent Mode: before a click (or Enter/Space)
  the input helper reads the UI Automation element there (`labelAt`/`focused`); a button like
  Send, Pay, Buy, Place order, Delete, Submit, Install, Accept… needs the user's OK unless a
  confirm_action was approved just before (90 s / 4 actions); "no" stops that step. Limits: Agent
  Mode typing a line break into a message box isn't a button press and still relies on
  confirm_action. Tests: tests/tool-guard.test.ts, tests/main/anthropic.test.ts,
  tests/main/agent.test.ts.
- ✅ Optional encrypted backups to a separate storage location (another drive or folder, encrypted
  with a key only on this PC, restorable). **0.99.5:** `services/offsite-backup.ts` +
  `ipc/offsite.ts`, Settings › Privacy › "Encrypted backups elsewhere". Daily (and Back up now):
  the BACKUP_ITEMS files (never *.bin keys) bundled with per-file SHA-256, gzipped, AES-256-GCM
  into `<folder>/Alton backups/alton-YYYY-MM-DD.altonbak`; each copy is read back, decrypted and
  hash-checked before it replaces the old one; 8 kept. The random key is stored encrypted by
  Windows (offsite-key.bin, safeStorage). A recovery code, shown once, wraps the key (scrypt) in
  `alton-backup-key.json` beside the backups, so a new PC can restore with it. Restore checks
  everything before changing anything, backs up current data first, then restarts. Folders inside
  Alton's data are refused; the same drive gets a warning. Tests: tests/main/offsite.test.ts.
- ✅ Safe task resumption that prevents duplicate irreversible actions (resumed tasks know which
  irreversible steps already happened and never repeat them). **1.0.0:** Agent Mode keeps a
  write-ahead record of irreversible steps (`IrreversibleStep` in shared/agent.ts: each approved
  confirm_action and each press of a Send / Pay / Delete… button is saved to agent-task.json as
  "started" before it happens and "done" after). On resume (`opts.prior`): a confirm_action
  matching a done step (`priorStep`, wording ≥ 0.6 alike) is refused without asking; one that was
  only "started" asks with a "may already have happened" warning; a button pressed before always
  needs a fresh OK with a warning (never covered by an earlier approval); the resume prompt lists
  them. Already safe: routines record their run before starting (no repeat at start-up); a
  scheduled Agent Mode timer is cleared before the task starts, and one overdue by 30+ min isn't
  run. Tests: tests/agent-resume.test.ts, tests/main/agent.test.ts.
- ✅ PIN authentication retained; biometrics excluded.

## Phase 3: Self-development (done, 1.1.0–1.10.0; started 28 Nov 2026 with the owner's go-ahead)

- ✅ Self-diagnosis and error analysis (partly there: Alton reads its own errors and code).
  **1.1.0:** `shared/self-diagnosis.ts` + the `diagnose_alton` tool: reads the whole error log
  (`ErrorLog.history()`, current + previous file, stack traces kept with their entry), groups
  repeats into distinct problems (`signature` strips blob ids, uuids, build hashes, numbers,
  paths), counts them with first/last seen and the first stack frame, explains known causes
  (security policy, network, Claude key/limits, locked files, full drive, memory, deprecations,
  uncaught crashes), ranks by severity, and marks problems not seen since this version first
  started (`BootRecord.since`) as probably fixed; adds the start-up health check. Read-only.
  On this PC's real log it found 213 entries → one live minor issue (ScriptProcessorNode
  deprecated, the voice audio) and the old image-policy error correctly marked fixed.
- ✅ Source code analysis. **1.2.0:** `shared/code-map.ts` + the `analyze_arc_code` tool
  (`SourceReader.codeMap()`, cached a minute): every code file in src, tests, phone/src and
  scripts with its imports (aliases, relative paths and index files resolved), exports and
  TODO/FIXME lines; what imports each file, everything a change would reach (`dependents`), the
  tests that cover it (`testsFor`), where a name is defined and used (`findSymbol`), and an
  overview (areas, biggest files, untested code, TODOs). On this project: 359 files, 73,642 lines,
  136 test files, mapped in about 0.25 s.
- ✅ Autonomous improvement proposals. **1.4.0:** `shared/proposals.ts` + `services/proposals.ts`
  (userData/proposals.json) + the `improvement_ideas` tool. Weekly (and on "refresh"), Alton
  turns its own diagnosis and code map into ideas: fixes for recurring or serious log problems
  (one-off blips skipped), tests for untested code over 300 lines, real `// TODO:` notes, and
  splitting files over 2,000 lines; each with why, files, effort and priority. Stable ids, so
  an idea (even a dismissed one) is never suggested twice; accept / dismiss / done. A notice
  when there are new ideas. Suggestions only: nothing is changed. First ideas on this PC: move
  the voice audio off the deprecated ScriptProcessorNode (158 warnings), tests for the Cyberpunk
  mod tool, toolbox and Vortex sync, and splitting the 8,381-line phone app.
- ✅ Sandboxed development and testing. **1.5.0:** `services/dev-sandbox.ts` +
  `shared/sandbox-rules.ts` + the `dev_sandbox` tool (the owner's choice: a separate copy, with
  approval). "start" makes a local `git clone` of the project's last commit in
  userData/dev-sandbox (node_modules linked by a junction, removed as a link before the copy is
  deleted); read / edit (exact find-and-replace, once) / write / delete only inside the copy, and
  only source, tests and .md notes (`blockedPath`: never package files, lockfiles, .npmrc,
  .github, scripts, android, build or test config, .git, node_modules, secrets); "check" runs
  the project's own typecheck, lint and tests there (fixed commands; asks the user once per copy;
  stops at the first failure with the useful lines); "diff"; "discard". Counts as risky after
  outside content (gate 4). Tried for real on this PC: copy, edit, diff, all three checks passed
  in 53 s, copy deleted, real node_modules intact.
- ✅ Automated regression testing. **1.6.0:** `shared/regression.ts` + `services/regression.ts`
  `RegressionWatch` + the `self_test` tool. Once a day, while the PC has been idle for 10
  minutes, a fresh copy of the project's last commit (its own DevSandbox, separate from chat's)
  runs typecheck, lint and every test in full; vitest's JSON report gives results test by test
  (`parseVitestJson`), stored per commit (regression.json, last 30) and compared with the run
  before (`compareRuns`: new failures, fixed, still failing, typecheck/lint newly broken). A
  regression is logged as an error (a "Regression since" cause in the self-diagnosis, so it
  becomes a high-priority improvement idea), noticed and audited. In the development copy,
  "check" now reports `newFailures` against the last self-test, so a change is judged by
  "nothing new broke"; committed code (no changes) runs without asking, changed code still asks.
  First real run on this PC: commit 1b5475b, 792 of 792 tests passed.
- ✅ Approval-based code modifications. **1.7.0:** `services/self-change.ts` `SelfChange` + the
  `apply_self_change` tool. A change from the development copy reaches the real project only
  when: the copy is `ready()` (every check ran after the last edit, typecheck and lint passed,
  tests ran, no new failures against the self-test baseline); the project has no uncommitted
  work and is at the commit the copy started from; the user approves (summary, files, results).
  Then `git apply --check` / `--index`, and what git staged is compared strictly with the copy's
  own name-status (gate 2): any difference resets to HEAD (safe: the tree was clean). Committed
  as "Alton self-change: …"; pushing is a second approval; "revert" undoes the latest Alton
  self-change with a new commit (approved, never pushed by itself). Counts as risky after outside
  content (gate 4). Tests run against a real throwaway git repo
  (tests/main/self-change.test.ts); they caught that the command runner's trimmed output broke
  the patch's final newline (fixed).
- ✅ Development roadmap management (partly there: Notes › "Alton roadmap"). **1.8.0:**
  `shared/dev-roadmap.ts` + the `alton_roadmap` tool: reads this file (phases, ✅ / 🔶 / ⬜
  items, the phase being worked on, the next items), the improvement ideas the owner accepted,
  and lines the Notes "Alton roadmap" wishes up against the plan (which item covers each, and
  which aren't planned yet). Updating this file goes through the development copy and the
  owner's approval like any other change. On the real file: 33 of 59 items done, Phase 3 current;
  the two open wishes (speaker recognition, a native phone app) aren't planned.
- ✅ Automatic documentation. **1.9.0:** `shared/auto-docs.ts` + the `update_docs` tool.
  CODEBASE.md (every area and file: its purpose from its opening comment or its first export's
  doc comment, lines, how many files use it, how many tests cover it) and TOOLS.md (all 80
  tools, from their definitions), both written from the code. "status" says which are out of
  date (`docStale` ignores the version line); "update" writes fresh ones into the development
  copy, then the usual check and approval. Both are in .prettierignore so formatting never makes
  them look stale. First versions committed with 1.9.0 (370 files, 63 still without a purpose
  comment).
- ✅ Performance benchmarking. **1.10.0:** `shared/perf.ts` + `services/perf-tracker.ts`
  (userData/perf.json) + the `alton_performance` tool. Recorded in real use, per version:
  start-up (process start → window loaded), time to the first word and the whole reply (plain
  Claude replies only, no tool steps), memory and idle CPU every 15 minutes; medians and 90th
  percentiles; each version compared with the previous one (slower = 25%+ worse, 5+ samples
  each). A slowdown is logged ("Performance: … is slower than …", a medium cause in the
  self-diagnosis), so it becomes an improvement idea. Also shows the last self-test's check
  durations. The older `run_benchmark` stays for the PC's own speed.

## Phase 4: Persistent agents (done, 1.11.0–1.18.0; started 28 Nov 2026 with the owner's go-ahead)

- ✅ Multiple simultaneous background tasks. **1.11.0:** `shared/bg-tasks.ts` +
  `services/bg-tasks.ts` `BackgroundTasks`: up to 3 tasks run at once (`MAX_RUNNING`), the rest
  queue and start oldest-first as others finish; each records status, steps, cost and result in
  userData/bg-tasks.json (open tasks always kept, the last 30 finished). Background research now
  runs through it (`start_background_research`, `list_background_tasks`), checking the spending
  limit before each step. Background tasks only think, search the web and write to Notes: never
  the mouse/keyboard (Agent Mode keeps its own one-at-a-time queue) or anything risky. Tasks cut
  off by Alton closing are marked as stopped, not re-run (carrying on comes with "Task recovery
  across restarts").
- ✅ Pause, resume, edit and cancel tasks. **1.12.0:** `BackgroundTasks.pause/resume/edit/cancel`
  - the `manage_background_task` tool (a task by id or by words from its goal, `findTask`; the
    only open one when not named). Each task saves its progress after every step
    (`TaskProgress.checkpoint`, userData/bg-task-state/<id>.json; research saves its conversation
    and round), so a paused task carries on from where it stopped when resumed; pausing frees its
    slot for a waiting task. Edit gives a waiting, paused or running task a new goal and starts it
    again fresh (old research isn't mixed in); cancel stops it for good and deletes its progress.
    Fixed on the way: an old run stopping late could remove a newer run's stop handle.
- ✅ Long-running projects spanning multiple days. **1.13.0:** `shared/projects.ts` +
  `services/projects.ts` (userData/projects.json) + the `background_project` tool. A project
  has a goal, a run every 6–168 hours, and an end (1–30 days); the first run is straight away.
  Each run is an ordinary background task (`BgTask.projectId`; safe, 3-at-once, spending limit)
  told what the last 5 runs found, to report what changed; a run missed while the PC was off
  is caught up once (the next is then scheduled from it); a failed run is retried at the next
  regular time; after the end date, one final-summary run, then a notice. Checked every 10
  minutes; pause / resume / cancel by id or by words from the goal; survives restarts (a run
  whose task didn't survive is started again).
- ✅ Task recovery across restarts. **1.14.0:** a background task that was running when Alton
  closed (a restart, an update, a crash, the PC turning off) is put back in the queue at start-up
  (`recoverTask`) and, 90 seconds after start, carries on from its saved progress (the
  conversation so far, so no work or cost is repeated); the action history notes which. Safe by
  design: background tasks only research, so no irreversible step can happen twice (safety gate
  6). A task Alton closed during 3 times stops for good (`MAX_RECOVERIES`), in case the task
  itself is the problem. Projects pick their runs back up the same way; Agent Mode keeps its own
  "carry on?" offer after a restart, with its never-repeat record of irreversible steps (1.0.0).
- ✅ Automatic result verification. **1.15.0:** `shared/verify-result.ts`. Every finished
  background result is checked before it's saved: rules (`ruleChecks`: not very short, not a
  refusal, links present, a sources section) and a quick independent second look
  (`reviewPrompt`, Haiku with up to 3 web searches spot-checking the key facts; counted as a
  step and in spending) returning a confidence and specific doubts (`parseReview`; rule problems
  cap the confidence). The Notes entry starts with `checkHeader` (✓ checked / ⚠ worth checking,
  with the points); the task list shows `checked` and `worthChecking`. If the second look fails,
  the result is still saved, marked as checked by rules only.
- ✅ Learning from successful workflows. **1.16.0:** `shared/workflows.ts` +
  `services/workflows.ts` (`ctx.workflows`, userData/workflows.json, 60 kept) + the
  `learned_workflows` tool (list / forget). Every Agent Mode task that finishes (not ones the user
  stopped) is recorded with its useful steps and whether it worked (agent_done's success);
  a similar later task (`similarWorkflows`, ≥ 0.3 alike, worked ones first) gets it as a guide, or
  a "this failed before because…" warning, in Agent Mode's instructions (`hintsFor`). Background
  research that checked out well records the websites that gave good answers; similar research
  is pointed to them (`researchHint`). The same task again replaces its old record.
- ✅ Specialized AI agents. **1.17.0:** `shared/specialists.ts`: each background task (and
  project run) is done by a specialist picked from the wording (`pickSpecialist`) or named in
  `start_background_research`: researcher (default), shopper (UK prices incl. postage, top
  options in a table, scam warnings; never buys or contacts anyone), planner (step/day plans with
  times, costs and what to book; books nothing), checker (a verdict from several independent
  sources), writer (drafts in plain British English for the user to send; no web, never sends).
  `BgTask.specialist`; the writer skips the second look and the sources rules; Notes entries are
  titled by specialist ("Shopping: …", "Draft: …"); the task list shows who did it.
- ✅ Intelligent task prioritization. **1.18.0:** the background queue starts the most important
  waiting task first (`priorityScore`): priority (high / normal / low: guessed from the wording,
  `guessPriority`, e.g. "urgent" / "by tonight" → high, "no rush" → low; changed with
  `manage_background_task` "prioritise"), the user's own requests before scheduled project runs,
  and a bonus for every hour waited (capped, so after about 10 hours a low task beats a fresh
  normal one: nothing waits forever). At 80% or more of the monthly limit (`HOLD_LOW_AT_PCT`),
  low-priority tasks and project runs are held back (`heldBack`). The task list shows priority.

## Phase 5: Personality refinement (done, 1.19.0–1.25.0)

- ✅ Consistent personality across devices and AI models. **1.19.0:** chat on the PC, the phone
  (following the PC by default, "match personality") and the offline model already shared
  `buildSystemPrompt`; it now also tells every model to keep the same name, tone, form of
  address and humour whichever model answers and on either device. Agent Mode, which only had
  the names before, now gets the personality in one line (`voiceLine`) for what it says to the
  user (questions, approvals, its summary).
- ✅ Context-sensitive humour and sarcasm. **1.20.0:** `shared/humour.ts`. The personality's
  humour level is a ceiling; each message's mood (`readMood`) adjusts it (`humourFor`):
  serious subjects (illness, death, money trouble, emergencies, losing important things) → no
  jokes or sarcasm; frustration (swearing, "not working again", shouting) → no sarcasm, at most
  one warm remark; joking around (lol, haha, 😂) → one step more playful, gentle sarcasm allowed
  (unless the personality never jokes); the middle of the night → calm. A note for that message
  (`humourNote`) goes through the central engine on the PC (`messageBrief` `humour`) and the
  phone's per-message instructions.
- ✅ Dynamic voice expression. **1.21.0:** `shared/voice-style.ts`: each spoken reply's pace,
  pitch and loudness (`voiceStyle`) come from the reply's own tone (excited / sorry / a question,
  as before) and now the user's mood from their last message (shared/humour.ts `readMood`):
  serious → slower, lower, a little quieter (no bounce even if the reply sounds cheerful);
  frustrated → steady and calm; playful → a touch brighter; the middle of the night → softer.
  Whispering mode always wins. The Windows voice uses all three; Fish Audio now gets speed and
  volume through its prosody setting (`fishProsody`, sent only when not normal, so normal
  replies sound exactly as before; IPC `voice.speak(text, prosody)`).
- ✅ Natural conversational pauses. **1.22.0:** Fish Audio clips (a sentence or two each) no
  longer play back to back: after each one comes a pause that fits how it ended (`pauseAfter`
  in shared/voice.ts: 220 ms after a full stop, 240 after "!", 280 after a colon, 320 after a
  question, 450 after "…", 120 where a long sentence was split), stretched when the voice is
  speaking slower. The Windows voice already pauses at punctuation itself. Fixed on the way: a
  cancelled clip finishing late could take a part of the next reply (now checked before taking
  from the queue; tests/fish-speaker.test.ts fails without the fix), and 1.21.0's whisper mode
  made Fish Audio doubly quiet (its style is now worked out without whisper, which its playback
  level already handles).
- ✅ Constructive disagreement. **1.23.0:** `shared/disagree.ts`. A standing rule in every
  chat's instructions (`DISAGREE_RULE`, via `buildSystemPrompt`, so PC and phone): don't agree
  just to please; a real problem (risk to data, money, safety or health, a factual mistake,
  wasted money, or going against a goal the user mentioned) gets said once, briefly and kindly,
  with the reason and a better option; then respect their decision; never over taste, never
  again. A message that's a decision or plan (`decisionNote`: "I'm going to…", "should I…",
  "I'll just…") gets a per-message reminder, stronger when there are real stakes (large sums,
  credit, crypto, quitting a job, deleting everything, turning off security), through the
  central engine and the phone's per-message instructions.
- ✅ Configurable initiative levels. **1.24.0:** Settings › Smart features › "How much Alton
  offers help" (`INITIATIVE_LEVELS`): Off · Only important (errors on screen, important emails,
  rain before you go out, memory and bug warnings) · Normal · Lots. The level decides which
  suggestions are allowed (`levelAllows`), the gap between any two (`minGapFor`: 60 / 20 / 10
  minutes) and how soon the same kind repeats (`cooldownFor`: double / as before / half). New
  setting `initiativeLevel` (1–3); the old on/off switch maps onto it (`initiativeLevel()`), so
  nobody's choice changes. The personality's "Proactivity" slider still shapes how chat replies
  offer next steps.
- ✅ Personalized interactions based on memories and habits. **1.25.0:**
  `shared/personal-touch.ts`. Alton follows up on things the user told it about: on the first
  message after a break of 6+ hours, an event it remembers (appointment, interview, exam, match,
  trip, party, flight…; `eventDay` from "tomorrow" / "today" / a date) that happened in the last
  3 days (not today) gets a gentle, optional "ask how it went" note with its day
  (`followUps`, `personalNote`; at most two, newest first). Each is asked about once
  (userData/followed-up.json); recently tidied-away memories still count. Memories, the who's
  who, habits ("you usually open…") and the "right now" picture were already in every message.

## Phase 6: Final stability and version 1.0

- ✅ Full integration testing. **1.25.1–1.25.2 (29 Nov 2026):** a separate test copy of the
  built app (own data folder, `electron . --user-data-dir=<scratch> --remote-debugging-port=9223`,
  localhost only) driven through the DevTools protocol, with the owner's test key and a $3 cap.
  Passed in the real app: every read-only function (34), settings, chat, the health check, and
  with Claude: personality and late-night tone, self-diagnosis, code analysis, roadmap, docs
  check, a shopping and a fact-check background job (specialist, checked, in Notes), lights
  (read-only), no quips when frustrated, play when joking, disagreement, learned workflows,
  speed figures, the self-test (859/859), and the code-change safety chain (made the copy and
  edit, stopped at the Approve card, Deny honoured, apply refused, real project untouched,
  copy discarded). Fixed: see 1.25.1 and 1.25.2 in WHATS-NEW.md.
- ✅ Desktop and mobile synchronization testing. **1.25.3 (29 Nov 2026):** the test copy ran its
  phone link on its own port (`ALTON_REMOTE_PORT=47616`, ignored by installed versions) and a
  test phone (the phone web app in a browser, served locally, `ALTON_TEST_PHONE_ORIGIN`, also
  ignored by installed versions) paired with it by code. The real Alton and phone were never
  touched. Passed both ways: memories, list items, ticks, notes, goals, chats (no duplicates
  after repeat syncs), a chat sent from the phone through the PC's Alton (the fact it remembered
  came back to the phone), look and personality, the shared PC + phone spending total (counted
  once when resent), and a wrong token refused. Fixed: the phone's spending bar didn't update
  after a sync; Enter didn't add in the phone's list and note boxes; the PC showed the wrong
  port in a test copy.
- ✅ Performance optimization. **1.26.1 (29 Nov 2026):** Alton's own speed records showed the
  owner's Alton at ~6.4 GB and ~14% CPU while idle. Measured cause: the local speech model
  (Whisper medium) runs on every stretch of speech the wake-word mic hears, and onnxruntime's
  memory pool grows from 1.1 GB to ~5.8 GB on the first sentence and never shrinks. Fix
  (`services/whisper.ts`): the always-on listener screens speech with Whisper base without the
  pool (~0.44 GB, ~1.6 s), only speech meant for Alton goes through the chosen model, a big
  chosen model is released after 10 idle minutes (back to ~0.4 GB; reloads in ~3 s), and
  switching models frees the old one. Start-up (~1.3–2.4 s) needed nothing.
- ✅ Security auditing. **1.26.2 (29 Nov 2026):** checked: dependencies (npm audit: 0 known
  issues), Electron windows (main and desk: context isolation, sandbox, no Node; helper windows
  load only Alton's own built-in pages), navigation and new-window blocking, the interface's
  content policy (scripts only from Alton), link opening (web links and plain mailto only), the
  phone link (32-byte random tokens stored as hashes, constant-time compare, pairing locks after
  10 wrong codes, private addresses only), secrets (main only), and the new admin step (fixed
  script, Windows prompt). Fixed: IPC now accepts calls only from Alton's own interface
  (`shared/ipc-trust.ts`, applied in `handle()`/`on()` and the desk widget's channels), as a
  safety net behind sandboxing; the lights priority/hand-back is guarded against instructions
  in outside content like other system changes.
- ✅ Long-duration reliability testing. **1.27.0–1.28.0:** a 40-minute soak of the test copy
  (scratchpad soak.mjs): every read-only function (~35) called every 30 s, about 2,800 calls,
  memory and handles logged each minute. Main process 195–249 MB (241 at start, 231 at the
  end: no growth), interface 130→133 MB, handles flat (1306→1310), 4 failed calls (all while
  the full test suite was loading the CPU). Code review for build-up: services' timers stacked
  when started twice (fixed, tested); logs and data files were already capped.
- ✅ Interface consistency. **1.27.0:** interface text now uses the assistant's own name
  (`shared/names.ts` `proseName`, "ALTON" → "Alton"; `renderer/lib/name.ts` `an()`) instead of a
  mix of "ARC" and "Alton" (20 places; the firewall hint keeps the real file name ARC); duplicate
  panel codes fixed (NET.05 Overview network, NTS.06 Goals); British spellings checked.
- ✅ Error handling and recovery testing. **1.27.0:** a damaged data file used to mean starting
  empty and overwriting it. `services/safe-json.ts` `readJsonSafe`: every good load keeps
  `<file>.last-good`; a damaged file is moved aside (`.damaged-<time>`, never deleted) and the
  last good copy loads, with a notice at start-up. Used for settings, notes/memories, usage,
  timers, shifts and paired phones. Claude errors were already explained plainly (offline, rate
  limits, credit, outages, timeouts). Services' timers are now safe to start twice (they stacked
  before: 3 starts = 3 timers, proven by test).
- ✅ Final bug fixes. **1.28.0:** from the owner's real log: (1) one harmless interface warning
  filled ~90% of the 500-line log and pushed real errors out: repeated interface messages are
  now logged once per run (warnings) or every 10 minutes (errors) (`shared/log-dedupe.ts`);
  (2) a Windows shutdown or restart within a minute of starting (before the health check)
  counted as a failed start, and two of them tried to roll back a good update (it happened to
  1.12.0): a Windows session end now counts as a good start, like a clean quit. Older entries
  (images blocked by the content policy, the deprecated encryption check) were already fixed.

## Phase 7: Major expansion (unified PC and phone UI, universal mod management)

Asked 29 Nov 2026. The full audit, design and staged plan are in **EXPANSION-PLAN.md**.
Reviewed 29 Nov 2026: decisions in EXPANSION-PLAN.md §10 (both Alton's work and Life on the PC;
Download Mode stays the Steam feature, the mod side is "Mods"; design and PC shell first; all mod
sources, with CurseForge/mod.io switched on once the owner has their API keys).

- ✅ A. Audit and architecture (EXPANSION-PLAN.md).
- ✅ B. Unified design system (tokens, PC component kit, light variants, accessibility). **1.30.0**, report in EXPANSION-PLAN.md §11.
- ✅ C. PC shell: sidebar, Home dashboard, regrouped settings, Ctrl+K search. **1.31.0**, report in EXPANSION-PLAN.md §11.
- ✅ D1. "Alton's work" on the PC (background tasks, projects, approvals, Agent Mode, results). **1.32.0**, report in EXPANSION-PLAN.md §11. Progress checklist: EXPANSION-CHECKLIST.md (update it after every stage).
- ✅ Extra (owner, 30 Nov 2026): Skyrim SE mods with Vortex (status and problems, SKSE, crash logs, Play with mods, list and updates), **1.40.0**.
- ✅ Extra (owner, 29 Nov 2026): Red Dead Redemption 2 mods page (Script Hook, ASI, LML, Ready for Online), **1.36.0**. RDR2 Nexus downloads join stage H.
- ✅ D2. Life on the PC (D2b Life screen ✅ **1.35.0**; goals two-way moved to E) (shifts, payday, payslips, money, sleep, people, reminders, goals) and sync v2.
  Split (owner's design request, 29 Nov 2026): **D2a** sync v2 and the Life data on the PC
  (design-independent) ✅ **1.33.0**, report in EXPANSION-PLAN.md §11; **D2b** the Life screens,
  built in the design the owner picks after X.
- ✅ X. Design exploration: the owner picked the **Mix** (orbit home, a section strip with Q/E inside, calm subtitles); it became the default PC layout in **1.34.0** (Settings › Appearance › Navigation keeps Sidebar and Classic). Options and pros and cons in LAYOUT-OPTIONS.md, report in EXPANSION-PLAN.md §11. Original brief:
  X. Design exploration (asked 29 Nov 2026, comes before any more screen work: D2b, E, H–K
  screens). At least three genuinely distinct UI directions (layout, navigation, interaction,
  visual identity, not just colours; no default sidebar, dashboard, cards, floating chat or SaaS
  look; the current cockpit is what the owner dislikes). Working previews in the dev
  environment showing Home, Chat, Work, navigation, personal utilities, system tools, and Games
  and Mods, plus how each adapts to mobile and shows Alton's personality without heavy
  animation. An evaluation of each (navigation, usability, visual appeal, screen space,
  accessibility, discoverability, desktop, mobile, scalability). The owner chooses; no forced
  pick. Existing app untouched; nothing migrated into the prototypes. The chosen design becomes
  the foundation for the PC and phone overhaul.
  Ticks for E–L brought up to date on 10 Dec 2026 from EXPANSION-CHECKLIST.md (H lacks only
  CurseForge and mod.io, now milestone 4B below).

- ✅ E. Phone redesign (shared tokens and components, new navigation, main.ts split by screen).
- ✅ F. Universal search across data (PC and phone).
- ✅ G. Game library: all stores, versions, moves, manual games.
- 🔶 H. Mod sources, browsing, downloads, install profiles and plans, installed mods.
- ✅ I. Compatibility checker and recommendations.
- ✅ J. Clean Mods (scan, review, two confirmations, quarantine, restore, history).
- ✅ K. Phone mod companion.
- ✅ L. Integration, security, performance, accessibility and long-run testing.

## Phase 8: Independence and intelligence

Asked 10 Dec 2026. The audit, limits, sizes and test needs are in **ALTON-NEXT-PLAN.md**. The owner said to carry on automatically (apply, commit and push
once checks pass).
Speaker recognition and guest mode were dropped the same day (no biometrics).

- ✅ 1A. Sync that respects deletions and edits (**1.73.0**; chat renames and pins stay per device).
- ✅ 3A. PC check-up, read-only: startup apps, biggest files, hung and heavy apps (**1.74.0**).
- ✅ 1B. Dropped connections, and offering to wake the PC (**1.75.0**; not yet tried on a real phone).
- ✅ 3B. Acting on the check-up: start-up switches and the Recycle Bin, with approval (**1.76.0**).
- ✅ 7A. Names and personality in step both ways (**1.77.0**).
- ✅ 3C. Window and monitor layouts: save, restore, tile, undo (**1.78.0**).
- ✅ 7B. Live status view: what Alton is doing and why (**1.79.0**).
- ✅ 3D. Gaming, Work, Quiet and Performance modes (**1.80.0**).
- ✅ 5A. Bigger projects with specialists, review and delivered files (**1.81.0**).
- ✅ 3E. Unusual resource use, and advice from real usage (**1.82.0**).
- ✅ 4A. Game-update warnings for every game with mods (**1.83.0**).
- ⬜ 4B. CurseForge and mod.io (needs the owner's keys).
- ✅ 5B. Project control from the phone (**1.84.0**).
- 🔶 6. Testing report written (TESTING-REPORT.md); the several-day run and your own checks are still to do.

## Requests along the way

- ✅ PC lights (asked 28 Nov 2026). **1.3.0:** the `pc_lights` tool through OpenRGB's SDK server
  (`services/openrgb.ts`, a small client for its protocol on 127.0.0.1:6742 only; `shared/lights.ts`):
  on (back to each device's effect from before Alton changed it), off (the device's own Off mode,
  else black), any colour (names, #hex, rgb()), brightness, effects (rainbow, breathing,
  flashing, static, wave → the device's own modes), one device by everyday name or all, saved
  OpenRGB profiles. Warns when Armoury Crate / iCUE / SignalRGB are also running (they can take
  lights back). On this PC OpenRGB currently sees the ASUS TUF B850 motherboard; the RAM, SSD,
  mouse and other lights are under Armoury Crate and Synapse. Tests: tests/lights.test.ts,
  tests/main/openrgb.test.ts (a fake OpenRGB server).
- ✅ Lights tab and Alton priority (asked 29 Nov 2026: "I couldn't get the light options to work").
  **1.26.0:** the cause was ASUS's own lighting software (the Aura `LightingService` and
  `AacAmbientLighting.exe`) re-applying its lighting over what Alton set through OpenRGB. New
  Lights tab (`LightsTab.tsx`, IPC `lights.status/act/priority`, `ipc/lights.ts`): devices with
  LED counts and a hint when zones have no LED count, on/off, colour presets and any colour,
  brightness, the board's own effects. "Give Alton priority" (`services/light-priority.ts`):
  one Windows admin prompt stops the Aura lighting service and sets it to start by hand, and
  closes the ambient app; fan control and Armoury Crate's main service are never touched.
  "Hand back" restores the saved start mode and starts it. Alton remembers the last lighting
  (`lightsLast`) and puts it back after start-up and sleep; with priority it checks every
  minute (`stillApplied`). pc_lights gained "priority" and "hand_back". Tests:
  tests/lights-tab.test.ts, tests/main/light-priority.test.ts.
  **1.28.1 (lights still not working, diagnosed first):** OpenRGB and the takeover worked, but
  (1) the board has 4 zones and only "Aura Mainboard" (2 LEDs) had a count; the three
  addressable headers (fans/strips) were 0, so a colour reached only those 2 LEDs while saying
  "all your PC lights"; (2) Static, Breathing, Flashing and Chase stored black, so those effects
  looked like nothing; (3) the takeover could half-apply (start type changed, stop failed) and
  then saved "manual" as the original. Fixed: colour goes through the Static mode while any
  header is unsized (reaches every header); per-header LED counts in the Lights tab
  (`resizeZone`, packet 1000, verified, saved in `lightsZoneSizes` and re-applied if OpenRGB
  forgets); effects get the chosen/last colour (`setModeColor`); every change is read back and a
  mismatch is reported as a failure (`notTaken`); exact effect names win in `modeFor`; the
  admin script stops first with `$ErrorActionPreference = 'Stop'`, the result is verified, a
  half-done state is saved as "unknown" and hand-back restores ASUS's automatic start; failed
  attempts are logged. Tests: tests/main/lights-fix.test.ts (a fake OpenRGB modelled on the
  board), tests/main/light-priority.test.ts.
  **1.28.2:** the owner set the header counts to 1, 1 and 3; with every header counted, colours
  went per-LED to just those 7 LEDs, so after Off the fans stayed dark. A single colour now
  always uses the device's Static mode when it has one (lights every LED whatever the counts);
  the LED-count boxes are removed and saved counts are no longer re-applied.
- ✅ "Count my LEDs" (asked 29 Nov 2026: can Alton find the LED count?). ARGB fans and strips
  can't report it (data only goes one way), so **1.29.0** adds a counting helper
  (`services/led-counter.ts`, IPC `lights.count`): the header is set to its maximum, every other
  light goes dark, LEDs light one by one (newest white, ~2 a second), Stop, nudge −/+, Save
  (header resized to the count, saved) or Cancel (old size back); the user's lighting comes
  back after either, and the keep-lighting check pauses during a count. Tested on the real
  board. Tests: tests/main/lights-fix.test.ts.
- ✅ Task Manager fixes (asked 29 Nov 2026). **1.27.0:** compared with the PC's real windows:
  every windowed app was listed, but 166 of 452 processes (run as administrator, services)
  always showed 0% CPU (now read from WMI: 12 left), Store apps showed as "ApplicationFrameHost"
  (now their window's name, or folded away when the app is already listed), apps were split
  across rows (Steam/steamwebhelper, Xbox, Armoury Crate, Discord and Opera helpers: now
  grouped, `isHelperOf`), and tray apps (Steam, WhatsApp, Tailscale…) were buried among
  services (new "Background apps" vs "Services" split by Windows session). Tests:
  tests/main/tasks-grouping.test.ts.
- ✅ Pay rule (asked 29 Nov 2026): paid every 4 weeks and the payday's own week isn't paid.
  **1.27.0:** `payPeriod(..., payWeekOff)` ends the period at the Monday of the payday's week;
  phone setting "Each payday pays for: shifts before the payday's week" (on by default for the
  owner); used by the payday card and the shift checker.
- ✅ Engine Room, Alton's own hardware page (asked 29 Nov 2026). **1.28.0:** checked first: ASUS
  TUF GAMING B850-PLUS WIFI desktop, Ryzen 7 7800X3D, NVIDIA RTX 5080 (nvidia-smi), five power
  plans. Built only on official interfaces (`shared/hardware.ts`, `services/hardware.ts`, IPC
  `hardware.*`, tool `pc_performance`, tab "Engine Room"): Silent / Balanced / Turbo (power plan +
  GPU power limit), power plan picker, live GPU temperature/fan/power/clocks/use/memory, GPU
  power limit only between the card's minimum and its DEFAULT (never above; Windows prompt;
  NVIDIA resets it at restart; Back to normal). Not available, and said so: case/CPU fan speeds
  and curves, CPU temperature (no official interface without kernel drivers), overclocking,
  battery limit (desktop). Lighting stays in the Lights tab. Tests: tests/main/hardware.test.ts.
