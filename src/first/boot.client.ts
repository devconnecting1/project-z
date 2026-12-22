/*
 * The first screen a player sees of Last Town (DESIGN_RULES UI-17, the owner, 2026-12-22: "fazer o Loading ao entrar no
 * jogo ser melhor"). A LocalScript in ReplicatedFirst: the engine runs it before anything else of the game has reached
 * the client, so it can take the screen from Roblox's own "Loading" at once (RemoveDefaultLoadingScreen) and hold it
 * until the client's title screen (client/ui/logo.ts showLogo) is drawn over it and takes it away
 * (client/boot/bootScreen.ts `takeBootScreen`).
 *
 * It imports NOTHING: the shared modules, the theme and the roblox-ts runtime are not on the client yet when it runs. So
 * its colours are the theme's tokens written out (THEME.background, GAME.brand, THEME.foreground, THEME.mutedForeground,
 * THEME.secondary, THEME.primary) and its font is the theme's sans family; `npm run test:lobby` holds them equal to
 * client/ui/themeTokens.ts, so a theme change that forgets this file fails the build.
 *
 * What it draws: the game's name (LAST in the brand colour, no outline: UI-04), "Zombie Survival" under it, and a bar of
 * ten blocks lit one after the other (nothing is known of the load yet, so it says "working", never a fake percentage),
 * with "Loading" under it. A survivor arriving from another server of the game (a Room's town, a server they joined)
 * already has this screen: the client hands it to TeleportService before the trip, and here it is picked up as it
 * arrives (GetArrivingTeleportGui), so the screen never goes back to Roblox's in between.
 *
 * The chat window and its bar stay hidden while it shows: nobody can be heard from a loading screen (MP-18), and the
 * window covered a quarter of the phone's screen (the owner's screenshot). showLogo gives them back when it closes.
 */

const ReplicatedFirst = game.GetService("ReplicatedFirst");
const Players = game.GetService("Players");
const TeleportService = game.GetService("TeleportService");
const TextChatService = game.GetService("TextChatService");

/** GAME.nightSky (the loading screen's sky), GAME.brand (destructive), THEME.foreground, THEME.mutedForeground, THEME.secondary, THEME.primary */
const NIGHT_SKY = Color3.fromRGB(15, 23, 38);
const BRAND = Color3.fromRGB(239, 68, 68);
const FOREGROUND = Color3.fromRGB(250, 250, 250);
const MUTED = Color3.fromRGB(156, 156, 156);
const BLOCK_OFF = Color3.fromRGB(114, 114, 114);
const BLOCK_ON = Color3.fromRGB(89, 115, 136);
/** the theme's sans family (themeTokens.ts FONT_FAMILIES.sans) */
const FAMILY = "rbxasset://fonts/families/Roboto.json";

const NAME = "BootScreen";
const BLOCKS = 10;
/** seconds between two lit blocks */
const STEP_S = 0.12;

function label(parent: Instance, name: string, text: string, y: number, h: number, color: Color3, bold: boolean): void {
	const l = new Instance("TextLabel");
	l.Name = name;
	l.BackgroundTransparency = 1;
	l.AnchorPoint = new Vector2(0.5, 0.5);
	l.Position = UDim2.fromScale(0.5, y);
	l.Size = UDim2.fromScale(0.9, h);
	l.FontFace = new Font(FAMILY, bold ? Enum.FontWeight.ExtraBold : Enum.FontWeight.Bold);
	l.RichText = true;
	l.Text = text;
	l.TextColor3 = color;
	l.TextScaled = true;
	l.ZIndex = 2;
	l.Parent = parent;
}

function build(): ScreenGui {
	const screen = new Instance("ScreenGui");
	screen.IgnoreGuiInset = true;
	screen.ScreenInsets = Enum.ScreenInsets.None;
	screen.ResetOnSpawn = false;
	screen.DisplayOrder = 1000;
	const back = new Instance("Frame");
	back.Name = "Back";
	back.BackgroundColor3 = NIGHT_SKY;
	back.BorderSizePixel = 0;
	back.Size = UDim2.fromScale(1, 1);
	back.Parent = screen;
	const brand = `rgb(${math.floor(BRAND.R * 255 + 0.5)},${math.floor(BRAND.G * 255 + 0.5)},${math.floor(BRAND.B * 255 + 0.5)})`;
	label(back, "Name", `<font color="${brand}">LAST</font> TOWN`, 0.36, 0.13, FOREGROUND, true);
	label(back, "Sub", "ZOMBIE SURVIVAL", 0.47, 0.05, MUTED, false);
	// the bar: ten square blocks in a row, a gap of half a block between them
	const bar = new Instance("Frame");
	bar.Name = "Bar";
	bar.BackgroundTransparency = 1;
	bar.AnchorPoint = new Vector2(0.5, 0.5);
	bar.Position = UDim2.fromScale(0.5, 0.6);
	bar.Size = UDim2.fromScale(0.36, 0.035);
	bar.Parent = back;
	const share = 1 / (BLOCKS + (BLOCKS - 1) * 0.5);
	for (let i = 0; i < BLOCKS; i++) {
		const b = new Instance("Frame");
		b.Name = `Block${i}`;
		b.BorderSizePixel = 0;
		b.BackgroundColor3 = BLOCK_OFF;
		b.Position = UDim2.fromScale(i * share * 1.5, 0);
		b.Size = UDim2.fromScale(share, 1);
		b.ZIndex = 2;
		b.Parent = bar;
	}
	label(back, "Loading", "LOADING", 0.67, 0.04, MUTED, false);
	return screen;
}

/** the chat window and bar off while the screen shows (the engine creates their configurations a moment after start) */
function chatHidden(tries: number): void {
	const window = TextChatService.FindFirstChildOfClass("ChatWindowConfiguration");
	const bar = TextChatService.FindFirstChildOfClass("ChatInputBarConfiguration");
	if (window !== undefined) window.Enabled = false;
	if (bar !== undefined) bar.Enabled = false;
	if ((window === undefined || bar === undefined) && tries > 1) task.delay(0.25, () => chatHidden(tries - 1));
}

const player = Players.LocalPlayer;
const playerGui = player.WaitForChild("PlayerGui");
let screen: ScreenGui | undefined;
const [okArrive, arriving] = pcall(() => TeleportService.GetArrivingTeleportGui());
if (okArrive && arriving !== undefined && arriving.IsA("ScreenGui")) screen = arriving;
if (screen === undefined) screen = build();
screen.Name = NAME;
screen.Parent = playerGui;
pcall(() => ReplicatedFirst.RemoveDefaultLoadingScreen());
pcall(() => chatHidden(20));

// the blocks light one after the other, round and round, until the title screen takes this one away
let lit = 0;
while (screen.Parent !== undefined) {
	const bar = screen.FindFirstChild("Back")?.FindFirstChild("Bar");
	if (bar === undefined) break;
	for (let i = 0; i < BLOCKS; i++) {
		const b = bar.FindFirstChild(`Block${i}`);
		if (b !== undefined && b.IsA("Frame")) b.BackgroundColor3 = i <= lit ? BLOCK_ON : BLOCK_OFF;
	}
	lit = (lit + 1) % (BLOCKS + 1);
	task.wait(STEP_S);
}
