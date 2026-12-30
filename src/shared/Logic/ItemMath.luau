--!strict
--[[
@nome ItemMath
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > ItemMath
@etapa 4
@depende Config.ItemConfig, Config.CombatConfig, Config.ProgressionConfig
@testar Equipar itens diferentes e conferir dano, vida e defesa; testes da CI.
@esperado Raridade, nível e aprimoramento aumentam os atributos; um item comum aprimorado continua útil.
]]
local ItemConfig = require(script.Parent.Parent.Config.ItemConfig)
local CombatConfig = require(script.Parent.Parent.Config.CombatConfig)
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)

export type Roll = { id: string, value: number }
export type Item = {
	id: number,
	kind: string,
	slot: string,
	rarity: number,
	level: number,
	plus: number,
	affixes: { Roll },
	enchant: string?,
	starter: boolean?,
}
export type Totals = {
	weaponKind: string,
	weapon: number,
	damage: number,
	damagePct: number,
	hp: number,
	defense: number,
	speed: number,
	crit: number,
	energy: number,
	gold: number,
	lifesteal: number,
	burn: number,
	stun: number,
}

local ItemMath = {}

local function round(value: number, places: number): number
	local scale = 10 ^ places
	return math.floor(value * scale + 0.5) / scale
end

function ItemMath.name(item: Item): string
	if item.starter then
		return ItemConfig.StarterName
	end
	local rarity = ItemConfig.Rarities[item.rarity]
	local weapon = ItemConfig.Weapons[item.kind]
	local armor = ItemConfig.Armors[item.kind]
	local base = if weapon then weapon.name elseif armor then armor.name else item.kind
	return base .. " " .. rarity.suffix
end

local function levelMult(item: Item): number
	return 1 + 0.06 * (item.level - 1)
end

function ItemMath.empty(): Totals
	return {
		weaponKind = "espada",
		weapon = 0,
		damage = 0,
		damagePct = 0,
		hp = 0,
		defense = 0,
		speed = 0,
		crit = 0,
		energy = 0,
		gold = 0,
		lifesteal = 0,
		burn = 0,
		stun = 0,
	}
end

local function addStats(totals: Totals, item: Item)
	local rarity = ItemConfig.Rarities[item.rarity]
	local weapon = ItemConfig.Weapons[item.kind]
	if item.slot == "weapon" and weapon then
		totals.weaponKind = item.kind
		totals.weapon = round(
			Progression.SwordDamage * weapon.damage * rarity.mult * levelMult(item)
				+ Progression.ForgeDamage * item.plus * rarity.mult * weapon.damage,
			1
		)
		totals.crit += weapon.crit
	end
	local armor = ItemConfig.Armors[item.kind]
	if armor then
		local plus = 1 + 0.1 * item.plus
		totals.hp += math.floor(armor.hp * rarity.mult * levelMult(item) * plus + 0.5)
		totals.defense += armor.defense * rarity.mult * (1 + 0.05 * item.plus)
		totals.speed += armor.speed * rarity.mult
		totals.crit += armor.crit * rarity.mult
		totals.damage += round(armor.damage * rarity.mult * levelMult(item) * plus, 1)
		totals.energy += armor.energy * rarity.mult
	end
	for _, roll in item.affixes do
		if roll.id == "dano" then
			totals.damagePct += roll.value
		elseif roll.id == "vida" then
			totals.hp += roll.value
		elseif roll.id == "critico" then
			totals.crit += roll.value
		elseif roll.id == "velocidade" then
			totals.speed += roll.value
		elseif roll.id == "energia" then
			totals.energy += roll.value
		elseif roll.id == "defesa" then
			totals.defense += roll.value
		elseif roll.id == "ouro" then
			totals.gold += roll.value
		elseif roll.id == "vampirismo" then
			totals.lifesteal += roll.value
		end
	end
	for _, enchant in ItemConfig.Enchants do
		if enchant.id == item.enchant then
			totals.burn += enchant.burn
			totals.lifesteal += enchant.lifesteal
			totals.stun += enchant.stun
			totals.gold += enchant.gold
		end
	end
end

-- tetos, para nenhuma soma de bônus quebrar o jogo
function ItemMath.cap(totals: Totals): Totals
	totals.defense = math.min(totals.defense, 0.5)
	totals.speed = math.min(totals.speed, 0.3)
	return totals
end

function ItemMath.totals(items: { Item }): Totals
	local totals = ItemMath.empty()
	for _, item in items do
		addStats(totals, item)
	end
	return ItemMath.cap(totals)
end

export type Line = { label: string, value: number, percent: boolean }

-- os atributos de um item, na ordem em que a tela mostra
function ItemMath.lines(item: Item): { Line }
	local totals = ItemMath.totals({ item })
	local list: { Line } = {}
	local function add(label: string, value: number, percent: boolean)
		if value > 0 then
			table.insert(list, { label = label, value = value, percent = percent })
		end
	end
	add("Dano da arma", totals.weapon, false)
	add("Dano", totals.damage, false)
	add("Dano", totals.damagePct, true)
	add("Vida", totals.hp, false)
	add("Defesa", totals.defense, true)
	add("Crítico", totals.crit, true)
	add("Velocidade", totals.speed, true)
	add("Energia por segundo", totals.energy, true)
	add("Ouro", totals.gold, true)
	add("Roubo de vida", totals.lifesteal, true)
	return list
end

function ItemMath.format(line: Line): string
	local number = if line.percent then math.floor(line.value * 100 + 0.5) .. "%" else tostring(round(line.value, 1))
	return line.label .. " " .. number
end

-- "quanto vale" um item, para mostrar se o outro é melhor
function ItemMath.power(item: Item): number
	local totals = ItemMath.totals({ item })
	local weapon = ItemConfig.Weapons[item.kind]
	local speed = if item.slot == "weapon" and weapon then 1 / weapon.delay else 1
	return math.floor(
		totals.weapon * speed * 10
			+ totals.damage * 10
			+ totals.damagePct * 150
			+ totals.hp
			+ totals.defense * 300
			+ totals.crit * 200
			+ totals.speed * 150
			+ totals.energy * 60
			+ totals.gold * 40
			+ totals.lifesteal * 600
			+ totals.burn * 5
			+ totals.stun * 80
	)
end

-- o que o botão "Equipar melhor" pode levar em conta (anel e amuleto vão sempre por Poder)
ItemMath.Priorities = {
	weapon = { "poder", "dano", "critico" },
	armor = { "poder", "vida", "defesa", "velocidade" },
} :: { [string]: { string } }

export type Choice = { weapon: string, armor: string }

-- a escolha guardada ou a que veio do cliente, sempre válida
function ItemMath.choice(value: any): Choice
	local function pick(group: string): string
		local wanted = if type(value) == "table" then value[group] else nil
		return if table.find(ItemMath.Priorities[group], wanted) then wanted else "poder"
	end
	return { weapon = pick("weapon"), armor = pick("armor") }
end

function ItemMath.score(item: Item, by: string): number
	if by == "poder" then
		return ItemMath.power(item)
	end
	local totals = ItemMath.totals({ item })
	if by == "dano" then
		local weapon = ItemConfig.Weapons[item.kind]
		return (totals.weapon + totals.damage) * (1 + totals.damagePct) / (if weapon then weapon.delay else 1)
	elseif by == "critico" then
		return totals.crit
	elseif by == "vida" then
		return totals.hp
	elseif by == "defesa" then
		return totals.defense
	elseif by == "velocidade" then
		return totals.speed
	end
	return ItemMath.power(item)
end

function ItemMath.fragments(item: Item): number
	return ItemConfig.Rarities[item.rarity].fragments + item.plus
end

function ItemMath.upgradeGold(item: Item): number
	return math.floor(Progression.ForgeBaseCost * (item.plus + 1) ^ 1.5)
end

function ItemMath.upgradeFragments(item: Item): number
	return (item.plus // 2) * item.rarity
end

function ItemMath.enchantFragments(item: Item): number
	return 5 * item.rarity
end

export type Step = { mult: number, range: number, arc: number, delay: number, knockback: number }

-- o golpe `index` do combo com a arma `kind`
function ItemMath.comboStep(kind: string, index: number): Step
	local base = CombatConfig.Combo[index] or CombatConfig.Combo[1]
	local weapon = ItemConfig.Weapons[kind] or ItemConfig.Weapons.espada
	return {
		mult = base.mult,
		range = base.range + weapon.range,
		arc = math.min(360, base.arc * weapon.arc),
		delay = base.delay * weapon.delay,
		knockback = base.knockback * weapon.knockback,
	}
end

return ItemMath
