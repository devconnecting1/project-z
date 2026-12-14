/*
 * What the server tells this player on its own, started once at boot (client/main.client.ts): one import there, which is
 * close to Luau's 200-locals budget (npm run check:luau).
 *
 *   titleNotice        MON-05: "Title unlocked: [Survivor]" the moment the server grants one
 *   achievementNotice  CON-04: "Achievement unlocked" the moment the server's counter reaches its goal
 *   saveIndicator      SAV-01: "Saving..." / "Saved" in the corner when the server writes the save, and
 *                      "Progress not saved — retrying" while it cannot
 *   packNotice         MON-03: "Delivered: First Night Kit" when the server's wallet says it opened the packs -- into a
 *                      living body, never when a dead survivor's run is built
 *
 * and, from the same single import, what the Graphics tab of the Settings keeps running (UI-21: the Shadows switch kept
 * in client/view/quality.ts, the FPS counter): they are not the server's news, only the boot call that costs no local.
 */
import { GameContext } from "shared/game/context";
import { startAchievementNotices } from "./achievementNotice";
import { startGraphicsOptions } from "./graphicsOptions";
import { startPackNotices } from "./packNotice";
import { startSaveIndicator } from "./saveIndicator";
import { startTitleNotices } from "./titleNotice";

export function startServerNotices(ctx: GameContext): void {
	startTitleNotices(ctx);
	startAchievementNotices(ctx);
	startSaveIndicator(ctx);
	startPackNotices(ctx);
	startGraphicsOptions(ctx);
}
