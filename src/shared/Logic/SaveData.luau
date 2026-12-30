--!strict
--[[
@nome SaveData
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > SaveData
@etapa 7
@depende Config (Item, Progression), Logic.TalentTree, Logic.ItemMath
@testar Testes da CI: salvar, carregar e dados estragados.
@esperado Só entra o que é válido; versão desconhecida não é lida (nem sobrescrita).
]]
local DungeonConfig = require(script.Parent.Parent.Config.DungeonConfig)
local ItemConfig = require(script.Parent.Parent.Config.ItemConfig)
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)
local TalentTree = require(script.Parent.TalentTree)
local ItemMath = require(script.Parent.ItemMath)

export type Quest = { progress: number, claimed: boolean }
export type Item = {
	id: number,
	kind: string,
	slot: string,
	rarity: number,
	level: number,
	plus: number,
	affixes: { { id: string, value: number } },
	enchant: string?,
	starter: boolean?,
}
export type Profile = {
	level: number,
	xp: number,
	gold: number,
	crystals: number,
	inventory: { items: { Item }, equipped: { [string]: number }, nextId: number, fragments: number },
	quests: { [string]: Quest },
	talents: { [string]: number },
	clears: { [string]: number }, -- maior dificuldade vencida em cada mundo (0 a 3)
	best: ItemMath.Choice, -- o que o "Equipar melhor" leva em conta
}

local SaveData = {}

SaveData.VERSION = 1

local function whole(value: any, low: number, high: number, fallback: number): number
	if type(value) ~= "number" or value ~= value or math.abs(value) > 1e12 then
		return fallback
	end
	return math.clamp(math.floor(value), low, high)
end

local function item(raw: any): Item?
	if type(raw) ~= "table" or type(raw.kind) ~= "string" or type(raw.id) ~= "number" then
		return nil
	end
	local kind: string = raw.kind
	local slot = if ItemConfig.Weapons[kind] then "weapon" elseif ItemConfig.Armors[kind] then kind else nil
	if not slot or raw.slot ~= slot then
		return nil
	end
	local affixes: { { id: string, value: number } } = {}
	if type(raw.affixes) == "table" then
		for _, roll in raw.affixes do
			for _, affix in ItemConfig.Affixes do
				if
					type(roll) == "table"
					and roll.id == affix.id
					and type(roll.value) == "number"
					and roll.value == roll.value
					and #affixes < 4
				then
					table.insert(affixes, { id = affix.id, value = math.clamp(roll.value, 0, affix.max) })
				end
			end
		end
	end
	local enchant: string? = nil
	for _, known in ItemConfig.Enchants do
		if raw.enchant == known.id and slot == "weapon" then
			enchant = known.id
		end
	end
	return {
		id = whole(raw.id, 1, 1e9, 1),
		kind = kind,
		slot = slot,
		rarity = whole(raw.rarity, 1, #ItemConfig.Rarities, 1),
		level = whole(raw.level, 1, Progression.MaxLevel, 1),
		plus = whole(raw.plus, 0, ItemConfig.MaxPlus, 0),
		affixes = affixes,
		enchant = enchant,
		starter = if raw.starter == true and kind == "espada" then true else nil,
	}
end

function SaveData.encode(profile: Profile): { [string]: any }
	local items = {}
	for _, entry in profile.inventory.items do
		local copy = table.clone(entry)
		copy.affixes = {}
		for _, roll in entry.affixes do
			table.insert(copy.affixes, { id = roll.id, value = roll.value })
		end
		table.insert(items, copy)
	end
	local quests = {}
	for id, quest in profile.quests do
		quests[id] = { progress = quest.progress, claimed = quest.claimed }
	end
	return {
		version = SaveData.VERSION,
		level = profile.level,
		xp = profile.xp,
		gold = profile.gold,
		crystals = profile.crystals,
		items = items,
		equipped = table.clone(profile.inventory.equipped),
		nextId = profile.inventory.nextId,
		fragments = profile.inventory.fragments,
		quests = quests,
		talents = table.clone(profile.talents),
		clears = table.clone(profile.clears),
		best = ItemMath.choice(profile.best),
	}
end

-- nil quando não dá para confiar no que veio (outra versão ou formato estranho)
function SaveData.decode(raw: any): Profile?
	if type(raw) ~= "table" or raw.version ~= SaveData.VERSION or type(raw.items) ~= "table" then
		return nil
	end
	local items: { Item } = {}
	local byId: { [number]: Item } = {}
	local nextId = 1
	local starter = false
	for _, entry in raw.items do
		local value = item(entry)
		if value and not byId[value.id] and #items < ItemConfig.Capacity then
			byId[value.id] = value
			table.insert(items, value)
			nextId = math.max(nextId, value.id + 1)
			starter = starter or value.starter == true
		end
	end
	local equipped: { [string]: number } = {}
	if type(raw.equipped) == "table" then
		for _, slot in ItemConfig.Slots do
			local found = byId[raw.equipped[slot]]
			if found and found.slot == slot then
				equipped[slot] = found.id
			end
		end
	end
	if not starter or not equipped.weapon then
		local sword: Item? = nil
		for _, value in items do
			if value.starter then
				sword = value
			end
		end
		if not sword then
			local made: Item =
				{ id = nextId, kind = "espada", slot = "weapon", rarity = 1, level = 1, plus = 0, affixes = {}, starter = true }
			nextId += 1
			table.insert(items, made)
			sword = made
		end
		equipped.weapon = equipped.weapon or (sword :: Item).id
	end
	local quests: { [string]: Quest } = {}
	if type(raw.quests) == "table" then
		for _, quest in Progression.Quests do
			local saved = raw.quests[quest.id]
			if type(saved) == "table" then
				quests[quest.id] = { progress = whole(saved.progress, 0, quest.count, 0), claimed = saved.claimed == true }
			end
		end
	end
	local clears: { [string]: number } = {}
	for _, world in DungeonConfig.Worlds do
		local saved = if type(raw.clears) == "table" then raw.clears[world] else nil
		clears[world] = whole(saved, 0, #DungeonConfig.Order, 0)
	end
	-- quem venceu a Mãe-Raiz antes das três dificuldades começa com o Médio aberto
	local root = quests.primeira_raiz
	if root and root.progress >= 1 then
		clears.floresta = math.max(clears.floresta, 1)
	end
	local level = whole(raw.level, 1, Progression.MaxLevel, 1)
	return {
		level = level,
		xp = whole(raw.xp, 0, 1e9, 0),
		gold = whole(raw.gold, 0, 1e9, 0),
		crystals = whole(raw.crystals, 0, 1e9, 0),
		inventory = {
			items = items,
			equipped = equipped,
			nextId = whole(raw.nextId, nextId, 1e9, nextId),
			fragments = whole(raw.fragments, 0, 1e9, 0),
		},
		quests = quests,
		talents = TalentTree.clean(raw.talents, level),
		clears = clears,
		best = ItemMath.choice(raw.best),
	}
end

return SaveData
