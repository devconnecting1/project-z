# Etapa 5: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Logic > Party
2. ServerScriptService > Server > Services > PartyService

---

## Party

1. **Nome:** Party
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > Party
4. **Código completo** (`src/shared/Logic/Party.luau`):

```lua
--!strict
--[[
@nome Party
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Party
@etapa 5
@depende (nada)
@testar Testes da CI: convites, prazo, grupo cheio, saída do líder.
@esperado Ninguém entra sem convite válido; o grupo nunca passa do limite; grupo de um se desfaz.
]]
export type Group = { leader: number, members: { number } }
export type Book = {
	max: number,
	ttl: number,
	groups: { [number]: Group }, -- jogador -> grupo dele
	invites: { [number]: { [number]: number } }, -- convidado -> quem chamou -> até quando
}

local Party = {}

function Party.new(max: number, ttl: number): Book
	return { max = max, ttl = ttl, groups = {}, invites = {} }
end

function Party.members(book: Book, id: number): { number }
	local group = book.groups[id]
	return if group then table.clone(group.members) else { id }
end

function Party.leader(book: Book, id: number): number?
	local group = book.groups[id]
	return if group then group.leader else nil
end

-- só quem lidera (ou ainda não tem grupo) chama; só quem está livre é chamado
function Party.canInvite(book: Book, from: number, to: number): (boolean, string?)
	if from == to then
		return false, "Você já está no seu grupo"
	end
	local group = book.groups[from]
	if group and group.leader ~= from then
		return false, "Só o líder chama para o grupo"
	end
	if group and #group.members >= book.max then
		return false, "O grupo está cheio"
	end
	if book.groups[to] then
		return false, "Esse jogador já está em um grupo"
	end
	return true, nil
end

function Party.invite(book: Book, from: number, to: number, now: number): (boolean, string?)
	local ok, reason = Party.canInvite(book, from, to)
	if not ok then
		return false, reason
	end
	local pending = book.invites[to] or {}
	book.invites[to] = pending
	if pending[from] and pending[from] > now then
		return false, "Convite já enviado"
	end
	pending[from] = now + book.ttl
	return true, nil
end

function Party.decline(book: Book, to: number, from: number)
	local pending = book.invites[to]
	if pending then
		pending[from] = nil
	end
end

function Party.accept(book: Book, to: number, from: number, now: number): (boolean, string?)
	local pending = book.invites[to]
	local expires = pending and pending[from]
	Party.decline(book, to, from)
	if not expires or expires < now then
		return false, "O convite venceu"
	end
	local ok, reason = Party.canInvite(book, from, to)
	if not ok then
		return false, reason
	end
	local group = book.groups[from]
	if not group then
		group = { leader = from, members = { from } }
		book.groups[from] = group
	end
	local joined = group :: Group
	table.insert(joined.members, to)
	book.groups[to] = joined
	book.invites[to] = nil
	return true, nil
end

-- devolve todos cujo grupo mudou (inclusive quem saiu)
function Party.leave(book: Book, id: number): { number }
	local group = book.groups[id]
	if not group then
		return {}
	end
	local changed = table.clone(group.members)
	table.remove(group.members, table.find(group.members, id) :: number)
	book.groups[id] = nil
	if #group.members < 2 then
		for _, other in group.members do
			book.groups[other] = nil
		end
	elseif group.leader == id then
		group.leader = group.members[1]
	end
	return changed
end

-- o jogador saiu do jogo: sai do grupo e some dos convites
function Party.forget(book: Book, id: number): { number }
	book.invites[id] = nil
	for _, pending in book.invites do
		pending[id] = nil
	end
	return Party.leave(book, id)
end

return Party
```

5. **Dependências:** (nada)
6. **Como testar:** Testes da CI: convites, prazo, grupo cheio, saída do líder.
7. **Resultado esperado:** Ninguém entra sem convite válido; o grupo nunca passa do limite; grupo de um se desfaz.

---

## PartyService

1. **Nome:** PartyService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > PartyService
4. **Código completo** (`src/server/Services/PartyService.luau`):

```lua
--!strict
--[[
@nome PartyService
@tipo ModuleScript
@local ServerScriptService > Server > Services > PartyService
@etapa 5
@depende Shared (Net, Config.DungeonConfig, Logic.Party), Services.PlayerService
@testar Com dois jogadores: personagem, "Grupo", "Convidar"; o outro aceita; o líder entra no portal.
@esperado Os dois vão juntos, cada um vê a vida do outro; sair do grupo desfaz a ligação.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local DungeonConfig = require(Shared.Config.DungeonConfig)
local Party = require(Shared.Logic.Party)
local RateLimiter = require(Shared.Logic.RateLimiter)
local PlayerService = require(script.Parent.PlayerService)

type State = PlayerService.State

local INVITE_SECONDS = 20

local PartyService = {}

local remotes: Net.Remotes = {}
local book = Party.new(DungeonConfig.MaxParty, INVITE_SECONDS)

local function byId(userId: number): State?
	for player, state in PlayerService.states do
		if player.UserId == userId then
			return state
		end
	end
	return nil
end

-- quem vai junto quando este jogador entra no portal (ele primeiro)
function PartyService.following(state: State): { State }
	local list: { State } = { state }
	local id = state.player.UserId
	if Party.leader(book, id) ~= id then
		return list
	end
	for _, other in Party.members(book, id) do
		local member = byId(other)
		if member and member ~= state and member.zone == "hub" and not member.downed then
			table.insert(list, member)
		end
	end
	return list
end

-- o mesmo número para todos do grupo (ou o do próprio jogador, se está sozinho)
function PartyService.key(state: State): number
	local id = state.player.UserId
	return Party.leader(book, id) or id
end

function PartyService.snapshot(state: State)
	local id = state.player.UserId
	local leader = Party.leader(book, id)
	local members = {}
	local inGroup: { [number]: boolean } = {}
	if leader then
		for _, other in Party.members(book, id) do
			local member = byId(other)
			if member then
				inGroup[other] = true
				table.insert(members, { userId = other, name = member.player.DisplayName, leader = other == leader })
			end
		end
	end
	local others = {}
	for player, other in PlayerService.states do
		if player.UserId ~= id and not inGroup[player.UserId] and other.zone == "hub" then
			local free = Party.leader(book, player.UserId) == nil
			table.insert(others, { userId = player.UserId, name = player.DisplayName, free = free })
		end
	end
	table.sort(others, function(a, b)
		return a.userId < b.userId
	end)
	remotes.Panel:FireClient(state.player, {
		panel = "party",
		members = members,
		others = others,
		canInvite = leader == nil or leader == id,
	})
end

-- grava quem é do grupo (a tela lê o atributo) e atualiza quem está com o painel aberto
local function publish(ids: { number })
	for _, id in ids do
		local state = byId(id)
		if state then
			state.player:SetAttribute("Party", Party.leader(book, id) or 0)
			PartyService.snapshot(state)
		end
	end
end

function PartyService.invite(state: State, targetId: number)
	local target = byId(targetId)
	if not target or target.zone ~= "hub" then
		PlayerService.notify(state, "Esse jogador não está na vila", "toast", 2)
		return
	end
	local ok, reason = Party.invite(book, state.player.UserId, targetId, PlayerService.now())
	if not ok then
		PlayerService.notify(state, reason or "", "toast", 2)
		return
	end
	remotes.Panel:FireClient(target.player, {
		panel = "invite",
		from = state.player.UserId,
		name = state.player.DisplayName,
		seconds = INVITE_SECONDS,
	})
	PlayerService.notify(state, "Convite enviado para " .. target.player.DisplayName, "toast", 2)
end

function PartyService.accept(state: State, fromId: number)
	local ok, reason = Party.accept(book, state.player.UserId, fromId, PlayerService.now())
	if not ok then
		PlayerService.notify(state, reason or "", "toast", 2)
		return
	end
	for _, id in Party.members(book, fromId) do
		local member = byId(id)
		if member then
			PlayerService.notify(member, state.player.DisplayName .. " entrou no grupo", "toast", 3)
		end
	end
	publish(Party.members(book, fromId))
end

function PartyService.leave(state: State)
	publish(Party.leave(book, state.player.UserId))
end

local ACTIONS: { [string]: boolean } = { party = true, invite = true, accept = true, decline = true, leaveParty = true }

function PartyService.init(serverRemotes: Net.Remotes)
	remotes = serverRemotes
	local limiter = RateLimiter.new(4, 10, os.clock)
	PlayerService.Removing:Connect(function(state: State)
		limiter:forget(state.player)
		publish(Party.forget(book, state.player.UserId))
	end)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if type(kind) ~= "string" or not ACTIONS[kind] then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) then
			return
		end
		if kind == "party" then
			PartyService.snapshot(state)
		elseif kind == "leaveParty" then
			PartyService.leave(state)
		elseif type(value) == "number" then
			if kind == "invite" then
				PartyService.invite(state, value)
			elseif kind == "accept" then
				PartyService.accept(state, value)
			else
				Party.decline(book, player.UserId, value)
			end
		end
	end)
end

return PartyService
```

5. **Dependências:** Shared (Net, Config.DungeonConfig, Logic.Party), Services.PlayerService
6. **Como testar:** Com dois jogadores: personagem, "Grupo", "Convidar"; o outro aceita; o líder entra no portal.
7. **Resultado esperado:** Os dois vão juntos, cada um vê a vida do outro; sair do grupo desfaz a ligação.
