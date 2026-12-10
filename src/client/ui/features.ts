import { ADMIN_ATTRIBUTE } from "shared/admin/config";
import { FeatureId, featureOpenFor } from "shared/data/features";
import { langGet } from "shared/data/lang";
import type { GameContext } from "shared/game/context";
import { popup } from "./popup";

/*
 * What is open to this player (shared/data/features.ts): the server marks the developer with the PZAdmin attribute
 * after checking the UserId, so a client cannot give itself the rest -- and everything it would reach (a purchase, an
 * equip) is validated by the server anyway.
 */

const Players = game.GetService("Players");

export function isDeveloper(): boolean {
	const me = Players.LocalPlayer;
	// no local player is not a live client at all (a render tool, a test): everything is drawn, as the developer sees it
	return me === undefined || me.GetAttribute(ADMIN_ATTRIBUTE) === true;
}

export function featureOpen(id: FeatureId): boolean {
	return featureOpenFor(id, isDeveloper());
}

/**
 * True when the feature is open and the caller goes on; otherwise says "In development" in a small window and returns
 * false (the caller does nothing).
 */
export function featureGate(ctx: GameContext, id: FeatureId, name: string): boolean {
	if (featureOpen(id)) return true;
	const tr = (k: string): string => langGet(k, ctx.save.settings.langType);
	popup(ctx, tr("In development"), `${name}: ${tr("this is still being built and opens to everyone soon.")}`, [
		{ text: tr("OK"), variant: "default" },
	]);
	return false;
}
