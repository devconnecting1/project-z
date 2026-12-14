import { NET_FOLDER } from "shared/net/net";
import { REMOTE_ROOMS, RoomsRequest, RoomNotice, readRoomsNotice } from "shared/rooms/roomWire";

const ReplicatedStorage = game.GetService("ReplicatedStorage");
let remote: RemoteEvent | undefined;

function roomsRemote(): RemoteEvent | undefined {
	if (remote !== undefined && remote.Parent !== undefined) return remote;
	const [folderOk, folder] = pcall(() => ReplicatedStorage.WaitForChild(NET_FOLDER, 20));
	if (!folderOk || folder === undefined) return undefined;
	const [eventOk, event] = pcall(() => folder.WaitForChild(REMOTE_ROOMS, 20));
	if (!eventOk || event === undefined || !event.IsA("RemoteEvent")) return undefined;
	remote = event as RemoteEvent;
	return remote;
}

/** Sends a typed, non-authoritative request; the server validates every field and current room state. */
export function sendRoomsRequest(request: RoomsRequest): boolean {
	const event = roomsRemote();
	if (event === undefined) return false;
	const [ok] = pcall(() => event.FireServer(request));
	return ok;
}

/** Subscribes to strictly decoded server notices. The unsubscribe is safe to call more than once. */
export function onRoomsNotice(listener: (notice: RoomNotice) => void): () => void {
	const event = roomsRemote();
	if (event === undefined) return () => {};
	const connection = event.OnClientEvent.Connect((raw: unknown) => {
		const notice = readRoomsNotice(raw);
		if (notice !== undefined) listener(notice);
	});
	let active = true;
	return () => {
		if (!active) return;
		active = false;
		connection.Disconnect();
	};
}
