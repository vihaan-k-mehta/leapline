# Recon map: vertical-jump trainer + tester (iOS)

Sources (read 2026-11-30): https://trainhops.com/ , /support , /privacy , /parents , /terms ;
App Store https://apps.apple.com/app/id6824329262 (not opened). No account used.

## Scope
- Platform: iPhone. Clone ships as an installable PWA (Safari > Share > Add to Home Screen).
- Slice: core loop = film a jump -> get a number -> follow a plan -> see progress.
- For: athletes who want it free. Original: 3 free jumps, then $39.99/yr or $6.99/wk, no trial.

## Screens
| ID | screen | purpose | states |
|---|---|---|---|
| S01 | Welcome | pitch, start | first run |
| S02 | Setup questionnaire | sport, height, reach, goal, days/week, weeks, gym/home | partial, done |
| S03 | Home | best jump, gap to goal, Measure CTA, this week's sessions | empty (no jumps), filled |
| S04 | Measure: pick/film video | slo-mo guidance, file/camera | no video, loading, unsupported |
| S05 | Measure: mark frames | step frames, mark takeoff + landing | unmarked, marked, invalid order |
| S06 | Result | vertical, hang time, takeoff speed, touch, rim/net gap, PB flag | PB, not PB, implausible |
| S07 | Train: plan | phase, week, sessions this week, rest days | empty, in progress, week done |
| S08 | Train: check-in | legs, time, gym/home, game soon -> adapts session | |
| S09 | Train: follow-along | exercise, sets tap, rest timer | running, paused, finished |
| S10 | Progress | weekly-best chart, goal line, ETA, history list, include/exclude | empty, filled |
| S11 | Share card | image with vertical / hang / speed | |
| S12 | Settings | units, profile edit, export/import, reset | |

## Flows
F01 Measure a jump: S03 -> S04 -> S05 -> S06 (happy path 5 taps after video pick)
  edge: normal-speed video (low accuracy warning), landing before takeoff, huge flight time
F02 Do a session: S03 -> S07 -> S08 -> S09 -> done
F03 Track progress: S03 -> S10 (toggle a jump out of the stats)
F04 Onboard: S01 -> S02 -> S03

## Data model (inferred)
Profile: name, sport, height, standingReach, goal, daysPerWeek, weeks, location(gym|home), units, startDate
Jump: id, date, flightTime, height, type(standing|runup), fps, counted(bool)
Session log: id, date, week, sessionKey, setsDone, checkin{legs,time,place,gameSoon}

## Cannot clone / skip
- On-device body-pose model that auto-finds takeoff/landing (their ML). Clone: manual frame marking + motion-assisted suggestion.
- Auto run-up detection (needs pose). Clone: user tags type.
- Accounts/sync, subscription: deliberately omitted (free, local-only).

## Size
M. Hard parts: frame-accurate stepping in Safari, slo-mo time scaling, adaptive plan.
