/*
 * The boss bar (docs/DESIGN_RULES.md UI-24): the health of the boss that is on you, big, at the top centre of the HUD.
 *
 *   ┌──────────────────────────────────────────────┐
 *   │ Giant                                    82% │   its name, and how much of it is left
 *   │ ████████████████▏░░░░░░░░░░░░░░░░░░░░░░░░░░░ │   the bar, in the boss colour (GAME.rare), a notch every quarter
 *   └──────────────────────────────────────────────┘
 *
 * The rules it keeps:
 *  - WHEN. A boss that is awake and within BOSS_BAR_NEAR (900 u: the distance it wakes from, DESIGN.BOSS_LENGTH) of
 *    what this screen looks from puts it up; so does one farther than that, up to BOSS_BAR_KEEP, that is HEADING FOR the
 *    survivor (a chase: the wire carries its heading, `RemoteBoss.angle`, and the bosses go for the nearest survivor,
 *    server/sim/ai/bossBrain.ts); once up, a boss keeps the bar while it stays within BOSS_BAR_KEEP, which is inside
 *    the range the server sends it from (INTEREST_EXIT). With two awake it is the NEAREST one. When the boss is gone
 *    from view -- out of range, out of the snapshot, dead -- the bar stays BOSS_BAR_LINGER_S more and goes: a boss that
 *    went from close by is dead, and its bar empties first; one that went from afar keeps the last health it showed.
 *  - WHAT IT KNOWS. A boss's health on the wire is a fraction of its own maximum (shared/net/protocol.ts BossSnap.hp:
 *    u16, 0..1); the maximum itself is scaled by the group near it (MULTIPLAYER.md §3.5) and never travels, so the bar
 *    says "82%", never "8,200 / 10,000". Nothing was added to the wire for this.
 *  - NEVER IN THE WAY (UI-06, UI-09). It sits where the banner does, at the top centre, and the banner and the feed
 *    give way DOWN by its height while it is up (hud.ts); on touch it narrows off the corner the same way they do
 *    (hud.ts fitMessages). It takes no input and nothing of the pad, and it never covers the console or a thumb.
 *  - THE LOOK. Theme tokens only (UI-01): the panel of the banner (`popover`, TRANSPARENCY.hud), the sunk well of the
 *    kit's Progress (SURFACE.well), the fill in the boss colour (GAME.rare, "rare items, bosses"); text without
 *    contour (UI-04), every word through lang.ts. Nothing throbs, so Reduce Motion has one thing to take away: the
 *    fill slides to its new value (BOSS_BAR_EASE per second), and with the setting it jumps.
 *  - THE COST. Its Instances are made the first time a boss comes (a HUD that never meets one pays nothing for them);
 *    every frame after that only rewrites what changed and creates nothing (test:hud).
 */
import { DESIGN } from "shared/engine/constants";
import type { BossState } from "shared/game/entities";
import { GAME, STAT, TEXT, THEME, TRANSPARENCY, fontOf } from "./theme";
import { Bar, Card, Progress, makeFrame, makeLabel, reducedMotion, setDesign, setVisible } from "./widgets";

/** the box the bar lives in (design units): its full width, which hud.ts narrows off the touch corner */
export const BOSS_BAR_W = 440;
export const BOSS_BAR_H = 52;
/** the narrowest it goes on a phone: the banner's own minimum */
export const BOSS_BAR_MIN_W = 280;
/** a boss this near (u) puts the bar up: the distance bosses wake from */
export const BOSS_BAR_NEAR = DESIGN.BOSS_LENGTH;
/** a boss on the bar keeps it to this far (u); a chasing one farther than NEAR wakes it from here */
export const BOSS_BAR_KEEP = 1500;
/** a boss gone from view while it was this near (u) is a boss that died; farther, it only went out of sight */
export const BOSS_BAR_DEFEATED = 1200;
/** the bar stays this long (s) after its boss is gone from view */
export const BOSS_BAR_LINGER_S = 3;
/** "heading for the survivor": the cosine of the widest angle between its heading and the survivor (60°) */
export const BOSS_BAR_FACING = 0.5;
/** how fast the fill follows its boss's health (the share of the way it goes in a second) */
export const BOSS_BAR_EASE = 8;
/** the notches in the bar: one every quarter */
export const BOSS_BAR_NOTCHES = 3;

/** the name of each boss type (1..4), lang.ts keys */
export const BOSS_NAMES: ReadonlyArray<string> = ["Centipede", "Rafflesia", "Giant", "Hedgehog"];

const PAD = 14;
const NAME_Y = 6;
const NAME_H = 22;
const PCT_W = 64;
const BAR_Y = 31;
const BAR_H = 14;
/** the notches are this wide (design units: a pixel or two on screen) */
const NOTCH_W = 2;
/** the fill is written in steps of this, so a steady boss writes nothing */
const RATIO_STEP = 1 / 256;

const BOLD = fontOf("sans", Enum.FontWeight.Bold);

/** the fraction of its health a boss has left (0..1): the wire's own, or `hp / hpMax` of a simulated one */
export function bossRatio(b: BossState): number {
	return b.hpMax > 0 ? math.clamp(b.hp / b.hpMax, 0, 1) : 0;
}

/** is this boss heading for (x, y)? Its heading against the line from it to the point */
function headsFor(b: BossState, dx: number, dy: number, d: number): boolean {
	if (d < 1) return true;
	return (math.cos(b.angle) * -dx + math.sin(b.angle) * -dy) / d >= BOSS_BAR_FACING;
}

/**
 * The boss the bar shows: the nearest awake one that is within BOSS_BAR_NEAR of (x, y) or, within BOSS_BAR_KEEP, is the
 * one already on the bar (`keepId` / `keepType`) or is heading for the point. Undefined: none.
 */
export function pickBoss(
	bosses: ReadonlyArray<BossState>,
	x: number,
	y: number,
	keepId?: number,
	keepType?: number,
): BossState | undefined {
	let best: BossState | undefined;
	let bestD2 = math.huge;
	for (const b of bosses) {
		if (b.dead) continue;
		const dx = b.x - x;
		const dy = b.y - y;
		const d2 = dx * dx + dy * dy;
		if (d2 >= bestD2 || d2 >= BOSS_BAR_KEEP * BOSS_BAR_KEEP) continue;
		const near = d2 < BOSS_BAR_NEAR * BOSS_BAR_NEAR;
		const mine = keepId !== undefined && b.id === keepId && b.type === keepType;
		if (!near && !mine && !headsFor(b, dx, dy, math.sqrt(d2))) continue;
		bestD2 = d2;
		best = b;
	}
	return best;
}

/** is a living boss `id` of `type` still in the list? (a gone one, or a dead one the simulation still lists, is not) */
function listed(bosses: ReadonlyArray<BossState>, id: number, kind: number): boolean {
	for (const b of bosses) {
		if (!b.dead && b.id === id && b.type === kind) return true;
	}
	return false;
}

/** the bar's Instances, made when the first boss comes and only rewritten afterwards */
interface Parts {
	card: Frame;
	name: TextLabel;
	pct: TextLabel;
	bar: Bar;
	notches: Array<Frame>;
}

export class BossBar {
	readonly box: Frame;
	private readonly tr: (key: string) => string;
	private parts: Parts | undefined;
	/** the boss on the bar (its id and type: a boss id comes back into play at once on the server) */
	private id: number | undefined;
	private type = 0;
	/** how far it was when last seen (u), and what it had left: the bar of a boss that went out of sight */
	private lastD = math.huge;
	private target = 1;
	/** the fill as drawn, easing towards `target` */
	private ratio = 1;
	/** os.clock() the boss went from view (undefined: in view) and whether it died there */
	private goneAt: number | undefined;
	private defeated = false;
	private lastNow: number | undefined;
	private w = BOSS_BAR_W;
	private maxW = BOSS_BAR_W;
	/** what the labels and the fill show now: written only when they change */
	private shownName = "";
	private shownPct = -1;
	private shownRatio = -1;

	/** `box`: the HUD's anchored BOSS_BAR_W x BOSS_BAR_H box at the top centre (hud.ts buildMessages) */
	constructor(box: Frame, tr: (key: string) => string) {
		this.box = box;
		this.tr = tr;
	}

	/** is the bar up? (hud.ts moves the messages down while it is) */
	isShown(): boolean {
		return this.id !== undefined;
	}

	/** the boss on the bar, as (id, type): undefined when it is down (tests) */
	bossShown(): [number, number] | undefined {
		return this.id === undefined ? undefined : [this.id, this.type];
	}

	/** the widest the top centre allows now (hud.ts fitMessages narrows it off the touch corner), design units */
	setMaxWidth(w: number): void {
		this.maxW = math.clamp(w, BOSS_BAR_MIN_W, BOSS_BAR_W);
		const p = this.parts;
		if (p !== undefined && this.w !== this.maxW) this.layout(p, this.maxW);
	}

	/**
	 * Every frame of a run. `bosses`: the awake ones the client knows (`refs.bosses`); (x, y): where this screen looks
	 * from. Writes only what changed; creates nothing once the bar is built.
	 */
	update(bosses: ReadonlyArray<BossState>, x: number, y: number, now: number): void {
		const dt = this.lastNow === undefined ? 0 : math.clamp(now - this.lastNow, 0, 0.1);
		this.lastNow = now;
		const b = pickBoss(bosses, x, y, this.id, this.type);
		if (b !== undefined) {
			const fresh = this.id !== b.id || this.type !== b.type;
			const dx = b.x - x;
			const dy = b.y - y;
			this.id = b.id;
			this.type = b.type;
			this.lastD = math.sqrt(dx * dx + dy * dy);
			this.target = bossRatio(b);
			this.goneAt = undefined;
			this.defeated = false;
			if (fresh) this.open();
		} else if (this.id !== undefined) {
			const at = this.goneAt;
			if (at === undefined) {
				this.goneAt = now;
				// it vanished from the list while it was near: it died (a boss far off just left the range of the wire)
				if (!listed(bosses, this.id, this.type) && this.lastD < BOSS_BAR_DEFEATED) {
					this.defeated = true;
					this.target = 0;
				}
			} else if (now - at >= BOSS_BAR_LINGER_S) {
				this.close();
				return;
			}
		} else {
			return;
		}
		this.ease(dt);
	}

	/** takes the bar away at once (the HUD unmounting, a new world) */
	close(): void {
		this.id = undefined;
		this.goneAt = undefined;
		this.defeated = false;
		this.lastD = math.huge;
		if (this.parts !== undefined) setVisible(this.parts.card, false);
	}

	/** did the last boss on the bar die in view (tests) */
	wasDefeated(): boolean {
		return this.defeated;
	}

	/** the bar's Instances once built, and its width now (tests) */
	instances(): Parts | undefined {
		return this.parts;
	}

	size(): [number, number] {
		return [this.w, BOSS_BAR_H];
	}

	/** a boss takes the bar: its name and its health, with no easing from the last one's */
	private open(): void {
		const p = this.parts ?? this.build();
		this.ratio = this.target;
		this.write(p);
		setVisible(p.card, true);
	}

	private ease(dt: number): void {
		const p = this.parts;
		if (p === undefined) return;
		const gap = this.target - this.ratio;
		if (reducedMotion() || math.abs(gap) < RATIO_STEP) this.ratio = this.target;
		else this.ratio += gap * math.min(1, dt * BOSS_BAR_EASE);
		this.write(p);
	}

	/** puts the name, the percent and the fill on the bar, writing only a change */
	private write(p: Parts): void {
		const name = this.tr(BOSS_NAMES[this.type - 1] ?? "Boss");
		if (name !== this.shownName) {
			this.shownName = name;
			p.name.Text = name;
		}
		// the number is the target's, ceil'd: 100% until the first hit and 0% only when it is dead
		const pct = math.ceil(math.clamp(this.target, 0, 1) * 100 - 1e-6);
		if (pct !== this.shownPct) {
			this.shownPct = pct;
			p.pct.Text = `${pct}%`;
		}
		const fill = math.round(this.ratio / RATIO_STEP) * RATIO_STEP;
		if (fill !== this.shownRatio) {
			this.shownRatio = fill;
			p.bar.setRatio(fill);
		}
	}

	/** the bar's Instances, once */
	private build(): Parts {
		const card = Card(this.box, "BossBarCard", {
			x: 0,
			y: 0,
			w: BOSS_BAR_W,
			h: BOSS_BAR_H,
			variant: "popover",
			transparency: TRANSPARENCY.hud,
			zIndex: 3,
		});
		// click-through: a click or a touch that starts here is the game's (UI-06)
		card.Active = false;
		const z = card.ZIndex + 1;
		const name = makeLabel(card, "BossName", "", 0, 0, 10, 10, TEXT.lg, THEME.popoverForeground, {
			font: BOLD,
			align: "left",
			zIndex: z,
		});
		const pct = makeLabel(card, "BossPct", "", 0, 0, 10, 10, TEXT.base, STAT.value, {
			font: "numeric",
			align: "right",
			zIndex: z,
		});
		const bar = Progress(card, "BossHealth", {
			x: PAD,
			y: BAR_Y,
			w: BOSS_BAR_W - PAD * 2,
			h: BAR_H,
			color: GAME.rare,
			zIndex: z,
		});
		const notches = new Array<Frame>();
		for (let i = 1; i <= BOSS_BAR_NOTCHES; i++) {
			// over the fill, inside the groove: a notch of the groove's own colour cuts the bar into quarters
			const n = makeFrame(bar.frame, `Notch${i}`, 0, 0, 1, 1, THEME.background, { zIndex: z + 4 });
			n.Active = false;
			notches.push(n);
		}
		const parts: Parts = { card, name, pct, bar, notches };
		this.parts = parts;
		setVisible(card, false);
		this.layout(parts, this.maxW);
		return parts;
	}

	/** places everything in a card `w` x BOSS_BAR_H design units, centred in the box */
	private layout(p: Parts, w: number): void {
		this.w = w;
		const card = p.card;
		card.Position = UDim2.fromScale((BOSS_BAR_W - w) / 2 / BOSS_BAR_W, 0);
		card.Size = UDim2.fromScale(w / BOSS_BAR_W, 1);
		setDesign(card, w, BOSS_BAR_H);
		const at = (g: GuiObject, x: number, y: number, gw: number, gh: number): void => {
			g.Position = UDim2.fromScale(x / w, y / BOSS_BAR_H);
			g.Size = UDim2.fromScale(math.max(1, gw) / w, gh / BOSS_BAR_H);
		};
		at(p.pct, w - PAD - PCT_W, NAME_Y, PCT_W, NAME_H);
		at(p.name, PAD, NAME_Y, w - PAD * 2 - PCT_W - 6, NAME_H);
		const barW = w - PAD * 2;
		at(p.bar.frame, PAD, BAR_Y, barW, BAR_H);
		for (let i = 0; i < p.notches.size(); i++) {
			const share = (i + 1) / (p.notches.size() + 1);
			const n = p.notches[i];
			n.Position = UDim2.fromScale(share - NOTCH_W / 2 / barW, 0);
			n.Size = UDim2.fromScale(NOTCH_W / barW, 1);
		}
	}
}
