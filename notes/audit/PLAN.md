# Consolidated plan from the 6 docs audits (2026-09-23 ~17:00)
Reports: audit/{networking-security,compliance,ui-input,data-analytics,performance,scripting}.md

## Wave 1 — running now (base 38c363a)
- backpack-net ac1ffb436d1b44b70: net H1 = NET-5 save-report injection (launch gate), net M2 flood counter
- compliance-data a4f92b08f67a8c75c: F3 rules/appeal, F4 BanningEnabled, F5 admin log PII, F6 Dead Town strings, UserIds, erase cmd, whispers (net L5)
- analytics ad387134d20a183be: AnalyticsService funnel/economy/custom
- perf-render a111214cebdedc533: perf H1 ZIndex sub-pools, L2, L4, L5
- perf-light ae748ef55e11fcdc6: perf M1 light map, M6 quality tier, M5 client profile labels, L3/L7
- icon-atlas ab8c95a39e5cededd: perf M3
- save-reliability adf1d780cb783b5ef: scripting F5 (+ F6 traceback)
- luau-check ad7a66f0788beb318: scripting F7.5 real luau-compile in CI + heuristic fix

## Wave 2 — after integration (nameplate/clock + characters) lands
- UI: ScreenInsets split + perf H2 (world / night / HUD / menus in separate ScreenGuis, menus GUI disabled when closed) — ONE agent
- UI: reduced-motion gaps (nameplate, logo, HUD vignette), PreferredInput, pad navigation
- Client garbage: perf M4 + scripting F8 (draw-option scratch tables, memoized colour blends, shadowOffset table, particle/decal free list)
- main.client headroom: scripting F7.1–4 (namespace imports ~41 locals, run-state table ~24, dawnWait.ts) — LAST, after most agents merged (touches imports)

## Wave 3 — after zombie-ai + interiors land (they touch flowField/physics/zombieBrain/simulation)
- Sim perf: scripting F1 (//!native on server-hot modules; move querySolids out of world.ts), F2 (skip flow-field rebuild when no survivor changed cell & no dirty tile), F3 (cache downhill per field), F4 (reuse moveActor/resolveCircle/raycast result tables), F6 server profile labels + per-phase cost, F11 small allocs
- Net: M1 dead zombie reappears (check S3 follow-up), M3 FX timing/batching (+ fxPosition per viewer), L1 snapshot ceiling, L2 FX interest leaks through darkness, L4 flood audit log; perf M2 zombie draw order (netId-ordered array in snapshotBuffer)

## Later / measure first
- scripting F9 (Heartbeat vs render step — measure), F10 ($range on long loops), F12 (town gen async on world reset), F13 (connection cleanup helper)
- perf L1 overdraw (opaque bg transparent in run), L6 canopy O(trees×zombies), L8 world-space container
- Parallel Luau: only if server p95 > 6 ms after F1–F4

## Owner
- Creator Hub: maturity questionnaire (blood → 9+/13+), RTBF templates x6 stores, rules + appeal link, name/description, BanningEnabled
- upload-art: character sheets (+ item-icon atlas when it lands)
- Studio profiling: performance.md §5 + scripting.md §3
- LEG-04 held-bite decision (delegated)
