/*
 * The hand-over from the first screen to the title screen (DESIGN_RULES UI-17).
 *
 * src/first/boot.client.ts draws "BootScreen" from ReplicatedFirst the moment the client starts, and hides the chat
 * window and bar. When the title screen (client/ui/logo.ts showLogo) is up over it, `takeBootScreen` takes it away --
 * and keeps a COPY for TeleportService: a trip to another server of the game (a Room's town, a server picked in
 * Servers, a town restarted) then shows the same screen all the way, instead of Roblox's plain "Loading", and the new
 * server's ReplicatedFirst picks it up as it arrives. `showChat` gives the chat back when the title screen closes.
 *
 * Nothing here yields; every engine call is guarded (TeleportService does not run in Studio).
 */

const Players = game.GetService("Players");
const TeleportService = game.GetService("TeleportService");
const TextChatService = game.GetService("TextChatService");

/** the name src/first/boot.client.ts gives its screen */
export const BOOT_SCREEN = "BootScreen";

/**
 * The first screen goes; its copy, with `travelText` in place of "LOADING", is what a trip to another server shows.
 * Answers whether there was a first screen to take (none in a test, or in Studio before ReplicatedFirst runs).
 */
export function takeBootScreen(travelText: string): boolean {
	const gui = Players.LocalPlayer?.FindFirstChildOfClass("PlayerGui");
	const boot = gui?.FindFirstChild(BOOT_SCREEN);
	if (boot === undefined || !boot.IsA("ScreenGui")) return false;
	const copy = boot.Clone();
	const line = copy.FindFirstChild("Back")?.FindFirstChild("Loading");
	if (line !== undefined && line.IsA("TextLabel")) line.Text = travelText;
	pcall(() => TeleportService.SetTeleportGui(copy));
	boot.Destroy();
	return true;
}

/** the chat window and bar back (the bar then follows the phase, client/chatInput.ts) */
export function showChat(): void {
	pcall(() => {
		const window = TextChatService.FindFirstChildOfClass("ChatWindowConfiguration");
		if (window !== undefined) window.Enabled = true;
	});
}
