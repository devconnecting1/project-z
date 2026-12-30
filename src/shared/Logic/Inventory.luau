--!strict
--[[
@nome Inventory
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Inventory
@etapa 4
@depende Config.ItemConfig, Logic.ItemMath
@testar Equipar, desmontar, aprimorar e encantar pela mochila; testes da CI.
@esperado Nada duplica: item equipado não pode ser desmontado e a mochila tem limite.
]]
local ItemConfig = require(script.Parent.Parent.Config.ItemConfig)
local ItemMath = require(script.Parent.ItemMath)

export type Inventory = {
	items: { ItemMath.Item },
	equipped: { [string]: number },
	nextId: number,
	fragments: number,
}

local Inventory = {}

function Inventory.new(): Inventory
	local starter: ItemMath.Item = {
		id = 1,
		kind = "espada",
		slot = "weapon",
		rarity = 1,
		level = 1,
		plus = 0,
		affixes = {},
		starter = true,
	}
	return { items = { starter }, equipped = { weapon = 1 }, nextId = 2, fragments = 0 }
end

function Inventory.get(bag: Inventory, id: number): (ItemMath.Item?, number)
	for index, item in bag.items do
		if item.id == id then
			return item, index
		end
	end
	return nil, 0
end

function Inventory.isEquipped(bag: Inventory, id: number): boolean
	for _, other in bag.equipped do
		if other == id then
			return true
		end
	end
	return false
end

function Inventory.equipped(bag: Inventory): { ItemMath.Item }
	local list: { ItemMath.Item } = {}
	for _, slot in ItemConfig.Slots do
		local id = bag.equipped[slot]
		if id then
			local item = Inventory.get(bag, id)
			if item then
				table.insert(list, item)
			end
		end
	end
	return list
end

function Inventory.weapon(bag: Inventory): ItemMath.Item
	local item = Inventory.get(bag, bag.equipped.weapon)
	assert(item, "sem arma equipada")
	return item
end

function Inventory.full(bag: Inventory): boolean
	return #bag.items >= ItemConfig.Capacity
end

function Inventory.add(bag: Inventory, item: ItemMath.Item): boolean
	if Inventory.full(bag) then
		return false
	end
	item.id = bag.nextId
	bag.nextId += 1
	table.insert(bag.items, item)
	return true
end

function Inventory.equip(bag: Inventory, id: number): boolean
	local item = Inventory.get(bag, id)
	if not item then
		return false
	end
	bag.equipped[item.slot] = item.id
	return true
end

-- veste, em cada espaço, o que mais tem do atributo escolhido; no empate vale o Poder e, igual, fica o atual
function Inventory.equipBest(bag: Inventory, choice: ItemMath.Choice): number
	local changed = 0
	for _, slot in ItemConfig.Slots do
		local by = if slot == "weapon" then choice.weapon elseif slot == "anel" or slot == "amuleto" then "poder" else choice.armor
		local best = Inventory.get(bag, bag.equipped[slot] or 0)
		local bestScore = if best then ItemMath.score(best, by) else -1
		local bestPower = if best then ItemMath.power(best) else -1
		for _, item in bag.items do
			if item.slot == slot then
				local score, power = ItemMath.score(item, by), ItemMath.power(item)
				if score > bestScore or (score == bestScore and power > bestPower) then
					best, bestScore, bestPower = item, score, power
				end
			end
		end
		if best and best.id ~= bag.equipped[slot] then
			bag.equipped[slot] = best.id
			changed += 1
		end
	end
	return changed
end

-- a arma nunca fica vazia
function Inventory.unequip(bag: Inventory, slot: string): boolean
	if slot == "weapon" or not bag.equipped[slot] then
		return false
	end
	bag.equipped[slot] = nil
	return true
end

function Inventory.dismantle(bag: Inventory, id: number): number?
	local item, index = Inventory.get(bag, id)
	if not item or item.starter or Inventory.isEquipped(bag, id) then
		return nil
	end
	local gained = ItemMath.fragments(item)
	table.remove(bag.items, index)
	bag.fragments += gained
	return gained
end

-- devolve o ouro a cobrar, ou nil e o motivo
function Inventory.upgrade(bag: Inventory, id: number, gold: number): (number?, string?)
	local item = Inventory.get(bag, id)
	if not item then
		return nil, "Item não encontrado"
	end
	if item.plus >= ItemConfig.MaxPlus then
		return nil, "Já está no máximo"
	end
	local cost = ItemMath.upgradeGold(item)
	local fragments = ItemMath.upgradeFragments(item)
	if gold < cost then
		return nil, "Ouro insuficiente"
	end
	if bag.fragments < fragments then
		return nil, "Faltam fragmentos"
	end
	bag.fragments -= fragments
	item.plus += 1
	return cost, nil
end

-- encanta uma arma com um efeito diferente do atual; devolve os cristais a cobrar
function Inventory.enchant(bag: Inventory, id: number, crystals: number, rand: () -> number): (number?, string?)
	local item = Inventory.get(bag, id)
	if not item or item.slot ~= "weapon" then
		return nil, "Só armas recebem encantamento"
	end
	local fragments = ItemMath.enchantFragments(item)
	if crystals < ItemConfig.EnchantCrystals then
		return nil, "Faltam Cristais de Eclipse"
	end
	if bag.fragments < fragments then
		return nil, "Faltam fragmentos"
	end
	local pool: { string } = {}
	for _, enchant in ItemConfig.Enchants do
		if enchant.id ~= item.enchant then
			table.insert(pool, enchant.id)
		end
	end
	item.enchant = pool[math.clamp(math.floor(rand() * #pool) + 1, 1, #pool)]
	bag.fragments -= fragments
	return ItemConfig.EnchantCrystals, nil
end

return Inventory
