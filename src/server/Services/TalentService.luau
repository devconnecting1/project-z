--!strict
--[[
@nome TalentService
@tipo ModuleScript
@local ServerScriptService > Server > Services > TalentService
@etapa 4
@depende Shared (Net, Config.TalentConfig, Logic), Services.PlayerService
@testar Abrir o personagem, "Talentos", comprar; na vila, "Refazer" devolve os pontos por ouro.
@esperado O servidor confere pontos, exigências e ouro; os atributos mudam na hora.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local TalentTree = require(Shared.Logic.TalentTree)
local RateLimiter = require(Shared.Logic.RateLimiter)
local PlayerService = require(script.Parent.PlayerService)

type State = PlayerService.State

local TalentService = {}

local remotes: Net.Remotes = {}

function TalentService.snapshot(state: State)
	remotes.Panel:FireClient(state.player, {
		panel = "talents",
		talents = state.talents,
		points = TalentTree.available(state.talents, state.level),
		gold = state.gold,
		respecCost = TalentTree.respecCost(state.talents),
		hub = state.zone == "hub",
	})
end

local function buy(state: State, id: string)
	local ok, reason = TalentTree.buy(state.talents, state.level, id)
	if not ok then
		PlayerService.notify(state, reason or "", "toast", 2)
	end
end

local function respec(state: State)
	local cost = TalentTree.respecCost(state.talents)
	if state.zone ~= "hub" or cost == 0 then
		return
	end
	if state.gold < cost then
		PlayerService.notify(state, "Faltam " .. (cost - state.gold) .. " de ouro", "toast", 2)
		return
	end
	state.gold -= cost
	state.talents = {}
end

function TalentService.init(serverRemotes: Net.Remotes)
	remotes = serverRemotes
	local limiter = RateLimiter.new(8, 16, os.clock)
	PlayerService.Removing:Connect(function(state)
		limiter:forget(state.player)
	end)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if kind ~= "talents" and kind ~= "talent" and kind ~= "respec" then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) or state.downed then
			return
		end
		if kind == "talent" and type(value) == "string" then
			buy(state, value)
			PlayerService.refreshGear(state)
		elseif kind == "respec" then
			respec(state)
			PlayerService.refreshGear(state)
		end
		TalentService.snapshot(state)
	end)
end

return TalentService
