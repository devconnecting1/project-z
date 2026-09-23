You are working on Project Z: a Roblox remake, in roblox-ts, of the 2D top-down zombie game Dead Town, drawn entirely with ScreenGui Frames. Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first; they are binding. Rules and docs are written in Portuguese, code comments in English.

## Setup (mandatory)
You are in an isolated git worktree. Run, in order:
1. `git merge --ff-only 8725b0b` — current main.
2. `git merge worktree-agent-afbed50b6c00e6dc6` — see below.
3. `npm ci --prefer-offline` — never a junction to another `node_modules`.

Commit on your own branch and do NOT push. The orchestrator reviews and merges.

The branch you merge in step 2 carries WIP commit `47dc836`. It is the partial work of an earlier agent on this exact task, stopped mid-way by a session interrupt.
- 27 files, about 3,900 lines: `world.ts`, `worldView.ts`, `validate-world.mjs`, and others.
- It was based on 6c1834d and was never built or tested as a whole.
- Review it critically, keep what holds up, and finish the job.

What main gained since 6c1834d:
- the owner's uploaded town textures (`worldArtAssets.ts` now has real ids);
- titles (MON-05);
- lobby and Bag changes.

After the merge, regenerate `src/client/view/worldArtAssets.ts` with the generator; never hand-merge it. Keep the existing ids.

## The owner's request (verbatim, Portuguese)
1. "Faz ter os interiores, cômodos, decorações, etc e que faça sentido com base de cada tipo, e que as construções não seja literalmente um "quadrado".. e faz ter mais de uma entrada dependendo da construção e que faça sentido. E faça o Antes x Depois igual você fez com a Cidade."
   In English: interiors, rooms and decoration that make sense for each building type; buildings that are not literal boxes; more than one entrance where the type calls for it; and before/after images like the ones made for the town.
2. "Faz sentido ter interiores e tals? mas não é pra "dificultar" inimigos pro jogadores, tem que haver janelas pra invasão e tals se fizer sentido também. Torne o melhor possivel pra Gameplay."
   In English: interiors must NOT make zombies worse at reaching players. There must be windows for them to break in, and it should all be the best it can be for gameplay.

The project principle is that ours must be better than the original and make sense. Copy what Dead Town does well, fix what it does badly, and document the exceptions.

## Context
- **`src/shared/game/world.ts`** generates the town from a seed. `addBuilding` makes a passable footprint record plus 4 solid walls with ONE doorway facing the street. Relevant helpers include `tryFront`, the gas station, `placer.reserve`, `noParking` and `cutsOf`.
- **Door solids.** The kinds `door` and `iron_door` have an `open` flag. Check whether they are player-built (construction; server world items, `test:world`) before reusing them.
- **Rules.** EDI-01..07 in DESIGN_RULES §4 cover the door and its approach, setbacks, loot by type, the roof hiding the interior, alleys and interior paths.
- **Original source.** Dead Town is at `/tmp/claude-0/-home-user-project-z/710a8eae-d865-51cc-8084-b7e373644f5b/scratchpad/deadtown/` (GameMaker). Look at `deadtown.gmx/objects/obj_house*`, `obj_market`, `obj_school`, `obj_hospital`, `obj_gunshop`, `obj_restaurant`, `obj_cloth_shop`, `obj_gas_station`, `par_building` and the rooms.
- **Town art (ART-01..06).** The pieces are `client/view/worldArt.ts`, `worldView.ts` and `tools/gen-world-art.mjs`. It already has floorWood, floorTile, floorShop and wall textures. `npm run render:map` renders the town with the real drawing code, and `docs/art/` holds the earlier before/after.
- **Multiplayer.** The server and every client generate the same town from the same seed. The server is authoritative for collision, zombies, bullets and loot.

## What to build
1. **Compound footprints per type.** L, T and U plans, wings, porches, recessed or projecting entrances, bays and notches.
   - They must respect setbacks, the 96 u alleys and the sidewalk, and be deterministic.
   - The roof covers the compound shape exactly and hides the whole interior from outside.
   - The "inside" test uses the union of the shape's rects.
2. **Rooms per type, with interior walls and doorways.** For example:
   - house: living room, kitchen, bedrooms, bathroom, hall, maybe a garage;
   - market: aisles, checkouts, cold storage, stockroom;
   - pharmacy: counter, shelves, back room;
   - hospital: reception, wards with beds, treatment room, corridor;
   - school: classrooms, corridor, lockers, office;
   - gun shop: counter, racks, secure back room;
   - restaurant: dining room, kitchen;
   - gas station: shop, back room.
   Cover every type in the data. Every room must be reachable at radius 18 from every entrance.
3. **Furniture and decoration per room.**
   - Decide which pieces block movement or bullets and which are floor decor, and justify it.
   - Loot spots sit on or next to the furniture that explains them (EDI-03) and stay reachable.
   - Apocalypse touches must make sense (MOB-03).
4. **More than one entrance where it makes sense.**
   - house: front door plus back door to the yard;
   - commerce: front entrance plus a service door to the rear parking;
   - school and hospital: main entrance plus side or emergency exits;
   - gas station: front plus back.
   Secondary doors face the yard, parking or a side alley, and every entrance has a free approach. The MAIN door still faces the street (update EDI-01) and gets new EDI rules. Prefer open doorways with drawn frames over openable doors, which would need server state; explain your choice.
5. **Gameplay — the owner's priority.**
   - **No safe spots.** Every walkable interior cell is reachable by the zombie flow field, and each room's worst zombie path from the nearest outside point stays within a small bound you justify ([auto] check).
   - **Horde test.** Add a `test:waves` (or `test:ai`) case: a player hides in the deepest room of the largest building at night, and the horde reaches them within a bounded time. Compare with the open.
   - **Windows.** Put them in exterior walls where real buildings have them: bedrooms, living rooms, shop fronts, classrooms, wards. Not bathrooms, and not the gun shop's secure room.
     - Zombies climb in with a short vault or slow step, at a higher flow-field cost than a door, so they prefer doors nearby but hordes still flood in from several points.
     - Decide, from the original and with improvements: can players vault windows too (escape routes are good gameplay)? Do bullets pass through (shooting out is fun)? Does sight pass through?
     - Draw windows on the outer walls.
   - **Fortifying.** If construction lets players build wooden barricades or doors, and zombies can break built barricades today, make windows and doorways valid places to build them, and keep zombies able to break through. Check how that works first. Do NOT add a new server mechanism without asking; if one is needed, propose it in your report.
   - **Fighting.** Main paths at least 2 bodies wide. No one-exit mazes: large buildings get loops. Furniture sparse enough that zombies never get stuck. Small houses stay readable.
6. **Drawing.**
   - Floors per room type, interior walls, door frames, windows and furniture in the town's pixel style.
   - Everything must look right flat AND next to the textured town the owner now sees.
   - New textures go through the world-art pipeline (manifest plus flat fallback) and show after the owner's next `upload-art`.
   - Cull what is hidden: no furniture sprites under a roof that is on.
7. **Roof emblems — another agent owns them.** Do NOT redesign `WorldView.drawEmblem`, the roof emblems; another agent is replacing them with facade signs (`client/view/buildingSigns.ts`).
   - Keep one emblem call site working on the compound roofs, anchored sensibly.
   - Expose, cleanly documented: the main entrance's position and side (`doorX`/`doorY`/`doorSide` today), the main wing rect, and the entrance list.
8. **Before/after, like the town.**
   - Add `render:map` presets for each type's interior (roof off), exterior shots of the new shapes, entrances and windows, and an overview.
   - Render the "before" from an archived copy of main 8725b0b.
   - Write labelled side-by-side PNGs to `docs/art/interiors/{before,after,compare}/`.

## Constraints
- **Determinism.** The same seed gives the same town everywhere. No new remote or protocol unless strictly needed; if one is, stop and explain.
- **Hands off other agents' files.** Don't edit these unless you must, and keep any such change minimal:
  - zombie motion and net timing: `src/server/sim/*`, `src/client/net/*`, `zombieBrain`;
  - titles: `save.ts`, the server save;
  - character art: `survivorView`, `cosmeticsView`, `humanoidView`;
  - the nameplate and HUD clock: `nameplate.ts`, `hudConsole.ts`;
  - tables: `src/client/admin/*`.
- **Performance.** No Instance after warm-up, including on entering and leaving buildings. Measure sprites and property writes before and after, on dense scenes and inside the largest building. Measure the server tick cost of the extra solids (`test:server-sim`). `check:registers` stays under 200.
- **Validation.** Extend `npm run validate:world` with [auto] checks:
  - rooms reachable from every entrance;
  - entrance approaches free;
  - no furniture in a doorway;
  - loot reachable;
  - entrance counts per type;
  - setbacks and alleys respected;
  - a real share of buildings non-rectangular;
  - the no-safe-spot bound.
- **Goldens.** `test:world-art` golden hashes (`tools/golden/world-flat.json`) will change; regenerate them on purpose and explain which changed and why. Keep its invariants (LEG-03 now applies on the new floors too).
- **Colours and text.** World colours are ART colours (`shared/engine/colors.ts`). Any player-visible text goes through `lang.ts`.
- **Before finishing, all must pass:**
  - `npx prettier --check <touched> --end-of-line auto`;
  - `npm run build`, `npm run lint`, `npm run check:registers`, `npm run validate:world`;
  - suites, one at a time: world-art, world, sim, ai, waves, server-sim, combat, body, reset, lobby, contrast, flinch, footsteps, smoothness.

## Report back
- Branch and commit, and anything unfinished.
- Compare-image paths.
- Per type: shape, rooms, furniture, entrances and windows, with ASCII floor plans of 2–3 examples.
- The gameplay numbers: horde time inside vs in the open; window vault time, flow-field cost, and what bullets and players can do.
- Decisions for the owner.
- Before/after costs.
- Test results.
- A Studio checklist.