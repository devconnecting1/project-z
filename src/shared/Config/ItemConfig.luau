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
