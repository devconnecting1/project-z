--!strict
--[[
@nome HubService
@tipo ModuleScript
@local ServerScriptService > Server > Services > HubService
@etapa 2
@depende PlayerService, InventoryService, EnemyService, Config (Progression, Item), Logic (Inventory, ItemMath, RateLimiter), Net
@testar Falar com o Mestre Bento (afiar) e a Capitã Iara (missões); bater no boneco de treino.
@esperado O painel abre; o ouro é cobrado só se der; a missão paga uma vez.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local Progression = require(Shared.Config.ProgressionConfig)
local RateLimiter = require(Shared.Logic.RateLimiter)
local Inventory = require(Shared.Logic.Inventory)
local ItemMath = require(Shared.Logic.ItemMath)
local ItemConfig = require(Shared.Config.ItemConfig)
local PlayerService = require(script.Parent.PlayerService)
local InventoryService = require(script.Parent.InventoryService)
local EnemyService = require(script.Parent.EnemyService)

type State = PlayerService.State

local HubService = {}

local remotes: Net.Remotes = {}
local forgeAt = Vector3.zero

local function questState(state: State, id: string): PlayerService.QuestState
	local quest = state.quests[id]
	if not quest then
		quest = { progress = 0, claimed = false }
		state.quests[id] = quest
	end
	return quest
end

-- o ferreiro afia a arma equipada
local function sendForge(state: State)
	local item = Inventory.weapon(state.inventory)
	local after = table.clone(item)
	after.plus += 1
	local gain = ItemMath.totals({ after }).weapon - ItemMath.totals({ item }).weapon
	local current = PlayerService.attackPower(state)
	remotes.Panel:FireClient(state.player, {
		panel = "forge",
		name = ItemMath.name(item),
		level = item.plus,
		max = ItemConfig.MaxPlus,
		cost = ItemMath.upgradeGold(item),
		fragments = ItemMath.upgradeFragments(item),
		haveFragments = state.inventory.fragments,
		gold = state.gold,
		damage = math.floor(current + 0.5),
		nextDamage = math.floor(current + gain * (1 + state.gear.damagePct) + 0.5),
	})
end

local function sendQuests(state: State)
	local list = {}
	for _, quest in Progression.Quests do
		local progress = questState(state, quest.id)
		table.insert(list, {
			id = quest.id,
			name = quest.name,
			desc = quest.desc,
			count = quest.count,
			progress = progress.progress,
			claimed = progress.claimed,
			gold = quest.gold,
			xp = quest.xp,
			crystals = quest.crystals,
		})
	end
	remotes.Panel:FireClient(state.player, { panel = "quests", quests = list })
end

function HubService.forge(state: State)
	local position = PlayerService.position(state)
	if state.zone ~= "hub" or not position or (position - forgeAt).Magnitude > 18 then
		return
	end
	InventoryService.upgrade(state, state.inventory.equipped.weapon)
	sendForge(state)
end

function HubService.claim(state: State, id: string)
	if state.zone ~= "hub" then
		return
	end
	for _, quest in Progression.Quests do
		if quest.id == id then
			local progress = questState(state, id)
			if progress.claimed or progress.progress < quest.count then
				return
			end
			progress.claimed = true
			PlayerService.reward(state, quest.gold, quest.xp, quest.crystals)
			PlayerService.notify(state, "Recompensa da missão recebida", "toast", 2.5)
			sendQuests(state)
			return
		end
	end
end

function HubService.init(
	serverRemotes: Net.Remotes,
	hub: { forge: Vector3, forgePrompt: ProximityPrompt, questPrompt: ProximityPrompt, dummies: { Vector3 } }
)
	remotes = serverRemotes
	forgeAt = hub.forge
	hub.forgePrompt.Triggered:Connect(function(player: Player)
		local state = PlayerService.get(player)
		if state and state.zone == "hub" then
			sendForge(state)
		end
	end)
	hub.questPrompt.Triggered:Connect(function(player: Player)
		local state = PlayerService.get(player)
		if state and state.zone == "hub" then
			sendQuests(state)
		end
	end)
	for _, at in hub.dummies do
		EnemyService.spawn("espantalho", at, "hub", "treino")
	end
	EnemyService.Died:Connect(function(enemy: EnemyService.Enemy)
		for _, state in PlayerService.members(enemy.zone) do
			for _, quest in Progression.Quests do
				local progress = questState(state, quest.id)
				if quest.target == enemy.kind and not progress.claimed and progress.progress < quest.count then
					progress.progress += 1
					if progress.progress == quest.count then
						PlayerService.notify(state, "Missão concluída: fale com a Capitã Iara", "toast", 4)
					end
				end
			end
		end
	end)
	local limiter = RateLimiter.new(5, 10, os.clock)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if kind ~= "forge" and kind ~= "quest" then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) then
			return
		end
		if kind == "forge" then
			HubService.forge(state)
		elseif kind == "quest" and type(value) == "string" then
			HubService.claim(state, value)
		end
	end)
end

return HubService
