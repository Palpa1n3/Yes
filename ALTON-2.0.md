# Alton 2.0: assessment, architecture and roadmap

Written 11 December 2026 against version 1.87.1. This file and the work below are on the `alton-2`
branch of the development copy only; nothing is applied to the live project or published.

How it was checked: by reading ROADMAP.md, TOOLS.md, the core code (tool guard, message planning,
tool loop, task and skill services, storage, phone app) and counting the project. The app was not
run for this audit, so "exists" means the code is there, not that it was re-tested.

## Progress

- **8.1, part 1 (done on the branch):** every PC tool has a level; an unlisted tool asks; paid
  projects, rota changes and smart-home changes now lock after outside content.
- **8.2, first part (done on the branch):** the phone has the same lock. Not tried on a phone.
- **8.1, part 2:** every chat tool that acts is written to the action history. PC approval
  prompts already go through one service (`askApproval`), and requests from the phone to the PC use
  the same gate. Routines are your own saved steps; making or running one from chat is locked after
  outside content.
- **Left:** Agent Mode and the phone still have their own prompt styles.

- **14.1:** which tools are used and which fail is recorded on the PC; self-diagnosis lists the
  ones that keep failing.
- **9.1, first part:** each new memory records where it came from, shown in Notes. Correcting or
  forgetting by source is not built yet.
- **9.1, second part:** Notes can show memories from one source and forget them all at once, with
  undo. Undo now keeps where each memory came from. Automatic memory now reads only your own
  words, so an email or web page quoted in a reply can't become a "fact" about you.
- **10.1, first part:** renaming or pinning a chat now carries between PC and phone; the newest
  change wins. The phone already saw and controlled PC background tasks. One shared rule for
  every other kind of data is not done.
- **11.1, first part:** each bigger project has its own folder with the plan and progress, every
  step's result and the finished piece, plus simple free checks on it (length, sources, headings,
  gaps) and an Open folder button. Not tried with a real paid project.
- **11.1, second part:** up to three of your own text files can be given to a bigger project (PC
  only). Their text goes to Claude with each step and is not sent to the phone or the screens.
  Tested with simulated steps; the file window has not been clicked through.
- **Guitar chord check:** pick a chord, strum, and see which of its notes rang, which are missing
  and what else sounded (on both devices, nothing saved or sent). Tested on made-up sound only,
  not a real guitar.
- **Guitar play in time:** a count-in, then one strum on each beat through three chord sets at five
  speeds, with how many landed on, early, late or missed. Timing only. The beat is shown, not
  clicked. Tested with made-up timings, not a real guitar or microphone.
- **12.1, first part:** a `read_app_controls` tool reads the buttons, tick boxes and text of the
  app you're using, with what's ticked or greyed out; password boxes are skipped, and reading it
  locks risky actions like other outside content. Tried on a test window, not on your apps. PC only.
- **13.1, first part:** routines keep up to five earlier versions, including deleted ones, and
  can be put back (also undoes a chat replacing one by name). Skill packages you can share and
  test are not built.
- **13.1, second part:** a routine can be saved as a file and added from one. Every step is shown
  before anything is added, it never brings a schedule or start-up run, and it can't take the name
  or phrases of one you have. PC only; the two file windows have not been clicked through.
- **13.1, test:** **Check it** on a routine says which steps would fail (missing app, bad
  address or value) without running anything. It can't tell whether an app will actually start.
- **8.4, first part:** a background research task can wait for another and use its findings, and
  gets one more try after a temporary failure. One task record for projects, routines and Agent
  Mode is not built.
- **8.4, small step:** asking what is running now lists projects with research tasks. A project's
  step no longer gets the automatic retry (1.91.0 gave it one, against the projects' spending rule).
- **8.5, first part:** chat can start a plan of 2 to 5 research steps, some waiting for earlier
  ones; the others run side by side. Same approval and outside-content lock as other paid
  research. No automatic re-planning when a step fails yet. Since 1.99.8 the work screen has a
  **Try again** button that redoes a stopped task and the ones that waited for it.
- **9.2, first part:** a `commitments` tool tracks promises with who and when; Alton mentions
  overdue and due-tomorrow ones once a day. Finding memories by meaning needs a local model
  download, so it waits for you.
- **9.2, second part:** promises now have a screen (Life > Promises on the PC, under Lists on the
  phone), can be added by telling the phone's Alton, and stay the same on both. Changing them after
  outside content needs your OK. Due ones are mentioned once a day on the PC, and the Android app
  notifies you the evening before and on the day (1.99.11). Not tried on a real phone.
- **Playlist sorter (your request):** at the end you can also make a second new playlist from the
  songs you skipped, so an old playlist becomes two. The old one is never changed.
- **Guitar (your request), first part:** a `guitar` tool draws 18 chord shapes with tips, makes a
  practice session for your level and time, and keeps a practice log with a streak. A tuner and
  listening to you play are not built.
- **Guitar practice on the phone (1.99.14):** chord shapes, a practice session for your level and
  time, and the practice log with its streak, on a phone card and through the phone's Alton. The log
  is shared with the PC and each device's minutes add up. Not tried on a real phone.
- **Fixes from a review (1.99.14):** a release now builds and signs the Android app before anything
  is published. Promise notifications are planned one at a time (a ticked one could still go off),
  ticks on the phone reach the PC within seconds, too many reminders drop the furthest rather than
  tonight's, and a change still counts if the two clocks differ. The phone's web page is
  now held back too: changes reach main through a script that runs the Android check first.
- **Guitar tools without the PC (1.99.15):** the phone hid the tuner, chord check, timing practice
  and practice card whenever the PC was off or out of reach. They only need the phone, so they now
  stay.
- **Guitar tuner:** a Guitar tuner section on the PC and a card on the phone listen through the
  microphone while open, find the pitch (no downloads), and show which string it is and whether to
  tighten or loosen it. Four tunings. The sound is never saved or sent. Listening to you play along
  is still not built.
- **8.3 release safety (two of three parts, 1.99.9):** a release now stops unless every test passes
  and the Android app opens on a virtual phone and shows its screen. Publishing is still automatic
  (no manual button). The phone's web page still updates as soon as code is pushed, without this
  check.
- **Published:** 8.1, 8.2 (first part) in 1.88.0; 14.1 in 1.89.0; 9.1 (first part) in 1.90.0; 8.4
  (first part) in 1.91.0, the small step in 1.91.1;
  8.5 (first part) in 1.92.0; 9.2 (first part) in 1.93.0; the playlist split in 1.94.0;
  guitar help (first part) in 1.95.0; the guitar tuner in 1.96.0; 9.1 (second part) in 1.97.0; 10.1 (first part) in 1.98.0; the phone photo tools in 1.99.0; 13.1 (first part) in 1.99.1;
  12.1 (first part) in 1.99.2; the chord check in 1.99.3; 11.1 (first part) in 1.99.4; routine files in 1.99.5; guitar play in time in 1.99.6; your own project files in 1.99.7; Try again in 1.99.8;
  release checks in 1.99.9; promises on both devices in 1.99.10; promise
  notifications on the phone in 1.99.11; checking a
  routine in 1.99.12; guitar practice on the phone in 1.99.14.
- **Waiting for you:** 8.3's manual publish button, anything needing keys or new downloads.

## 1. Short version

Most of the vision already has a working first version. The problem is not missing features. It is
that they were built side by side: the PC and phone each have their own AI loop and their own tools,
there are several kinds of "task", and permission checks live in many places. Alton 2.0 should
**join these up** before adding more.

**First milestone: one central permission gate that every action goes through** (section 7).

The project today: about 118,000 lines of app code, 28,700 lines of tests (1,392 tests), 92 tools
on the PC, 44 on the phone, around 60 separate data files.

## 2. What already exists, by phase

| Phase | Already there | Needs extending | Missing |
| --- | --- | --- | --- |
| 8 Central intelligence | Per-message planning (`shared/brain.ts`), model picking, up to 3 background tasks, projects with plan → steps → review, specialists, result checking, resume after restart | Planning only covers chat; background tasks can only research and write notes | One task engine with dependencies and retries across chat, agents, projects and routines |
| 9 Personal intelligence | Memories, daily tidy-up with undo, knowledge graph, habits, follow-ups, chat search, life data (shifts, pay, people) | Memories are plain text with little history of where they came from | Provenance, correction by source, retrieval by meaning, commitment tracking |
| 10 Devices | Phone ↔ PC link over Tailscale, shared budget, sync, remote approvals, SmartThings, Wake-on-LAN, notifications | Sync rules differ by data type; chat renames and pins stay per device | Shared task state, one permission model, device-aware routing |
| 11 Autonomous projects | Bigger projects with spending limit and delivered file, Agent Mode, safe code-change sandbox | Projects cannot use the PC or write code | Project workspaces, checks per deliverable, agents handing work to each other |
| 12 Perception | Screen looks, Agent Mode screenshots, attachments, camera, wake word, local speech-to-text | Reading app controls is limited to button labels | Understanding app layouts, optional continuous watching with clear controls |
| 13 Expandable | Command "skills" registry, JSON plugins (no code), Ollama local model, self-made tools via the sandbox | Plugins can't add tools | Skill packages, versions, install, test and rollback |
| 14 Self-improving | Error diagnosis, improvement ideas, daily self-test, sandbox, approval-based apply, speed records | Ideas come from logs and code size | Records of which tool or workflow succeeded or failed, safe experiments |
| 15 Unified experience | Shared personality, "right now" picture, conversation handover | Two separate brains | One command layer on both devices |

## 3. Bottlenecks and risks found

**Safety (fix these early)**

- The guard against instructions hidden in emails, messages and web pages is **opt-in**: a tool is
  safe unless someone listed it as risky (`shared/tool-guard.ts`). A new tool is unprotected by
  default.
- Because of that, `background_project` (which spends money) is not locked after outside content,
  although starting background research is.
- The **phone has no such lock at all**. It warns the AI about suspicious text, but `remember` saves
  at once (and syncs to the PC), and calendar events can be edited at once. A hostile message the
  phone reads could try to use either. Read from the code, not tried.
- Approvals are asked in at least four different ways (tool code, the outside-content card, Agent
  Mode, the phone's pop-ups).

**Reliability**

- **Publishing is automatic.** Changing the version and pushing builds a release, and since 1.87.0
  devices install it by themselves. Tests are allowed to fail during that build.
- **Nothing runs the Android app before it ships.** That is how 1.87.0 stopped the phone app opening.
- The PC can roll back a bad version; the phone cannot.

**Structure**

- `phone/src/main.ts` is 7,660 lines: UI, AI loop and sync together.
- The PC and phone tool lists are written separately, so behaviour drifts.
- Chat sends all 92 tool descriptions with each message (cached for a few minutes, but still paid
  for, and more tools make choosing harder).
- Each feature keeps its own data file, rewritten whole, with no shared history or schema.
- Speech recognition runs inside the main background process. It is a likely reason the installed
  app's background part was busy (not confirmed).

## 4. Duplicates to merge (merge, don't remove features)

1. Two AI loops (PC and phone) → one shared core with device adapters.
2. Two tool lists → one registry: name, description, risk level, devices, and the code that runs it.
3. Background tasks, projects, Agent Mode, routines and timers → one task record with different
   kinds of step.
4. Four approval styles → one approval service.
5. Several sync rules → one: newest change wins, deletions remembered.
6. The older phone page served by the PC (`remote-app.html`, 2,300 lines): check whether anything
   still uses it before deciding.
7. Several plan and handover documents → ROADMAP.md plus one current plan.

## 5. Target architecture

```
  PC window · Phone app · Voice · Widgets · Routines · Schedules
                          │  requests
                 ┌────────▼────────┐
                 │  Orchestrator   │ plan → steps → dependencies → verify → report
                 └─┬──────┬──────┬─┘
          Model router  Context   Specialists
         (local/cloud)  (memory)  (agents, parallel)
                 └──────┬──────────┘
                 ┌──────▼──────┐
                 │ Permission  │  the only way to act
                 │    gate     │  + spending limits + activity log
                 └──────┬──────┘
      Tool and skill registry ── PC tools · Phone tools · Smart home · Services
                          │
        Stores: tasks · memory · projects · history (versioned, backed up, synced)
        Perception: screen · voice · camera · documents  (feeds Context)
```

The nine parts you asked for map onto this: orchestrator, context/memory, registry, device link,
task/project store, model router, perception, permission gate and activity log. Most are today's
code behind a common front, not rewrites.

### Autonomy levels

| Level | Meaning | Examples |
| --- | --- | --- |
| Observe | Read and understand | system status, your calendar, a screen look you asked for |
| Recommend | Propose, change nothing | clean-up preview, mode preview, improvement idea |
| Execute | Do it, log it, offer undo | notes, timers, volume, opening apps |
| Approval required | Ask every time | sending, buying, deleting, power, spending, code, settings |

Rules: every tool declares a level; **no level means "ask"**; outside content raises the level;
you can make any tool stricter, and loosen only those marked as loosenable (never sending, paying
or deleting). Agents and skills get a list of allowed tools and a budget, and cannot widen either.

## 6. Roadmap

The existing ROADMAP already has a "Phase 8" (independence, mostly done). The phases below follow
your numbering; the old one would be marked complete and renamed to avoid a clash.

Sizes: S = a sitting, M = a few releases, L = many.

| Milestone | What | Done when | Size | Needs |
| --- | --- | --- | --- | --- |
| **8.1** | Central permission gate and tool registry (PC) | every tool has a level; unlisted = ask; one approval service; every action logged | M | — |
| 8.2 | Same gate on the phone | phone tools use the shared levels; outside-content lock works there | M | 8.1 |
| 8.3 | Release safety | publishing is a manual button; tests must pass; the Android app is opened in an emulator before release | S | your approval (release settings) |
| 8.4 | One task engine | tasks with steps, dependencies, checkpoints, budget; research, projects and routines run on it | L | 8.1 |
| 8.5 | Orchestrator | chat can start a multi-step plan, run safe steps in parallel, check results, recover | L | 8.4 |
| 9.1 | Memory with provenance | every memory shows source, device, date; correct or forget by source; outside sources can't save without approval | M | 8.1, 8.2 |
| 9.2 | Retrieval and commitments | finds by meaning; tracks promises and deadlines | M | 9.1 |
| 10.1 | One sync rule and shared task state | a task started on either device is seen and controlled on both | M | 8.4 |
| 10.2 | One AI core for PC and phone | same registry, planning and model routing | L | 8.2, 10.1 |
| 11.1 | Project workspaces | folder, plan, files, checks, finished deliverable | M | 8.5 |
| 11.2 | Projects that code and operate apps | in the sandbox or Agent Mode, through the gate | L | 11.1 |
| 12.1 | Better screen and document understanding | reads app controls, not just pictures | M | 8.1 |
| 12.2 | Optional continuous watching | off by default, visible indicator, never stored without saying | M | 9.1, 12.1 |
| 13.1 | Skill packages without code | combine existing tools; versions, test, rollback | M | 8.1 |
| 13.2 | Skills with code, extra models | isolated, permissions declared, you approve each | L | 13.1, 8.3 |
| 14.1 | Outcome records | which tools and workflows fail, and why | S | 8.1 |
| 14.2 | Proposals and safe experiments | tried in the sandbox, deployed only with approval | M | 14.1, 8.3 |
| 15 | One experience | central command screen, voice-first, same on both | L | 10.2 |

Still open from 1.x and worth doing alongside: your own checks (New features page), a several-day
run, and CurseForge/mod.io browsing once you have keys.

## 7. First milestone: 8.1, the permission gate

**Why first**

- Every later phase adds more things that act (agents, skills, automations). Adding the gate
  afterwards means checking all of them again.
- Your requirement that nothing can bypass permissions cannot be met by today's opt-in list.
- It closes real gaps now.
- It creates the single registry and activity log that phases 10, 13 and 14 need.
- It is small enough to test properly and changes little of what you see.

**Steps** (each tested, in the development copy)

1. List all 92 tools with a proposed level, **for you to review**, before any code.
2. Add the registry and make unlisted tools ask. A test fails if a tool has no level.
3. Move the scattered approval prompts onto one service, keeping their wording.
4. Send routines, Agent Mode, background work and phone requests through the same gate.
5. Log every action with who asked, what, and the result.

**Done when:** all tests pass; a test proves no tool can run without the gate; the money-spending
gap is closed; you see no new prompts for everyday actions.

## 8. Performance and cost

- Join-up work mostly adds no running cost.
- Send only relevant tools per message (once the registry exists): fewer tokens, better choices.
- Use the local model for sorting, tagging, summaries and routine questions where tests show it is
  good enough; keep the cloud for hard work.
- Parallel agents multiply cost: each task gets a budget, inside your monthly limit.
- Continuous watching or listening costs processor and battery: off by default, measured first.
- Local search by meaning and extra local models need model downloads (disk and memory). I would
  ask before adding any.

## 9. How we would work

Audit → plan → build in the development copy → full tests → **you approve applying it** → **you
approve publishing it**, as separate steps. ROADMAP.md, CODEBASE.md, TOOLS.md and the changelog
are updated with each milestone.

Note: today, pushing the phone web app or a new version publishes it. So "apply" would mean commit
locally, and "publish" would mean push, until 8.3 separates them properly.

## 10. Decisions for you

1. Start with 8.1, beginning with the tool-by-tool level list?
2. Fix the two safety gaps in section 3 straight away as a small separate change, or inside 8.1/8.2?
3. Make publishing a manual button (8.3)? This changes release settings, so it needs your yes.
4. Should devices keep installing updates by themselves while releases are tested only this much?
