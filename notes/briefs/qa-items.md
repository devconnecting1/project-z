You are a QA engineer on Project Z, a Roblox remake in roblox-ts of the 2D top-down zombie game Dead Town. The server is authoritative (MP_PHASE 2): it owns the save, the economy and equip ownership. Read `CLAUDE.md` and `docs/DESIGN_RULES.md` first (CON-03 Núcleo 1, EDI-03, MON-*, UI-11). Node test suites run the real TypeScript with Luau shims (`npm run test:<name>`, `tools/test-*.mjs`, `tools/luau-shim.mjs`).

## Setup (mandatory)
You are in an isolated git worktree:
1. Run `git merge --ff-only f3c5564` (current main).
2. Run `npm ci --prefer-offline`. Never junction another `node_modules`.
3. Commit on your own branch. Do NOT push; the orchestrator reviews and merges.

## Why
The owner asked: "Já testou todas as funcionalidades das configurações? dos itens? equipamentos? etc.." ("Have you tested every feature of the settings, the items, the equipment, etc.?"). The honest answer was no, not item by item. Your job is to test EVERY item-related feature and report what is broken.

## Scope: every row of the data, not a sample
Read `src/shared/data/*`: WEAPONS, EQUIPS, USABLES, ETC_ITEMS, recipes, SKILLS, shop and packs. For each area, verify through the REAL code paths the game uses, meaning the client systems AND the server paths in MP_PHASE 2.

1. **Weapons, each one.**
   - It can be equipped and switched with hotbar keys 1–5.
   - Damage, cooldown and range match the data and what the item card (`itemInfo.ts`) says.
   - Firearms: ammo is consumed, reload works, a reserve of 0 behaves, and the right ammo type is used.
   - Melee reach, including the latency margin.
   - The HUD shows the right icon and name.
2. **Equipment, each one.**
   - Equip and unequip per slot: clothes, hand, gun attachment, outfit, pet.
   - Defence and speed effects are applied and removed (`playerEquipDefence`, `recalcMoveSpeed`).
   - Cosmetics change nothing (MON-01).
   - The flashlight and lamp give light at night.
   - The server rejects equipping what you don't own (`enforceSaveInvariants`).
3. **Usables, each one.**
   - Eating and using apply hp, hunger, pain, speed and calm as the data says.
   - The count drops, "None left" behaves, and cooldowns hold.
   - Food vs medicine are labelled correctly (Eat / Use).
   - The server's sanitisation of reports can't be used to dupe or fake items.
4. **Crafting, each recipe.**
   - The station requirement holds: hand, craft desk, pro desk, lit fire.
   - Ingredients are consumed exactly and the output is produced, with MAKES ×N correct.
   - It can't craft without ingredients or without the station, and there's no dupe through a double click or a race.
   - Placeables (campfire, barricades, doors) can be placed through the server world (`test:world`).
5. **Skills, each one.**
   - Learning costs a skill point, respects the max level, and each level's effect is really applied in combat, movement or survival.
   - Points come from levels (`save.skillPoint = level - 1 - sum(skillLevels)`).
6. **Loot.** Building-type loot tables give the right categories (EDI-03), and pickups add to the inventory.
7. **Shop, packs and Wardrobe items.** Prices are charged exactly by the server, packs deliver their declared contents (MON-03), and pack pets stay until a New game.

## How
- Write new tests in `tools/test-items.mjs` (register it as `npm run test:items`), reusing the harness patterns of test-backpack, test-combat, test-world, test-save and test-body. Make them data-driven: loop over EVERY row, so a new item is covered automatically.
- **When you find a bug:**
  - If the fix is small, local and clearly correct, fix it with a test that fails first, one commit per bug.
  - If it's bigger, a design question, or in a file another agent is changing, don't fix it. Write it up precisely: file:line, reproduction and a suggested fix.
- **Other agents are working in parallel. Don't edit these files:**
  - `world.ts`, `worldView.ts` (interiors);
  - building signs;
  - `survivorView`, `cosmeticsView`, `humanoidView` (character art);
  - `nameplate.ts`, `hudConsole.ts`;
  - `src/client/admin/*`, Records, the scoreboard;
  - `src/server/sim/players.ts`, `heartbeat.ts`, `combat.ts`, `replication.ts`, `src/client/net/*` (network timing);
  - `zombieBrain` and the AI.

  For bugs there, report only.
- **Before finishing:**
  - `npx prettier --check <touched> --end-of-line auto`;
  - `npm run build`, `npm run lint`, `npm run check:registers`;
  - your new suite plus backpack, combat, world, save, body, sim and contrast, run ONE AT A TIME (4 cores).
  - Add the new suite to CI (`.github/workflows/ci.yml`) and to the suite list in `CLAUDE.md`.

## Report back
- Branch and commits.
- A coverage table per area: rows tested / total.
- Every bug found, ranked by severity, each marked fixed (with its commit) or reported (with file:line, repro and suggested fix).
- What only a Studio playtest can confirm, as a concrete checklist the owner can follow.