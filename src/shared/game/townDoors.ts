/*
 * The town's locked doors (docs/DESIGN_RULES.md EDI-35): the numbers both sides share. The owner's ask (2026-12-21):
 * "a maioria das construções estejam com portas fechadas, fazendo com que o jogador ter que arrombar ela pra entrar",
 * "tanto nas casas, prédios, lojas, entre outros".
 *
 * Seven doorways in ten (`TOWN_DOOR_LOCKED`) of every kind of building start with their door shut and locked: a wooden
 * door in the gap (shared/game/world.ts lays it, `Opening.townDoor`). The other three were forced in the first days.
 * A locked door is forced open by holding E (server/sim/townDoors.ts): FORCE_HAND_S with bare hands, kicking, loud;
 * FORCE_TOOL_S with a crowbar, quiet. The horde bashes it down too (it is a door like a built one: zombieBrain's
 * `damageStructure`). Either way it falls on the step and the doorway stays open for the rest of the world; closing it
 * again is building a door there (ITM-14).
 *
 * Pure: no Instances, no services. Imports nothing but data, so shared/game/world.ts can lay the doors with it.
 */

/** the share of doorways whose door is still locked */
export const TOWN_DOOR_LOCKED = 0.7;
/** the salt of the doorway's own hash that decides it (world.ts `treeHash`: exact, the same door on every side) */
export const TOWN_DOOR_SALT = 7351;
/** a town door's hit points: a little less than a built wooden door (500), it has stood a few days of the outbreak */
export const TOWN_DOOR_HP = 300;
/** the tag of a town door's solid */
export const TOWN_DOOR_TAG = "townDoor";

/** seconds of E held to force a door open with bare hands (kicking it in), and with a crowbar (prying it) */
export const FORCE_HAND_S = 4;
export const FORCE_TOOL_S = 2;
/** seconds the work goes on without a held E (a hitch, a dropped command) */
export const FORCE_GRACE_S = 0.4;
/** how far the kicks are heard (a shot is 800, a blow on a barricade 300), and the prying */
export const FORCE_HAND_NOISE = 550;
export const FORCE_TOOL_NOISE = 220;
/** seconds between two kicks (each one heard), and between two creaks of the crowbar */
export const FORCE_HAND_PERIOD = 0.8;
export const FORCE_TOOL_PERIOD = 1;
/** how far the door falling is heard */
export const FORCE_OPEN_NOISE = 650;

/**
 * A house door already torn off its hinges or boarded and broken through (the look APO-01 gives it, client/view/
 * entrances.ts `doorWear`: hash01 of the doorway with DOOR_WEAR_SALT, torn below DOOR_TORN_BELOW, broken through below
 * DOOR_WORN_BELOW) has no door left to lock: the doorway is open, as it is drawn (the owner 2026-12-21, "faz sentido")
 */
export const DOOR_WEAR_SALT = 83;
export const DOOR_TORN_BELOW = 0.05;
export const DOOR_WORN_BELOW = 0.1;

/** the crowbar (the bank vault's tool, shared/sim/vault.ts VAULT_TOOL_*): kind and index in the backpack */
export const FORCE_TOOL_KIND = 1;
export const FORCE_TOOL_INDEX = 3;

/** is this the town's own locked door? (its solid, `tags`) */
export function isTownDoor(s: { tags: string }): boolean {
	return s.tags === TOWN_DOOR_TAG;
}
