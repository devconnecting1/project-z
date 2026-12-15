/*
 * The numbers of the non-zombies' common brain (shared/sim/ai/creatureBrain.ts), as zombieTuning.ts holds the horde's.
 * Each kind's own numbers live on its row of shared/data/creatures.ts; these are the skeleton's, shared by all five
 * until each kind's slice (docs/ENEMIES.md §10, F2..F6) gives it a brain of its own.
 */

/** a surrendered body flees at this times its speed (ENEMIES §2.2) */
export const ROUTE_SPEED = 1.2;
/** ...and stands this long first (a raider's hands up, an animal's flinch) before it may leave the world */
export const ROUTE_HOLD = 0.6;
/** ...and is gone after this long at the latest, seen or not (ENEMIES §2.2: "em no máximo 8 s") */
export const ROUTE_MAX = 8;
/** how fast the drawn heading turns towards the wanted one (rad/s): an animal turns quicker than a shambling corpse */
export const TURN_RATE = 9;
/** walk-cycle phase per second at its own speed (the view animates paws and legs with it) */
export const FEET_RATE = 10;
/** while it only suspects, searches or wanders, it moves at these shares of its speed */
export const SUSPICIOUS_SPEED = 0.7;
export const SEARCH_SPEED = 0.5;
export const WANDER_SPEED = 0.4;
/** the wander's legs and pauses (seconds) */
export const WANDER_LEG_MIN = 1.5;
export const WANDER_LEG_MAX = 4;
export const WANDER_PAUSE_MIN = 1;
export const WANDER_PAUSE_MAX = 3;
/** a bite reaches this far past touching (u); a survivor who steps out of it during the wind-up makes it miss */
export const BITE_REACH = 16;
/** after a miss it recovers this long */
export const WHIFF_RECOVER = 0.5;
/** it leans back while winding up a bite, at this speed in u/s (the lean you can read and step out of) */
export const WINDUP_BACK = 20;
/** it gave up the trail: a moment standing there before it wanders off (seconds) */
export const GIVE_UP_PAUSE = 1.5;
/** inside this distance of its target it walks straight at it instead of along the field (u) */
export const DIRECT_CHASE = 140;
/** knockback cap (px/frame @30 fps), as the horde's */
export const REACTION_MAX = 9;
