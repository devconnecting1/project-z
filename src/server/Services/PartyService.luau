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
