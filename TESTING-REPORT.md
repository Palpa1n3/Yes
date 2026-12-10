# Testing report: Independence and intelligence (1.73.0 to 1.84.0)

10 December 2026. What has been checked, what has not, and what only you can check.

## Passed

- **Automated tests:** all 1,383 pass on 1.84.0, with the type check, code check and both builds
  (PC and phone).
- **Recovery and sync tests:** 36 pass, covering damaged data files, backups and restore, deletions
  that stay deleted, and a sync cut off part-way.
- **On this PC, for real:** reading the start-up list; finding the biggest files; spotting a frozen
  app; switching a test start-up entry off and on; moving a test window across both screens.
- **In a test copy of the app:** it starts; the Engine Room shows the four mode buttons; a mode's
  preview shows and Cancel changes nothing; the Work page shows the bigger-project option.
- **Published builds:** 1.73.0, 1.74.0, 1.76.0, 1.77.0, 1.79.0, 1.80.0, 1.81.0, 1.83.0 and 1.84.0.

## Resource use

A test copy of 1.84.0 on its home screen, on your 16-thread PC:

| State | Share of the whole processor | Memory |
| --- | ---: | ---: |
| Window showing | about 14% | about 920 MB |
| Window minimised | about 1% | about 900 MB |

**14% while doing nothing is too much.** Nearly all of it is drawing the animated home screen.
Your installed Alton (1.69.1) shows the same drawing cost, so these releases did not cause it.
Its background part was also busier than the test copy's (5% to 9% of the processor); I don't
know why yet.

## Failed, then fixed before release

- Moving a window hid it.
- The start-up list came back empty.
- Ticking "One finished piece" hid the Start button.

## Not published

- 1.75.0, 1.78.0 and 1.82.0 have no download of their own (a newer push replaced each build).
  Their changes are in later versions.

## For you to check (not tested)

| What | How |
| --- | --- |
| The real phone | Update the app; delete a chat on it and check the PC; start a reply and switch Wi-Fi off |
| Spotify sorting with your account | Sort a small playlist from the phone |
| Modes changing the PC | Start Work mode, then Leave mode; check the power plan went back |
| Quiet mode | It asks Windows for permission; accept, then leave |
| A bigger project | Start a small one (uses Claude credit) and read the saved file |
| New features through chat | Ask Alton for a PC check-up, to tile windows, and what it is doing |
| Power cut | Turn the PC off during a background task, then start it and check it carries on |
| Several days running | Leave Alton on for three days; check memory in Task Manager each day |
| Screen reader | Turn on Narrator (Windows + Ctrl + Enter) and move through PC and Work |
| Game-update and unusual-use warnings | These appear by themselves, when a game updates or after a few days of use |

## Known limitations

- Chat renames and pins are still separate on phone and PC.
- Store apps' start-up tasks are not listed.
- Windows run as administrator cannot be moved.
- A bigger project's limit is checked between steps, so one step can go over it.
- Unusual use is judged only after about 5 hours of an app running, and not while gaming.
- "Do first" and project progress need the phone to be connected to the PC.

## Outstanding

- The home screen's processor use (above).
- Your PC was still running 1.69.1 when this was written: update to get any of the new features.
- CurseForge and mod.io (milestone 4B) need your own keys.
- Speaker recognition and guest mode were dropped at your request.
