You are working on Project Z, a Roblox remake in roblox-ts of the 2D top-down zombie game Dead Town. It is drawn entirely with ScreenGui Frames, and multiplayer is server-authoritative (MP_PHASE 2):
- the server runs the zombie AI and the simulation at SIM_HZ 60;
- snapshots go out at 20 Hz for the near ring (≤800 u) and 10 Hz for the mid ring;
- clients interpolate zombies.

Read `CLAUDE.md`, `docs/DESIGN_RULES.md` (LEG-*, MP-*, EDI-*, LUZ-*, CON-03, UI-04) and `docs/MULTIPLAYER.md` first; they are binding. Rules and docs are in Portuguese, code comments in English. Use Context7 for any Roblox API question.

## Setup (mandatory)
You are in an isolated git worktree. Run `git merge --ff-only 7f0c35c` first (current main; the worktree may start from an older commit), then `npm ci --prefer-offline`. Never junction another `node_modules`. Commit on your own branch and do NOT push; the orchestrator reviews and merges.

## The owner's request (verbatim, Portuguese)
He sent a screenshot of a zombie next to his survivor on pavers. There is a yellow ring around the zombie and a big pale-yellow circle around the player; find out what those are today (debug, the admin overlay, a light radius?). His words:

"Torna os inimigos inteligentes e mais "naturais", e que tenha status de saber se ele está normal (azul), se ele está suspeitando/procurando (amarelo/dourado), se ele está preseguindo (vermelho) ou algo do tipo de cada coisa e que faça sentido.. e entre outras recomendações que torna melhor pro jogo."

In English:
- Make the enemies smart and more natural.
- Give each one a visible state: normal (blue), suspicious or searching (gold), chasing (red), or something along those lines that makes sense.
- Add other recommendations that make the game better.

The project principle is that ours must be better than the original and make sense. Copy what Dead Town does well (its source is at `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/deadtown/`; look at `obj_zombie*`, `par_*`, the scripts and how zombies see and hear), fix what it does badly, and document the exceptions.

## Where things stand
- The AI lives in `src/shared/sim/ai/zombieBrain.ts` (the LEG-04 bite and windup) plus the flow field (`src/client/systems` and `shared/sim/ai`). The server sim is `src/server/sim/*`, and the night waves are `src/server/sim/waves.ts`.
- Map these out: detection radius, aggro rules, wandering, the day/night differences, and how waves force aggro.

## Design goals (decide the details, justify them and measure)
1. **Senses.**
   - Sight: a view cone plus line of sight through the world's solids. Walls block it. Windows may let it through, if the interiors work adds them; see below. Range shrinks in darkness, and the survivor's flashlight or light makes them visible from further away at night.
   - Hearing: noise events by action.
     - Loud: gunshots, with range by weapon class; construction; breaking things.
     - Medium: running.
     - Low: walking and melee.
     - Firearms attracting zombies from afar is the tactical trade-off: melee is quiet, guns are loud.
   - Proximity: very close means always detected.
2. **States, all server-side.**
   - Idle/wander: natural shambling, pauses, turns.
   - Suspicious: heard something or got a glimpse; walks to the last known position.
   - Searching: looks around the last known position for a while, then gives up and returns to wandering.
   - Chasing: saw you. It groans and alerts nearby zombies within a radius, so hordes form naturally, with a cap and a cooldown to avoid chain explosions.
   - Losing sight: chasing → searching at the last seen position (not instant omniscience).
   - Night waves keep hunting as today: they are always chasing, and don't break waves.
   - Keep LEG-04 bites and every current combat rule intact.
3. **Natural motion.** Varied speeds and small wobble within today's speed limits, separation so they don't stack, no jitter at state changes, and continued smoothness at 60 Hz. The zombie-motion work (snapshot interpolation) is being finalised in parallel; keep motion changes server-side and compatible.
4. **Readable state for players.** Use shape plus colour, colour-blind safe:
   - normal: a subtle blue cue that doesn't clutter a screen full of idle zombies (for example a faint mark only when near you, or at the feet);
   - suspicious or searching: a gold "?";
   - chasing: a red "!".
   Use pixel-art marks in the town's style. They flash in briefly on state changes and respect Reduce Motion. The bubble or mark sits above the head, never covering the survivor. LEG-03 legibility: measure the contrast on every ground and at night.
5. **Replication.** The state is decided on the server and replicated as a small field per zombie in the snapshot (2–3 bits). Any change sent from client to server must be range-checked. Document it in MULTIPLAYER.md and the protocol header, and cover it in `test:net`/`test:replication`. This is a network change, so the orchestrator will get it independently reviewed. Keep it minimal and in its own commit.
6. **Performance.** Stagger the perception checks (round-robin, e.g. 5–10 Hz per zombie), use the spatial grid, and cap raycasts per tick. Measure the server tick cost with a 60–100 zombie horde, before and after (`test:server-sim`).
7. **Buildings.** Another agent is adding building interiors with rooms, several entrances and windows zombies can climb through. Its rule is that there are no safe spots inside. Your sight and hearing must use whatever solids exist, and walls block sight. Don't make buildings a hiding exploit. If they must be, noise inside still carries.

## Other agents working in parallel (avoid their files; merge carefully)
- **Zombie-motion and network timing:** `src/server/sim/players.ts`, `heartbeat.ts`, `combat.ts`, `src/server/net/replication.ts`, `mpHost.ts`, `src/client/net/*`, `snapshotBuffer.ts`. You need `replication.ts` and the snapshot encoding for the state bits, so do the AI, the senses and the client indicator FIRST. Leave the wire work for LAST. The orchestrator will tell you when main has the zombie-motion work (or run `git fetch origin main` and check); merge main before touching the snapshot encoding.
- **Interiors:** `world.ts`, `worldView.ts`.
- **Building signs.**
- **Character art:** `humanoidView.ts`, `survivorView.ts`. Draw your indicator in a separate module, e.g. `client/view/zombieAwareness.ts`, with a narrow hook.
- **Nameplate and HUD clock.**
- **Admin tables and scoreboard.**

## Tests and checks
- Extend `test:ai` with the senses (sight blocked by walls; darkness vs flashlight; noise ranges by action), the state transitions and timings, the group alert with its cap, and give-up.
- `test:waves`: waves still reach players.
- `test:server-sim` and `test:replication`: tick cost and state replication.
- Also run `test:net`, `test:combat`, `test:smoothness`, `test:sim` and `test:body`, one at a time, because the timing suites flake under parallel load on 4 cores.
- Then `npx prettier --check <touched> --end-of-line auto`, `npm run build`, `npm run lint`, `npm run check:registers` (main.client is near 173/200) and `npm run validate:world`.
- Before/after renders with the `render:map` / GUI raster tools:
  - zombies in each state with their indicator on light pavers, asphalt, grass and at night;
  - a sequence: wander → hear a gunshot → investigate → spot → alert neighbours → chase → lose sight → search → give up.
  Put the PNGs in `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/zombie-ai/`.

## Report back
- Branch and commits (wire change separate).
- The state machine with its numbers: ranges, timers, noise levels.
- What the yellow rings in his screenshot are.
- The indicator design.
- Performance before and after.
- Test results.
- The PNG paths.
- A short list of further gameplay recommendations, ranked by value and cost. Don't implement them; examples: crawler/runner variants, corpses that distract, sneaking.
- A Studio checklist.