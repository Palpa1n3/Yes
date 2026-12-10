# Alton: independence and intelligence

Plan written 10 December 2026, against version 1.72.0. Nothing in it has been built yet.

How it was checked: by reading ROADMAP.md, CODEBASE.md, TOOLS.md, the expansion checklist and
the parts of the code each item touches. The app was not run for this audit, so "built" means
the code is there, not that it was re-tested today. CODEBASE.md and TOOLS.md are written by Alton
itself and are out of date (they say 1.25.2); they get regenerated in the first milestone.

Marks: **Built** · **Partly** · **Missing**

## 1. What already exists

### Phase 1: independent phone assistant

| You asked for                                         | Now    | Detail                                                                                                                           |
| ----------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| Phone uses desktop Alton when the PC is on            | Built  | `usePcNow` and `askPc` in `phone/src/main.ts`                                                                                    |
| Phone uses its own AI when the PC is off              | Built  | Talks to Claude with the phone's own key; falls back if the PC can't be reached                                                  |
| Chats, notes, memories, everyday tasks without the PC | Built  | About 40 phone tools                                                                                                             |
| Changes sync when the PC returns                      | Partly | Additions sync. Several deletions and edits do not (see below)                                                                   |
| Same personality and preferences                      | Partly | Copied PC to phone only. Phone-side changes can be overwritten                                                                   |
| No duplicates or conflicting updates                  | Partly | Life records handle this properly (newest wins, deletions remembered). Memories, chats, notes and lists use older, simpler rules |
| Connection loss handled                               | Partly | Messages queue with no signal. A reply cut off mid-way is not picked up again, and queued photos are lost if the app closes      |
| Task history                                          | Partly | Background tasks are visible from the phone only while the PC is reachable                                                       |
| Wake-on-LAN                                           | Partly | A manual button exists. Alton never offers it by itself                                                                          |

Faults found by reading the code (each needs a failing test first):

1. A memory you delete or edit on the phone comes back from the PC, because the phone never sends
   the deletion.
2. A chat deleted on the phone can come back if it is one of the PC's 25 most recent.
3. The phone asks for a Claude key before sending, even when the PC would answer.
4. If the PC accepts a message but the phone does not hear back, the phone may ask again itself.

### Phase 2: speaker recognition

**Dropped** by you on 10 December 2026 (no biometrics). Guest mode relied on it, so it went too.

### Phase 3: PC management

| You asked for                             | Now     | Detail                                                                                     |
| ----------------------------------------- | ------- | ------------------------------------------------------------------------------------------ |
| Startup apps                              | Partly  | Names only. No explanation, no switching off, no undo                                      |
| Large files, storage, temp files          | Partly  | Free up space and folder sizes exist, over a limited set of places                         |
| Performance problems and advice           | Partly  | Tips, a quick benchmark, gaming session records. No "why is it slow right now"             |
| CPU, GPU, RAM, storage, temperatures      | Partly  | All but CPU temperature and fan speeds, which Windows gives no supported way to read       |
| Gaming, working, quiet, performance modes | Partly  | Gaming mode, download mode, Silent/Balanced/Turbo, routines. No Work or Quiet mode as such |
| Window and monitor layouts                | Missing |                                                                                            |
| Organise downloads with preview           | Built   | With approval and undo                                                                     |
| Unresponsive apps                         | Partly  | The Tasks tab knows; Alton does not tell you                                               |
| Unusual resource use, with cause          | Partly  | Fixed-threshold alerts only, no learned "normal"                                           |
| Advice from real usage                    | Partly  | Habits and gaming records exist but do not feed PC advice                                  |

### Phase 4: games and mods

| You asked for                                   | Now    | Detail                                                        |
| ----------------------------------------------- | ------ | ------------------------------------------------------------- |
| Browse, search, discover                        | Partly | Nexus, Modrinth, GitHub. **No CurseForge or mod.io code yet** |
| Compatibility, dependencies, conflicts          | Built  |                                                               |
| Safe downloads, install plans, backups, restore | Built  | Replaced files are backed up and can be put back              |
| Detect updates that break mods                  | Partly | Some games (Red Dead, Cyberpunk, Minecraft). Not every game   |
| Safety checks and install approval              | Built  | Stays exactly as it is                                        |

### Phase 5: background agents

| You asked for                              | Now     | Detail                                                           |
| ------------------------------------------ | ------- | ---------------------------------------------------------------- |
| Long work, progress, pause, resume, cancel | Built   | Three at once, projects up to 30 days                            |
| Recovery after restart                     | Built   |                                                                  |
| Specialists                                | Partly  | Five, but one per task. They do not work together                |
| Review and fact-check                      | Partly  | Each result is checked once. No send-back-and-fix loop           |
| Break a big project into tasks             | Missing |                                                                  |
| Deliver finished work                      | Partly  | Written notes only, no files                                     |
| Monitor from the phone                     | Partly  | View, add, pause, resume, cancel. No reprioritise, PC must be on |
| Spending limits and approvals              | Built   | One monthly limit. No limit per project                          |

### Phase 6: real-world reliability

Automated tests (about 1,340), a built-in accessibility check, and soaks of 15 and 40 minutes are
done. **Not done:** real Spotify sorting, a pass on your real phone, a real power cut, several days
running, a screen reader by hand, and a written testing report.

### Phase 7: identity

| You asked for                                                | Now                                               |
| ------------------------------------------------------------ | ------------------------------------------------- |
| Personality, humour, natural voice, configurable proactivity | Built                                             |
| Same on PC and phone                                         | Partly (see Phase 1)                              |
| Awareness of ongoing tasks and conversations                 | Partly                                            |
| One clear "what I'm doing and why" status                    | Missing (action history exists, but no live view) |

## 2. Limits you should know about

- **"Independent" still needs the internet.** The phone's own AI is Claude, reached with your key.
  With no signal at all it can show notes and queue messages, not think. A model running on the
  phone would be a large download, much weaker, and a new dependency. Not planned.
- **Waking the PC only works on your home Wi-Fi.** The wake signal does not travel over mobile data
  or Tailscale to a sleeping PC without an always-on device or a router that forwards it. It also
  depends on the PC's BIOS and network card settings.
- **CurseForge and mod.io need keys that only you can request.** Some CurseForge authors block
  downloads by other apps; those stay by hand.
- **Startup apps and services:** Alton will only ever switch off the startup entries you choose, in
  a way that can be switched back, and will not touch Windows services.
- **Some testing only you can do:** real phone, real Spotify, power cut, screen reader.

## 3. What depends on what

- Sync (1A) comes before identity across devices (7A) and phone monitoring of agents (5C).
- The status view (7B) is more useful before multi-agent projects (5B) than after.
- Mode layouts (3D) need window control (3C).
- CurseForge and mod.io (4B) need your keys. Nothing else waits on them.

Two tracks can move side by side because they touch different code:

- **Independence:** Phases 1 and 7 (phone, sync, personality).
- **PC power:** Phases 3 and 4 (new PC tools, mods).

Phase 5 sits on both. Phase 6 runs all the way through. Work is still done one milestone at a
time so each can be tested and released cleanly; the tracks take turns.

## 4. Milestones, in order

Size: S = about one sitting, M = two or three, L = several.

| #   | Milestone                                                                                                                                      | Track        | Size | Tested by                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ---- | ------------------------------------------------------------------------------------------ |
| 1   | **1A Sync that respects your changes.** Fix the four faults; deletions and edits travel both ways for memories, chats, notes, lists            | Independence | M    | Two-device tests: delete, edit, offline on both, interrupted import, old phone with new PC |
| 2   | **3A PC check-up (read-only).** Startup apps explained, biggest files, hung and heavy apps, "why is it slow"                                   | PC           | M    | Saved Windows outputs as test data; live look on your PC; changes nothing                  |
| 3   | **1B Dropped connections.** Resume a cut-off reply, keep queued photos, no double answers, offer to wake the PC when a job needs it            | Independence | M    | Cut the connection at each step; restart the app mid-send                                  |
| 4   | **3B Acting on the check-up.** Switch startup entries off and on, move chosen files to the Recycle Bin, with preview, approval, check and undo | PC           | M    | Scratch entries and folders; undo restores exactly                                         |
| 5   | **7A One identity.** Preferences and personality sync both ways                                                                                | Independence | S    | Change on each side, offline, then reconnect                                               |
| 6   | **3C Windows and monitors.** Save, restore and arrange layouts                                                                                 | PC           | M    | Pure layout tests; live on your screens, including one unplugged                           |
| 7   | **7B Status view.** What Alton is doing, why, and what it is waiting for, on PC and phone                                                      | Both         | M    | Tests for each kind of activity; accessibility check                                       |
| 8   | **3D Modes.** Gaming, Work, Quiet, Performance, each showing what it will change and undoing on exit                                           | PC           | M    | Enter and leave each; crash half-way and recover                                           |
| 9   | **5A Bigger projects.** Split into steps, specialists share them, reviewer sends work back, finished files delivered, a limit per project      | Both         | L    | Fake AI in tests; spending stop; restart mid-project                                       |
| 10  | **3E Learned normal.** Spot unusual use and name the cause; advice from real usage                                                             | PC           | M    | Recorded samples, false-alarm checks                                                       |
| 11  | **4A Game updates.** Notice updates for every installed game and warn which mods may break                                                     | PC           | S    | Scratch game folders                                                                       |
| 12  | **4B CurseForge and mod.io** (when you have keys)                                                                                              | PC           | L    | Recorded API replies, then scratch installs                                                |
| 13  | **5B Phone control of projects.** Reprioritise, progress, results                                                                              | Independence | S    | Phone preview and route tests                                                              |
| 14  | **6 Testing report.** Passed, failed, for you to check, known limits, open issues                                                              | Both         | M    | Includes a multi-day run                                                                   |

Phase 6 is also checked inside every milestone. The report at the end collects it.

## 5. How each milestone is run

1. Build in a separate copy of the project, never straight into yours.
2. Tests for the new behaviour, then the whole suite, lint, type check and both builds.
3. Apply, commit, push and go on to the next one (you said to carry on without asking).
4. Update ROADMAP.md, the changelog (WHATS-NEW.md), CODEBASE.md and TOOLS.md.

No new packages, release settings or keys without your approval.

**Progress:** milestone 1 (sync) released in 1.73.0, milestone 2 (PC check-up) in 1.74.0, milestone 3
(dropped connections) in 1.75.0, milestone 4 (acting on the check-up) in 1.76.0, milestone 5 (one identity) in 1.77.0, milestone 6 (window layouts) in 1.78.0, milestone 7 (status view) in 1.79.0, milestone 8 (modes) in 1.80.0, milestone 9 (bigger projects) in 1.81.0, milestone 10 (learned normal) in 1.82.0, milestone 11 (game updates) in 1.83.0, milestone 13 (phone control) in 1.84.0. Chat renames and pins still stay per device.

## 6. Recommended start

**Milestone 1 (sync), then milestone 2 (PC check-up)**, so both of your goals move straight away.

Sync goes first because it fixes real faults you can hit today, and phone independence, identity
and phone monitoring all rest on it. The check-up is second because it only reads, so it is safe,
and every later PC action builds on it.
