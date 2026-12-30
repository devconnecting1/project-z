# Etapa 4: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Config > ItemConfig
2. ReplicatedStorage > Shared > Logic > Inventory
3. ReplicatedStorage > Shared > Logic > ItemMath
4. ReplicatedStorage > Shared > Logic > ItemRoller
5. ServerScriptService > Server > Services > InventoryService

---

## ItemConfig

1. **Nome:** ItemConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > ItemConfig
4. **Código completo** (`src/shared/Config/ItemConfig.luau`):

```lua
--!strict
--[[
@nome ItemConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > ItemConfig
@etapa 4
@depende (nada)
@testar Abrir a mochila depois de derrotar um chefe e comparar os itens.
@esperado Armas, armaduras, raridades, bônus e encantamentos usam exatamente estes números.
]]
export type Rarity = { id: string, name: string, suffix: string, color: Color3, mult: number, affixes: number, fragments: number }
export type Weapon = {
	name: string,
	damage: number,
	delay: number,
	range: number,
	arc: number,
	knockback: number,
	crit: number,
	ranged: boolean,
	length: number,
	width: number,
}
export type Armor = {
	name: string,
	hp: number,
	defense: number,
	speed: number,
	crit: number,
	damage: number,
	energy: number,
}
export type Affix = { id: string, name: string, min: number, max: number, percent: boolean }
export type Enchant = { id: string, name: string, desc: string, burn: number, lifesteal: number, stun: number, gold: number }
export type Drop = { chance: number, weights: { number } }

local rgb = Color3.fromRGB

local rarities: { Rarity } = {
	{ id = "comum", name = "Comum", suffix = "de Ferro", color = rgb(196, 190, 200), mult = 1.0, affixes = 0, fragments = 1 },
	{ id = "incomum", name = "Incomum", suffix = "de Aço", color = rgb(114, 204, 116), mult = 1.15, affixes = 1, fragments = 2 },
	{ id = "raro", name = "Raro", suffix = "do Vigia", color = rgb(92, 164, 255), mult = 1.32, affixes = 2, fragments = 4 },
	{ id = "epico", name = "Épico", suffix = "de Rubi", color = rgb(182, 116, 255), mult = 1.52, affixes = 2, fragments = 8 },
	{
		id = "lendario",
		name = "Lendário",
		suffix = "da Aurora",
		color = rgb(255, 174, 66),
		mult = 1.75,
		affixes = 3,
		fragments = 16,
	},
	{ id = "mitico", name = "Mítico", suffix = "do Abismo", color = rgb(242, 82, 102), mult = 2.0, affixes = 3, fragments = 30 },
	{
		id = "celestial",
		name = "Celestial",
		suffix = "do Eclipse",
		color = rgb(132, 238, 255),
		mult = 2.3,
		affixes = 4,
		fragments = 60,
	},
}

local function weapon(name: string, damage: number, delay: number, range: number, arc: number, knockback: number): Weapon
	return {
		name = name,
		damage = damage,
		delay = delay,
		range = range,
		arc = arc,
		knockback = knockback,
		crit = 0,
		ranged = false,
		length = 0,
		width = 0,
	}
end

local function ranged(name: string, damage: number, delay: number, length: number, width: number): Weapon
	local value = weapon(name, damage, delay, 0, 1, 0.5)
	value.ranged = true
	value.length = length
	value.width = width
	return value
end

-- multiplicadores sobre o combo de CombatConfig; `range` soma ao alcance
local weapons: { [string]: Weapon } = {
	espada = weapon("Espada", 1.0, 1.0, 0, 1.0, 1.0),
	espadao = weapon("Espadão", 1.45, 1.45, 1.8, 1.3, 1.8),
	adaga = weapon("Adaga", 0.66, 0.6, -1.5, 0.8, 0.4),
	lanca = weapon("Lança", 1.05, 1.1, 4.0, 0.42, 1.2),
	machado = weapon("Machado", 1.28, 1.28, 0, 1.15, 1.5),
	arco = ranged("Arco", 0.85, 1.2, 38, 3),
	cajado = ranged("Cajado", 0.98, 1.4, 30, 5.5),
	manopla = weapon("Manopla", 0.74, 0.68, -1.4, 1.1, 1.3),
}
weapons.adaga.crit = 0.08

local function armor(name: string, hp: number, defense: number, speed: number, crit: number, damage: number): Armor
	return { name = name, hp = hp, defense = defense, speed = speed, crit = crit, damage = damage, energy = 0 }
end

local armors: { [string]: Armor } = {
	capacete = armor("Elmo", 10, 0.02, 0, 0, 0),
	peitoral = armor("Peitoral", 22, 0.045, 0, 0, 0),
	calcas = armor("Calças", 14, 0.03, 0, 0, 0),
	botas = armor("Botas", 6, 0.015, 0.04, 0, 0),
	anel = armor("Anel", 0, 0, 0, 0.03, 1.5),
	amuleto = armor("Amuleto", 8, 0, 0, 0, 1.5),
}
armors.amuleto.energy = 0.08

local affixes: { Affix } = {
	{ id = "dano", name = "Dano", min = 0.03, max = 0.08, percent = true },
	{ id = "vida", name = "Vida", min = 6, max = 18, percent = false },
	{ id = "critico", name = "Crítico", min = 0.02, max = 0.05, percent = true },
	{ id = "velocidade", name = "Velocidade", min = 0.02, max = 0.05, percent = true },
	{ id = "energia", name = "Energia por segundo", min = 0.06, max = 0.14, percent = true },
	{ id = "defesa", name = "Defesa", min = 0.015, max = 0.04, percent = true },
	{ id = "ouro", name = "Ouro encontrado", min = 0.05, max = 0.12, percent = true },
	{ id = "vampirismo", name = "Roubo de vida", min = 0.01, max = 0.025, percent = true },
}

local enchants: { Enchant } = {
	{ id = "chama", name = "Chama", desc = "Queima quem é atingido", burn = 4, lifesteal = 0, stun = 0, gold = 0 },
	{ id = "vampiro", name = "Vampiro", desc = "Cura 4% do dano causado", burn = 0, lifesteal = 0.04, stun = 0, gold = 0 },
	{ id = "trovao", name = "Trovão", desc = "12% de chance de atordoar", burn = 0, lifesteal = 0, stun = 0.12, gold = 0 },
	{ id = "fortuna", name = "Fortuna", desc = "+15% de ouro", burn = 0, lifesteal = 0, stun = 0, gold = 0.15 },
}

-- chance de cair e peso de cada raridade (Comum → Celestial) por origem
local drops: { [string]: Drop } = {
	enemy = { chance = 0.08, weights = { 60, 28, 10, 2, 0, 0, 0 } },
	chest = { chance = 1, weights = { 35, 35, 20, 8, 2, 0, 0 } },
	miniboss = { chance = 1, weights = { 15, 35, 33, 14, 3, 0, 0 } },
	boss = { chance = 1, weights = { 0, 20, 40, 28, 10, 1.8, 0.2 } },
}

return {
	Rarities = rarities,
	Weapons = weapons,
	WeaponOrder = { "espada", "espadao", "adaga", "lanca", "machado", "arco", "cajado", "manopla" },
	Armors = armors,
	ArmorOrder = { "capacete", "peitoral", "calcas", "botas", "anel", "amuleto" },
	Slots = { "weapon", "capacete", "peitoral", "calcas", "botas", "anel", "amuleto" },
	Affixes = affixes,
	Enchants = enchants,
	StarterName = "Lâmina da Candeia",
	Capacity = 40,
	MaxPlus = 10,
	EnchantCrystals = 2,
	Drops = drops,
	-- na dificuldade Sombrio, do Raro para cima pesa mais
	SombrioBonus = 1.8,
}
```

5. **Dependências:** (nada)
6. **Como testar:** Abrir a mochila depois de derrotar um chefe e comparar os itens.
7. **Resultado esperado:** Armas, armaduras, raridades, bônus e encantamentos usam exatamente estes números.

---

## Inventory

1. **Nome:** Inventory
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > Inventory
4. **Código completo** (`src/shared/Logic/Inventory.luau`):

```lua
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
```

5. **Dependências:** Config.ItemConfig, Logic.ItemMath
6. **Como testar:** Equipar, desmontar, aprimorar e encantar pela mochila; testes da CI.
7. **Resultado esperado:** Nada duplica: item equipado não pode ser desmontado e a mochila tem limite.

---

## ItemMath

1. **Nome:** ItemMath
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > ItemMath
4. **Código completo** (`src/shared/Logic/ItemMath.luau`):

```lua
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

function ItemMath.totals(items: { Item }): Totals
	local totals = ItemMath.empty()
	for _, item in items do
		addStats(totals, item)
	end
	totals.defense = math.min(totals.defense, 0.5)
	totals.speed = math.min(totals.speed, 0.3)
	return totals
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
```

5. **Dependências:** Config.ItemConfig, Config.CombatConfig, Config.ProgressionConfig
6. **Como testar:** Equipar itens diferentes e conferir dano, vida e defesa; testes da CI.
7. **Resultado esperado:** Raridade, nível e aprimoramento aumentam os atributos; um item comum aprimorado continua útil.

---

## ItemRoller

1. **Nome:** ItemRoller
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > ItemRoller
4. **Código completo** (`src/shared/Logic/ItemRoller.luau`):

```lua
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

local function pick(rand: () -> number, count: number): number
	return math.clamp(math.floor(rand() * count) + 1, 1, count)
end

local function rarity(source: string, difficulty: string, rand: () -> number): number
	local weights: { number } = table.clone(ItemConfig.Drops[source].weights)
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

function ItemRoller.drops(source: string, rand: () -> number): boolean
	return rand() < ItemConfig.Drops[source].chance
end

function ItemRoller.roll(source: string, difficulty: string, level: number, rand: () -> number): ItemMath.Item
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
```

5. **Dependências:** Config.ItemConfig, Logic.ItemMath
6. **Como testar:** Abrir vários baús; testes da CI.
7. **Resultado esperado:** Itens aleatórios com raridade pela origem; lendário ou melhor já vem encantado.

---

## InventoryService

1. **Nome:** InventoryService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > InventoryService
4. **Código completo** (`src/server/Services/InventoryService.luau`):

```lua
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
	{ bag = true, equip = true, unequip = true, dismantle = true, upgrade = true, enchant = true }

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
```

5. **Dependências:** Shared (Net, Config.ItemConfig, Logic), Services.PlayerService
6. **Como testar:** Matar o minichefe ou abrir um baú, abrir a mochila (Tab), equipar, desmontar e aprimorar na vila.
7. **Resultado esperado:** O servidor decide o que cai e o que muda; a arma na mão troca quando equipada.
