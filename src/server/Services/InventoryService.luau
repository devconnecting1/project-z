--!strict
--[[
@nome InventoryService
@tipo ModuleScript
@local ServerScriptService > Server > Services > InventoryService
@etapa 4
@depende Shared (Net, Config.ItemConfig, Logic), Services.PlayerService
@testar Matar o minichefe ou abrir um baú, abrir a mochila (Tab), equipar, desmontar e aprimorar na vila.
@esperado O servidor decide o que cai e o que muda; a arma na mão troca quando equipada.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local ItemConfig = require(Shared.Config.ItemConfig)
local Inventory = require(Shared.Logic.Inventory)
local ItemMath = require(Shared.Logic.ItemMath)
local ItemRoller = require(Shared.Logic.ItemRoller)
local RateLimiter = require(Shared.Logic.RateLimiter)
local PlayerService = require(script.Parent.PlayerService)

type State = PlayerService.State

local InventoryService = {}

local remotes: Net.Remotes = {}
local random = Random.new()

local function rand(): number
	return random:NextNumber()
end

function InventoryService.snapshot(state: State)
	remotes.Panel:FireClient(state.player, {
		panel = "bag",
		items = state.inventory.items,
		best = state.best,
		equipped = state.inventory.equipped,
		fragments = state.inventory.fragments,
		gold = state.gold,
		crystals = state.crystals,
		hub = state.zone == "hub",
	})
end

-- um item novo para este jogador (cada um recebe o seu)
function InventoryService.give(state: State, item: ItemMath.Item)
	local rarity = ItemConfig.Rarities[item.rarity]
	local name = ItemMath.name(item)
	if Inventory.add(state.inventory, item) then
		PlayerService.notify(state, rarity.name .. ": " .. name, "toast", 3.5, rarity.color)
	else
		local gained = ItemMath.fragments(item)
		state.inventory.fragments += gained
		PlayerService.notify(state, "Mochila cheia: " .. name .. " virou " .. gained .. " fragmentos", "toast", 3.5)
	end
end

function InventoryService.loot(state: State, source: string, difficulty: string)
	if ItemRoller.drops(source, rand) then
		InventoryService.give(state, ItemRoller.roll(source, difficulty, state.level, rand))
	end
end

local function upgrade(state: State, id: number)
	local cost, reason = Inventory.upgrade(state.inventory, id, state.gold)
	if not cost then
		PlayerService.notify(state, reason or "", "toast", 2)
		return
	end
	state.gold -= cost
	local item = Inventory.get(state.inventory, id)
	if item then
		PlayerService.fx(state.zone, { type = "forge", userId = state.player.UserId })
		PlayerService.notify(state, ItemMath.name(item) .. " +" .. item.plus, "toast", 2)
	end
end

-- usado também pelo ferreiro
function InventoryService.upgrade(state: State, id: number)
	upgrade(state, id)
	PlayerService.refreshGear(state)
end

local function act(state: State, kind: string, value: any)
	local bag = state.inventory
	local inHub = state.zone == "hub"
	if kind == "equip" and type(value) == "number" then
		Inventory.equip(bag, value)
	elseif kind == "best" then
		state.best = ItemMath.choice(value)
		local changed = Inventory.equipBest(bag, state.best)
		local text = if changed == 0
			then "Você já está com o melhor"
			elseif changed == 1 then "1 item melhor equipado"
			else changed .. " itens melhores equipados"
		PlayerService.notify(state, text, "toast", 2)
	elseif kind == "unequip" and type(value) == "string" then
		Inventory.unequip(bag, value)
	elseif kind == "dismantle" and type(value) == "number" then
		local gained = Inventory.dismantle(bag, value)
		if gained then
			PlayerService.notify(state, "+" .. gained .. " fragmentos", "toast", 2)
		end
	elseif kind == "upgrade" and type(value) == "number" and inHub then
		upgrade(state, value)
	elseif kind == "enchant" and type(value) == "number" and inHub then
		local cost, reason = Inventory.enchant(bag, value, state.crystals, rand)
		if cost then
			state.crystals -= cost
			PlayerService.fx(state.zone, { type = "forge", userId = state.player.UserId })
		else
			PlayerService.notify(state, reason or "", "toast", 2)
		end
	end
end

local ACTIONS: { [string]: boolean } =
	{ bag = true, best = true, equip = true, unequip = true, dismantle = true, upgrade = true, enchant = true }

function InventoryService.init(serverRemotes: Net.Remotes)
	remotes = serverRemotes
	local limiter = RateLimiter.new(8, 20, os.clock)
	PlayerService.Removing:Connect(function(state)
		limiter:forget(state.player)
	end)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if type(kind) ~= "string" or not ACTIONS[kind] then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) or state.downed then
			return
		end
		if kind ~= "bag" then
			act(state, kind, value)
			PlayerService.refreshGear(state)
		end
		InventoryService.snapshot(state)
	end)
end

return InventoryService
