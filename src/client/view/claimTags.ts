/*
 * The owner's name over a house of one's own (docs/DESIGN_RULES.md EDI-34). The owner's ask (2026-12-21): "tem que
 * mostrar o nome do jogador/username dono da construção pra saber de quem é".
 *
 * The flag on the roof (./buildingSigns.ts `drawClaimFlag`) says THAT the house is somebody's, green or amber; this
 * small tag over the flag's cloth says WHOSE: the survivor's display name, as the roster has it. It is the nameplate's
 * type on the plates' track (`popover` at TRANSPARENCY.nameplate, ringed in `border`): no contour (UI-04), and it fades
 * with the roof, so walking in takes it away with the roof and it never covers a room's zombies (LEG-03).
 *
 * A name is the roster's (client/net/netClient.ts `netRoster`, handed in by client/gameLoop.ts): an owner who left the world (CLAIM_AWAY) keeps the
 * last name this client saw for that house; a house first seen away shows no tag. Player text is never markup and
 * never translated (AutoLocalize off).
 *
 * One pooled tag per claimed house in view; the list it walks is the mirror's own (client/net/worldMirror.ts
 * `claimedHouses`), never the whole town. Every frame after a tag is built writes only what changed.
 */
import { Camera, ViewRect } from "shared/engine/camera";
import type { Solid } from "shared/game/world";
import { CLAIM_AWAY } from "shared/sim/claim";
import { claimedHouses } from "../net/worldMirror";
import { RADIUS, TEXT, THEME, TRANSPARENCY, fontOf } from "../ui/theme";
import { addStroke, onLayoutChange, uiScale } from "../ui/widgets";
import { CLAIM_FLAG_POLE_H, CLAIM_FLAG_W, claimFlagFoot } from "./buildingSigns";

/** world units from the cloth's top edge to the tag's bottom */
const TAG_GAP = 6;
/** the roof this see-through or more hides the tag: the survivor is walking in */
const ROOF_SHOWN = 0.5;
/** seconds between two reads of the roster (a name changes when a survivor joins or leaves, never mid-frame) */
const ROSTER_EVERY = 0.5;
/** the name's size: the nameplate's */
const TAG_TEXT = TEXT.sm - 1;
/** a name longer than this is cut (Roblox display names are at most 20) */
const MAX_CHARS = 20;

class ClaimTag {
	seen = 0;
	private readonly label: TextLabel;
	private readonly pad: UIPadding;
	private readonly corner: UICorner;
	private shown = false;
	private text = "";
	private lastX = math.huge;
	private lastY = math.huge;

	constructor(parent: GuiObject, zIndex: number, id: number) {
		const label = new Instance("TextLabel");
		label.Name = `Owner_${id}`;
		label.AnchorPoint = new Vector2(0.5, 1);
		label.AutomaticSize = Enum.AutomaticSize.XY;
		label.Size = UDim2.fromOffset(0, 0);
		label.BackgroundColor3 = THEME.popover;
		label.BackgroundTransparency = TRANSPARENCY.nameplate;
		label.BorderSizePixel = 0;
		label.TextColor3 = THEME.popoverForeground;
		label.FontFace = fontOf("sans", Enum.FontWeight.SemiBold);
		label.RichText = false;
		label.AutoLocalize = false;
		label.Text = "";
		label.ZIndex = zIndex;
		label.Active = false;
		label.Visible = false;
		const corner = new Instance("UICorner");
		corner.Parent = label;
		addStroke(label, THEME.border);
		const pad = new Instance("UIPadding");
		pad.Parent = label;
		label.Parent = parent;
		this.label = label;
		this.pad = pad;
		this.corner = corner;
		onLayoutChange(label, () => {
			const s = uiScale();
			const px = (v: number): number => math.max(1, math.round(v * s));
			label.TextSize = px(TAG_TEXT);
			corner.CornerRadius = new UDim(0, px(RADIUS.sm));
			pad.PaddingLeft = new UDim(0, px(5));
			pad.PaddingRight = new UDim(0, px(5));
			pad.PaddingTop = new UDim(0, px(1));
			pad.PaddingBottom = new UDim(0, px(1));
		});
	}

	update(cam: Camera, house: Solid, name: string, clock: number): void {
		this.seen = clock;
		if (name !== this.text) {
			this.text = name;
			this.label.Text = name;
		}
		const roof = house.mainWing ?? house;
		const foot = claimFlagFoot(
			roof,
			house.doorSide ?? "bottom",
			house.doorX ?? house.x + house.w / 2,
			house.doorY ?? house.y + house.h,
		);
		const at = cam.worldToScreen(foot.x + CLAIM_FLAG_W / 2, foot.y - CLAIM_FLAG_POLE_H - TAG_GAP);
		const x = math.round(at.x);
		const y = math.round(at.y);
		if (x !== this.lastX || y !== this.lastY) {
			this.lastX = x;
			this.lastY = y;
			this.label.Position = UDim2.fromOffset(x, y);
		}
		if (!this.shown) {
			this.shown = true;
			this.label.Visible = true;
		}
	}

	hide(): void {
		if (!this.shown) return;
		this.shown = false;
		this.label.Visible = false;
	}

	destroy(): void {
		this.label.Destroy();
	}
}

/** the pool of owners' names over the claimed houses in view (client/gameLoop.ts `drawClaimTags`) */
export class ClaimTags {
	private readonly pool = new Map<number, ClaimTag>();
	/** the last name seen for each house's owner: one who left keeps it while the house waits for them */
	private readonly names = new Map<number, string>();
	private readonly bySlot = new Map<number, string>();
	private readonly gone = new Array<number>();
	private rosterAt = -math.huge;

	/** `roster`: the survivors in the world, slot and display name (client/net/netClient.ts `netRoster`) */
	update(
		parent: GuiObject,
		zIndex: number,
		cam: Camera,
		v: ViewRect,
		clock: number,
		roster: () => ReadonlyArray<{ slot: number; displayName: string }>,
	): void {
		const houses = claimedHouses();
		if (houses.size() === 0 && this.pool.size() === 0) return;
		if (clock - this.rosterAt >= ROSTER_EVERY) {
			this.rosterAt = clock;
			this.bySlot.clear();
			for (const r of roster()) this.bySlot.set(r.slot, r.displayName);
		}
		for (const house of houses) {
			const owner = house.claimOwner;
			if (owner === undefined) continue;
			let name = owner === CLAIM_AWAY ? undefined : this.bySlot.get(owner);
			if (name !== undefined) {
				if (name.size() > MAX_CHARS) name = name.sub(1, MAX_CHARS);
				this.names.set(house.id, name);
			} else {
				name = this.names.get(house.id);
			}
			const inView =
				house.x + house.w > v.minX && house.x < v.maxX && house.y + house.h > v.minY && house.y < v.maxY;
			let tag = this.pool.get(house.id);
			if (name === undefined || name === "" || !inView || (house.roofAlpha ?? 1) < ROOF_SHOWN) {
				if (tag !== undefined) {
					tag.seen = clock;
					tag.hide();
				}
				continue;
			}
			if (tag === undefined) {
				tag = new ClaimTag(parent, zIndex, house.id);
				this.pool.set(house.id, tag);
			}
			tag.update(cam, house, name, clock);
		}
		// a house that went back to the town takes its tag with it
		const gone = this.gone;
		gone.clear();
		for (const [id, tag] of this.pool) if (tag.seen < clock) gone.push(id);
		for (const id of gone) {
			this.pool.get(id)?.destroy();
			this.pool.delete(id);
			this.names.delete(id);
		}
	}

	/** leaving the game screen: every tag off, the pool kept */
	hide(): void {
		for (const [, tag] of this.pool) tag.hide();
	}

	/** a new world: the old town's houses are gone, and so are their tags */
	destroy(): void {
		for (const [, tag] of this.pool) tag.destroy();
		this.pool.clear();
		this.names.clear();
	}

	/** how many tags are pooled (tests) */
	count(): number {
		return this.pool.size();
	}
}
