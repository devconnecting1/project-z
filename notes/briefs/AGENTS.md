# Running agents (relaunched 2026-09-23 ~15:05 after the second session interrupt)
Briefs are in this folder. On an interrupt: WIP-commit each worktree, then relaunch from its branch.
- interiors        a22bd04b2238350a9  (prev branch worktree-agent-a4eefd930f13bcd77)
- signs            a3337fa0473e328a3  (prev worktree-agent-aaf9c8d1ef6552bb9)
- characters       ac1b4bf423d14892f  (prev worktree-agent-a12c06ce5059ce256)
- zombie-fix       ac4829c5ca73a301e  (prev worktree-agent-a9b19b412ad8c60cf) -> after: quick re-review of B1, then PR
- tables           aaada7589c45534b3  (prev worktree-agent-aa7f5056fad757f3c) -> MP-23 PlayerTally needs a security review
- nameplate-clock  a94bdc35ac5fcc23a  (prev worktree-agent-a3d1239a37afcd8db)
- zombie-ai        acc5cba3dcac838da  (fresh) -> wire change needs a security review; merge after zombie-fix
- qa-items         a9377263f94ed85b9  (fresh)
- qa-settings      a43b8aba6c554f2ac  (fresh)

# Update ~15:50
- signs: DONE, merged (PR #20)
- tables aaada7589c45534b3: DONE; security review OK; merged locally in session 21150cf (not pushed yet)
- qa-settings a43b8aba6c554f2ac: DONE; merged locally 5d86647
- qa-items a9377263f94ed85b9: DONE; merged locally 50b6054
- test-fix       a0ec7ecb7750771f3 (sonnet): fix test:settings §5 + test:nav Records after merges -> then push session + PR
- backpack-net   ac1ffb436d1b44b70: NET-1..6 server backpack intents -> security review; merge after zombie-fix
- ach-nav-loc    a1fd9160288172dc6: ACH-1..4, NAV-B, LOC-UPPER/NL, low items, CI suites -> security review of server ach counters
- content-lock   a27a68c621adea75e: C1 cooking, E1 flashlight, CON-03 lock, dead skills/builds, L1, D2, typos
- zombie-fix ac4829c5ca73a301e: DONE (branch worktree-agent-ac4829c5ca73a301e, head e325ec3). Re-review a9f38acbb128352a1 running. Decisions: N5 keep ceiling (don't loosen); 880u exit ok.
- nameplate-clock a94bdc35ac5fcc23a: DONE (branch worktree-agent-a94bdc35ac5fcc23a, 2c93aaf). Merge into session CONFLICTS semantically with tables (scoreboard chip anchored to removed HudDay top plate; banner k-scaling from QA vs BANNER_TOP/narrowing; lang; test-world-art §8 both). Plan: after test-fix lands, spawn integration agent.
# Owner 2026-09-23 ~16:10: "make ALL items/equipment/consumables/recipes/skills work" (no content lock)
- content-lock a27a68c621adea75e: re-scoped (no lock; cooking all raw, flashlight, NV/compass/GPS, K2, Thief/Chef, L1, D2, typos)
- power        aa1a8c3b3e5609ddd: generators/battery/turrets/lamp drone/signal gen/cooker/stun gun/Robotics/Engineering (server system; needs backpack-net server builds)
- vehicles     adbd2ab5b55e99bb5: bicycle/motorcycle (server; needs server builds) -> wire review
- characters ac1b4bf423d14892f: DONE (branch worktree-agent-ac1b4bf423d14892f, 6583f5c). Conflicts expected: ART-07 numbering (signs used ART-07), world-art §8 (signs+nameplate+characters), renderer.ts/worldArt.ts. Integrate together with nameplate-clock after test-fix.
# ~16:05
- test-fix DONE, merged. Session head 56e6914 = PR #22 (QA + tables + test fixes + limit 16). Check-in trig_01972xKAgBDP4EpWDert9EuJ.
- zombie re-review: SAFE TO MERGE; follow-up S3 reappearance + NITs: a95e3768ca38d3950 (base e325ec3). After PR #22: merge zombie branch (+follow-up) -> PR.
- integration a8612d00e40ce2c39: nameplate-clock + characters onto 56e6914 (hud scoreboard chip, banner k-scaling, §8/9/10 renumber, ART-08..11 renumber, lang/CSV/theme regen).
# ~16:20 main = 402fa78 (PR #23 zombie motion merged). PR #22 merged (6b36b35). Owner PR #21 signs ids.
- caching a10c5fdd99b21c3af: town hand-over lobby->match, ordered preload plan, first-open warm-up (Bag/scoreboard), MemoryStore recommendation.
- backpack-net reports server builds API usable (ServerBuild.hold/place/pendingOf, sim.build) on its branch; power+vehicles told to merge it. Flip WORLD_SERVER_PHASE 3->2 pending (client mirror).
# ~16:35 docs audit (read-only) -> scratchpad/audit/*.md
- performance a6eeb1a970a27d710 | net-sec a51f6c15c12d85462 | scripting a69fb0f889c7ef023 | compliance adcc61834eda5e108 | ui-input a5c039ddaa1af7ba9 | data-analytics adf048065cca95d0c
Running total ~16 (limit 16).
# ~16:45 content DONE, merged in session 365b458 -> PR #24 (check-in trig_01CprjYUBVexqXtHK1hDwK4s).
Audits done: data-analytics, ui-input, compliance, net-sec (reports in scratchpad/audit). Pending: performance, scripting.
Net-sec H1 = NET-5 (backpack agent told); M1 dead-zombie reappear, M2 flood counter (backpack agent), M3 fx timing/batching, L1 snapshot ceiling, L2 fx interest leaks darkness, L4 flood audit log, L5 whisper decision.
Compliance: F1 maturity questionnaire (owner), F2 RTBF templates (owner) + AdminLog personal data, F3 rules/appeal text, F4 BanningEnabled in project.json, F5 admin log PII, F6 IP (Dead Town strings/"port"), buyPack CON-03 lock moot now.
UI: ScreenInsets split, reduced motion gaps (nameplate/logo/hud vignette), PreferredInput.
Data: AnalyticsService plan, RTBF webhook/templates, UserIds on writes, admin log hot key.
- compliance-data fix a4f92b08f67a8c75c (F3,F4,F5,F6,UserIds,erase cmd,whispers,lobby chat,AutoLocalize,CREATOR_HUB docs)
- analytics ad387134d20a183be (AnalyticsService funnel/economy/custom, docs/ANALYTICS.md, test:analytics)
Queued after integration/zombie-ai: UI audit fixes (ScreenInsets split, reduced motion gaps, PreferredInput, pad nav), net M1/M3/L1/L2/L4.

- 16:47 PR #24 merged → main 38c363a; session branch ff to 38c363a; all 11 code agents told to merge main.
# ~16:55 performance audit DONE (audit/performance.md). Fix agents (base 38c363a):
- perf-render  a111214cebdedc533: H1 per-ZIndex sub-pools in Renderer (+L2 unconditional writes, L4 pool warm-up, L5 verify). Conflicts with integration's renderer rect fields -> merge both.
- perf-light   ae748ef55e11fcdc6: M1 night light map, M6 quality tier (+Settings row?), M5 profile labels, L3/L7 if small.
- icon-atlas   ab8c95a39e5cededd: M3 item-icon atlas behind drawItemIcon, Frame fallback, lazy reserve. Owner upload-art after.
Queued perf: H2 ScreenGui split (with UI-audit ScreenInsets split) and M4 actor-path garbage — after integration lands. M2 zombie order (snapshotBuffer) — with net M1/M3/L1/L2/L4 after zombie-ai.
Running: 15 (interiors, zombie-ai, backpack-net, ach, power, vehicles, S3, integration, caching, scripting-audit, compliance, analytics, perf-render, perf-light, icon-atlas).
# ~17:00 scripting audit DONE -> audit/PLAN.md (consolidated waves)
- save-reliability adf1d780cb783b5ef (opus): F5 flush/PlayerRemoving/BindToClose guards + xpcall traceback -> needs correctness+security review (save)
- luau-check       ad7a66f0788beb318 (sonnet): pinned luau-compile check:luau + CI step + heuristic fix
Running: 16 (limit).
# ~17:10 OWNER BUG: eating does nothing (MP_PHASE 2 self block reverts hunger/hp/buffs; UseItem not sent; item lost via report).
- Fix = backpack-net flip WORLD_SERVER_PHASE 3->2 (ETA 60-90 min from 17:10). Tests: e2e eat/heal/buff, refusal at full, rollback. Then security review -> PR ASAP.
- backpack-net left achievements unpinned; ach agent told to pin report achievement/title fields once server counts them.
# ~17:25 PAUSED by owner (usage). See ../RESUME.md.
