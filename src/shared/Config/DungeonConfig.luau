--!strict
--[[
@nome DungeonConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > DungeonConfig
@etapa 3
@depende (nada)
@testar Entrar por cada portal; comparar Normal e Sombrio; nas Minas, com menos de 5 de nível.
@esperado Grupos de inimigos, armadilhas, baú, altar, reviver e dificuldades seguem estes valores.
]]
export type Difficulty = { id: string, name: string, hp: number, damage: number, reward: number }
export type Spawn = { [string]: number }
export type World = {
	id: string,
	name: string,
	level: number, -- nível mínimo para entrar
	itemBonus: number, -- os itens caem alguns níveis acima
	combatA: { Spawn },
	combatB: { Spawn },
	miniboss: string,
	boss: string,
	barrier: string, -- o que fecha a passagem secreta
	goal: string,
	minibossHint: string,
	bossHint: string,
	bossTitle: string,
	victory: string,
	defeat: string,
}
export type Portal = { world: string, difficulty: string }

local difficulties: { [string]: Difficulty } = {
	normal = { id = "normal", name = "Normal", hp = 1, damage = 1, reward = 1 },
	sombrio = { id = "sombrio", name = "Sombrio", hp = 1.7, damage = 1.4, reward = 1.8 },
}

local combatA: { Spawn } = {
	{ cipo = 3, arqueiro = 1 },
	{ cipo = 2, gosma = 1, arqueiro = 1 },
	{ cipo = 2, gosma = 2 },
}

local combatB: { Spawn } = {
	{ cipo = 3, arqueiro = 2 },
	{ gosma = 2, arqueiro = 2 },
	{ cipo = 4, gosma = 1 },
}

local worlds: { [string]: World } = {
	floresta = {
		id = "floresta",
		name = "Floresta Esquecida",
		level = 1,
		itemBonus = 0,
		combatA = combatA,
		combatB = combatB,
		miniboss = "cavaleiro",
		boss = "maeraiz",
		barrier = "cipoal",
		goal = "Avance pela floresta",
		minibossHint = "Derrote o Cavaleiro Musgoso",
		bossHint = "Derrote a Mãe-Raiz",
		bossTitle = "Mãe-Raiz",
		victory = "A Mãe-Raiz caiu!",
		defeat = "A floresta venceu desta vez",
	},
	minas = {
		id = "minas",
		name = "Minas Abandonadas",
		level = 5,
		itemBonus = 3,
		combatA = {
			{ mineiro = 3, atirador = 1 },
			{ mineiro = 2, besouro = 1, atirador = 1 },
			{ mineiro = 2, besouro = 2 },
		},
		combatB = {
			{ mineiro = 3, atirador = 2 },
			{ besouro = 2, atirador = 2 },
			{ mineiro = 4, besouro = 1 },
		},
		miniboss = "capataz",
		boss = "colosso",
		barrier = "entulho",
		goal = "Desça pelos túneis",
		minibossHint = "Derrote o Capataz de Ferro",
		bossHint = "Derrote o Colosso de Cristal",
		bossTitle = "Colosso de Cristal",
		victory = "O Colosso se despedaçou!",
		defeat = "As minas venceram desta vez",
	},
}

-- cada círculo na vila leva a um mundo numa dificuldade
local portals: { [string]: Portal } = {
	normal = { world = "floresta", difficulty = "normal" },
	sombrio = { world = "floresta", difficulty = "sombrio" },
	minas = { world = "minas", difficulty = "normal" },
	minas_sombrio = { world = "minas", difficulty = "sombrio" },
}

return {
	Worlds = worlds,
	Portals = portals,
	Difficulties = difficulties,
	PartyHpPerExtra = 0.6,
	PartyDamagePerExtra = 0.1,
	MaxParty = 4,
	PortalCountdown = 8,
	RoomSize = 60,
	CellSize = 66,
	Slots = 6,
	SlotSpacing = 900,
	Trap = { damage = 14, period = 3.0, warn = 0.8, up = 0.5 },
	Chest = { goldMin = 35, goldMax = 70, crystalChance = 0.25, heal = 0.35 },
	Altar = { hpCost = 0.25 },
	Downed = { seconds = 20, reviveHold = 2.5, reviveHp = 0.4 },
	UpgradeSeconds = 30,
	ReturnSeconds = 20,
}
