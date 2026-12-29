/*
 * The start of a room's match (DESIGN_RULES MP-34; the owner, 2026-12-28: "é pra aparecer aguardando jogadores (se todos
 * estao no servidor) e começar a contagem regressiva pra começar a partida (se o jogador estiver Solo, irá aparecer
 * apenas contagem regressiva)"). What a survivor arriving from a room sees in place of the title screen: one card over
 * the town they are about to enter.
 *
 *   ┌──────────────────────────────┐        ┌──────────────────────────────┐
 *   │     Waiting for players      │        │         Starting in          │
 *   │            2 / 3             │   ──>  │              5               │
 *   │   Starting anyway in 0:32    │        │ Everyone starts at the same  │
 *   └──────────────────────────────┘        └──────────────────────────────┘
 *
 * A room of one never sees the first card: it goes to a town of its own, and only the countdown shows. Nothing here
 * decides anything: the server says who has arrived and when the match starts (server/rooms/roomMatch.ts, the
 * MATCH_START_ATTRIBUTE), client/net/matchClient.ts `arrive` reads it and calls `show` every frame. The Instances are made once; a frame only rewrites a text that changed.
 */
import { GameContext } from "shared/game/context";
import { langGet } from "shared/data/lang";
import { MATCH_COUNTDOWN_S, MatchStart } from "shared/match/matchWire";
import { knownTownSeed } from "../boot/serverTown";
import { pinFlyover } from "../view/townFlyover";
import { armRooms, clockText } from "./rooms";
import { TEXT, THEME, space } from "./theme";
import { Card, makeLabel, makeScreen } from "./widgets";

/** the screen's Frame in the UI layer */
export const MATCH_START_SCREEN = "MatchStart";

/** the card, design units, in the middle of the 1120 x 630 screen */
const CARD = { x: 360, y: 210, w: 400, h: 210 };
const PAD = space(4);
const TITLE_H = 36;
const BIG_H = 80;
const NOTE_H = 44;

export interface MatchStartView {
	/** `left`: seconds until the wait gives up ("wait") or the match starts ("count") */
	show(s: MatchStart | undefined, left: number): void;
	destroy(): void;
}

export function showMatchStart(ctx: GameContext): MatchStartView {
	const tr = (key: string): string => langGet(key, ctx.save.settings.langType);
	// the title screen arms the news of a room (the match over, the trip home); a survivor who skips it still hears it
	armRooms(ctx);
	// the town the match is played in drifts behind, as behind every menu (UI-10); the run releases it
	pinFlyover(ctx.backdropLayer, knownTownSeed());
	const { root, body } = makeScreen(ctx.uiLayer, MATCH_START_SCREEN, { transparency: 1, content: CARD });
	const card = Card(body, "Card", { x: CARD.x, y: CARD.y, w: CARD.w, h: CARD.h });
	const w = CARD.w - PAD * 2;
	const title = makeLabel(card, "Title", "", PAD, PAD, w, TITLE_H, TEXT.xl2, THEME.foreground, { font: "title" });
	const big = makeLabel(card, "Big", "", PAD, PAD + TITLE_H + space(2), w, BIG_H, TEXT.xl6, THEME.foreground, {
		font: "display",
	});
	const noteY = PAD + TITLE_H + space(2) + BIG_H + space(2);
	const note = makeLabel(card, "Note", "", PAD, noteY, w, NOTE_H, TEXT.base, THEME.mutedForeground);

	const write = (label: TextLabel, text: string): void => {
		if (label.Text !== text) label.Text = text;
	};

	return {
		show(s: MatchStart | undefined, left: number): void {
			// the server has not said yet: a card with nothing to promise
			if (s === undefined || s.phase === "check") {
				write(title, tr("Joining the match..."));
				write(big, "");
				write(note, "");
				return;
			}
			const group = s.members > 1;
			if (s.phase === "wait" && group) {
				write(title, tr("Waiting for players"));
				write(big, `${s.ready} / ${s.members}`);
				write(note, `${tr("Starting anyway in")} ${clockText(left)}`);
				return;
			}
			// the countdown (a town of one's own has only this; a room waiting for its one member shows the full count)
			const seconds = s.phase === "wait" ? MATCH_COUNTDOWN_S : math.max(1, math.ceil(left));
			write(title, tr("Starting in"));
			write(big, `${seconds}`);
			write(note, group ? tr("Everyone starts at the same spot.") : "");
		},
		destroy(): void {
			root.Destroy();
		},
	};
}
