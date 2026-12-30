--!strict
--[[
@nome ItemRoller
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > ItemRoller
@etapa 4
@depende Config.ItemConfig, Logic.ItemMath
@testar Abrir vários baús; testes da CI.
@esperado Itens aleatórios com raridade pela origem; lendário ou melhor já vem encantado.
]]
local ItemConfig = require(script.Parent.Parent.Config.ItemConfig)
local ItemMath = require(script.Parent.ItemMath)

local ItemRoller = {}

export type Source = "enemy" | "chest" | "miniboss" | "boss"

local function pick(rand: () -> number, count: number): number
	return math.clamp(math.floor(rand() * count) + 1, 1, count)
end

local function rarity(source: Source, difficulty: string, rand: () -> number): number
	local weights = table.clone(ItemConfig.Drops[source].weights)
	if difficulty == "sombrio" then
		for index = 3, #weights do
			weights[index] *= ItemConfig.SombrioBonus
		end
	end
	local total = 0
	for _, weight in weights do
		total += weight
	end
	local at = rand() * total
	for index, weight in weights do
		at -= weight
		if at < 0 then
			return index
		end
	end
	return 1
end

function ItemRoller.drops(source: Source, rand: () -> number): boolean
	return rand() < ItemConfig.Drops[source].chance
end

function ItemRoller.roll(source: Source, difficulty: string, level: number, rand: () -> number): ItemMath.Item
	local grade = rarity(source, difficulty, rand)
	local slot = "weapon"
	local kind: string
	if rand() < 0.4 then
		kind = ItemConfig.WeaponOrder[pick(rand, #ItemConfig.WeaponOrder)]
	else
		kind = ItemConfig.ArmorOrder[pick(rand, #ItemConfig.ArmorOrder)]
		slot = kind
	end
	local affixes: { ItemMath.Roll } = {}
	local pool = table.clone(ItemConfig.Affixes)
	for _ = 1, ItemConfig.Rarities[grade].affixes do
		local affix = table.remove(pool, pick(rand, #pool))
		if affix then
			local value = affix.min + rand() * (affix.max - affix.min)
			value = if affix.percent then math.floor(value * 1000 + 0.5) / 1000 else math.floor(value + 0.5)
			table.insert(affixes, { id = affix.id, value = value })
		end
	end
	local enchant: string? = nil
	if grade >= 5 and slot == "weapon" then
		enchant = ItemConfig.Enchants[pick(rand, #ItemConfig.Enchants)].id
	end
	return {
		id = 0,
		kind = kind,
		slot = slot,
		rarity = grade,
		level = math.clamp(level + (if difficulty == "sombrio" then 2 else 0), 1, 30),
		plus = 0,
		affixes = affixes,
		enchant = enchant,
	}
end

return ItemRoller
