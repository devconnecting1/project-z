# PAUSED by the owner ~17:25 (usage limit 97%, resets ~18:35). "Parem tudo por enquanto e memorize, iremos retornar daqui 1h."
main = 38c363a. Session branch = 0a9c2b9 (pushed) = main + WIP credits commit (UNVERIFIED: run npm run locale, build, lint, prettier, test:settings, test:nav, test:contrast; then PR).
All agents STOPPED. Worktrees under /home/user/project-z/.claude/worktrees/agent-<id> (local only, not pushed).

## Resume order (priority)
1. Credits WIP -> verify -> PR -> merge (owner request: "Developed by Luvitlua", "Inspired by the original Dead Town", no studio/company/tool).
2. backpack-net ac1ffb436d1b44b70 (WIP 5606177, has WORLD_SERVER_PHASE 2 flip) = FIX FOR OWNER BUG "eating does nothing". Remaining: e2e tests (self block no revert, buff flag, refusal at full, rollback), one build-placement fixture in test:items (241/242), full suites -> security review -> PR ASAP.
3. S3 follow-up a95e3768ca38d3950 DONE (cfd5aa8, main merged, all suites pass) -> merge together with zombie-fix branch? (zombie-fix e325ec3 already in main via PR #23? check) -> PR.
4. Resume the rest with SendMessage (same agent id resumes from transcript) or relaunch from WIP:
   - interiors      a22bd04b2238350a9  d9b08f4 clean (was running remaining suites)
   - zombie-ai      acc5cba3dcac838da  WIP 987de86 (perception.ts reading survivorLight shared rule)
   - ach-nav-loc    a1fd9160288172dc6  200da48 MID-MERGE of main, 6 unmerged files (was adding achievements pin) — DO NOT WIP-commit; resume agent to finish merge
   - power          aa1a8c3b3e5609ddd  6ac94f8 clean (running world, backpack suites)
   - vehicles       adbd2ab5b55e99bb5  c234d5e clean (was resolving test-items conflicts — check merge state)
   - integration    a8612d00e40ce2c39  ba8a8cc clean (was merging PR #24's compass/GPS plate)
   - caching        a10c5fdd99b21c3af  WIP 8e4a446
   - compliance     a4f92b08f67a8c75c  WIP 031a0a2 (F4 done e632715; was adding CI step). Tell it: credits/Settings About/CON-01 already done by orchestrator — don't touch.
   - analytics      ad387134d20a183be  38c363a clean (no commits yet)
   - perf-render    a111214cebdedc533  WIP 3e16cc6
   - icon-atlas     ab8c95a39e5cededd  WIP 8f7ef92
   - perf-light     ae748ef55e11fcdc6  NO worktree (no changes) -> relaunch from brief
   - save-reliab.   adf1d780cb783b5ef  NO worktree -> relaunch from brief
   - luau-check     ad7a66f0788beb318  NO worktree -> relaunch from brief
   Briefs of these 3 + perf-render/icon-atlas: in the transcript (Agent calls ~16:55-17:00). audit/PLAN.md has the waves.
5. Pending owner items: Creator Hub (maturity, RTBF x6, rules/appeal, name/desc, BanningEnabled), upload-art (characters, later icon atlas), LEG-04.
