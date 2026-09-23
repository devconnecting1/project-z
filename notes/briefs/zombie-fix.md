You are working on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, with server-authoritative multiplayer (MP_PHASE 2).
- The server simulates at SIM_HZ 60.
- It sends snapshots at 20 Hz for the near ring (≤800 u) and 10 Hz for the mid ring.
- Clients predict their own survivor and interpolate everything else from a SnapshotBuffer.
- Shots are judged with lag-compensated rewind.

Read `CLAUDE.md`, `docs/DESIGN_RULES.md` (MP-*, LEG-04) and `docs/MULTIPLAYER.md` first; they are binding. Docs are in Portuguese, code comments in English. Use Context7 for any Roblox API question.

## Setup (mandatory)
You are in an isolated git worktree. Run, in order:
1. `git merge --ff-only 8725b0b` (current main).
2. `git merge worktree-agent-a5e5904b66a267d6b`. That branch holds the zombie-motion work:
   - `097f484`: 60 Hz smooth zombie motion;
   - `6eea7c3`: fixes #1, #4, #5 and #9 of the first review — input queues fed through a server hitch, and the client clock re-anchored from TimePong;
   - `dee095a`: fixes #2, #3 and #6–#8 — each shot judged where it was drawn, a hardened rewind, a melee margin sized by latency;
   - `0c00879`: a merge of main 6733a9a;
   - `d4597c6`: WIP, the start of a fix for B1 below in `tools/test-input-buffer.mjs`, by an earlier agent that was stopped mid-way. Review it and finish it.
3. `npm ci --prefer-offline`. Never junction another `node_modules`.

Commit on your own branch and do NOT push; the orchestrator reviews and merges. Main has moved on since (titles MON-05, uploaded town textures, UI work); resolve any conflicts keeping both sides' intent. `main.client.ts` is near 173/200 in `check:registers`.

## Your task: fix the independent security review of dee095a
The review's security verdict is favourable:
- keeping the 250 ms debt with `grace` is acceptable;
- a client can't fake lateness, bank extra commands, desync its clock, flood TimePing into the ping filter or add wire fields.

Original findings #4–#9 are fully closed; #1, #2 and #3 are partly closed. Fix the items below: one commit per BLOCKING or SHOULD-FIX item (NITs may share a commit), each with a test that fails without its fix.

**B1 (BLOCKING): when the server can't repay its debt, `grace` keeps every queue about as deep as the debt** (`heartbeat.ts:86-89`, `players.ts:416`, `mpHost.ts:410`).
- The sequence: the Heartbeat stays below 30 Hz (Studio at 25–28 fps with several clients, or a loaded live server). Each heartbeat owes more than 2 ticks, so `acc` sits at the 15-tick cap and ticks drop every heartbeat. Grace then stays at 14–17 for good. Clients produce 60 commands/s and the server consumes about 50, so the queues fill to 19–21 and stay there.
- Measured with the real `TickAccumulator` and `players.ts`:
  - 25 Hz server: input→sim latency 352 ms with grace vs 80 ms without; queue depth 19.3 vs 3.45.
  - 28 fps shared process: 313 ms vs 69 ms.
- Knock-on effect: `combat.ts:1077` clamps `viewWait` at 4 while the real wait is about 19, so every honest shot is clamped and logged.
- A related slow case: when a tick costs close to half a heartbeat, the debt barely shrinks, and the queues stay debt-deep for seconds.
- Fix: grant grace ONLY for debt that is actually being repaid. No grace while the accumulator dropped ticks recently, or when the debt did not shrink over the last heartbeat.
- Add `test:input` cases for a sustained 25 Hz server and 28 fps shared frames. Assert average depth ≤ `INPUT_BUFFER_MAX + 1`, and latency ≤ the no-grace run + 1 tick.
- Keep the gains of cases 5 and 6 where the server really does repay. In a mix of 3 s at 60 fps and 3 s at 28 fps:
  - grace averaged 96 ms (max 252 ms);
  - no-grace averaged 49 ms (max 72 ms) but lost 118 commands and waited 1.58/s.
  Aim for the best of both, and report the numbers.

**S1: `judge` can rewind past the ceiling** (`combat.ts:1121`, `return lo <= hi ? … : hi`, when `hi < oldest`).
- Called directly with a running offset of 16 ticks and a ceiling of 6, 9 or 12, it rewinds 13 every time.
- `biteAllowed` (`combat.ts:532`) uses the shot offset with the 150 ms bite ceiling, so an honest 150 ms client would be judged about 217 ms back. This is latent today: there is no production caller yet.
- Fix: return `lo` so the ceiling wins, and give bites their own offset or no continuity check.

**S2: the continuity clamp is untested.** With `judge` reverted to `return at`, `test:combat` still passes, because at 150 ms a 6-tick jump already exceeds the ceiling. Add the case that needs the clamp: real RTT 50 ms, the server sees 150 ms, a jump of 6. With the clamp, 150/150 are clamped; without it, 0/150.

**S3: fix #2 is still wrong for zombies crossing 800 u.**
- The server takes the ring at shot time and switches instantly (`replication.ts:420`; `interest.ts:46-47` has no hysteresis).
- The client eases `extra` at 3 ticks/s from the newest sample's mid flag (`snapshotBuffer.ts:729`).
- So for about 1 s after each crossing, server and client disagree by up to 3 ticks: 4.5–10 u, the same error #2 fixed. Every chasing zombie crosses once, inside the 800 u and 1200 u weapon ranges.
- Fix: mirror the client's easing per (viewer, netId) in `ActorRing` and return it from `viewLagOf`. Add hysteresis at 800 u. Add a `test:replication` case with zombies crossing 800 u.

**NITs:**
- **N1:** `players.ts:442` sets `viewTick` from any packet, and the fill path at `players.ts:572` doesn't restore the consumed command's view. Holding the trigger with stale packets reopens a ±3-tick choice on fill ticks. Fix: use the last consumed command's view on fill.
- **N2:** `players.ts:457` records views for window-rejected seqs, which can overwrite a queued command's slot. Record only accepted seqs.
- **N3:** the mid-ring ceiling is `REWIND_MAX_S + MID_REWIND_EXTRA_S` = 350 ms. Fix the docs of `REWIND_MAX_S` (`mpConfig.ts:227`) and "até 300 ms" in MULTIPLAYER D5. Add a static check that the 24-tick history covers the mid-ring ceiling.
- **N4:** `setPing` (`combat.ts:346`) takes the first sample unfiltered, and slot state resets on leave/enter and on world reset. Seed it conservatively, or keep the filtered value across re-entry in the same server session.
- **N5:** the asymmetric ping filter settles about 8 ms low under ±20 ms jitter and about 19 ms low under ±50 ms, with a time constant of about 9.5 s. The stream test fixes the buffer at `INTERP_DEFAULT_S`, so it can't see mobile buffers of 117 ms or more. After a Studio hitch the delay absorbs 4–6 ticks, which likely clamps honest shots for 1–2 s. Measure that, then tune or document it.
- **N6:** the melee margin counts `viewWait`, which the client partly controls (a queue kept at 4 buys about +6 u). Base the margin on the server-measured ping only, or cap the `viewWait` share.
- **N7:** `mpHost.ts:540` sets `beatAt` after the admit loop inside the pcall. If admit throws, grace counts time the debt never received. Set `beatAt` first.

## Also
- `docs/MULTIPLAYER.md` fails prettier on main. Keep your content edits and any whole-file prettier reformat in SEPARATE commits, the reformat last, so later conflicts resolve mechanically.
- Run suites ONE AT A TIME: `ai`, `server-sim` and `replication` p95 wall-clock checks fail when many run at once on 4 cores.
- Run: input, zombie-motion, combat, replication, smoothness, predict, ai, net, server-sim, body, waves, sim, life, reset, clock, lobby, world-art, hud, screens.
- Then: `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers`, `npm run validate:world`.

## Report back
- The commits, and the before/after numbers for B1.
- Which findings are closed.
- Anything the owner must decide, including LEG-04: the held-bite whiff after the 0.5 s guard is still an open balance call from the first review.
- What to check in Studio: the [PZ-NET] debt returns to 0, "rewind clamped" stays 0 in honest play, far rifle hits land, and knife reach at high ping.