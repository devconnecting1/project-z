--!strict
--[[
@nome DungeonConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > DungeonConfig
@etapa 3
@depende (nada)
@testar Entrar pelo portal Fácil, vencer e ver o Médio abrir; comparar o nível dos inimigos.
@esperado Grupos de inimigos, armadilhas, baú, altar, reviver e dificuldades seguem estes valores.
]]
export type Difficulty = {
	id: string,
	name: string,
	tier: number, -- 1 a 3: só abre quem venceu a anterior
	hp: number,
	damage: number,
	reward: number,
	level: number, -- somado ao nível de cada inimigo
	loot: number, -- peso extra de Raro para cima
	itemLevel: number,
}
export type Spawn = { [string]: number }

local difficulties: { [string]: Difficulty } = {
	facil = { id = "facil", name = "Fácil", tier = 1, hp = 1, damage = 1, reward = 1, level = 0, loot = 1, itemLevel = 0 },
	medio = {
		id = "medio",
		name = "Médio",
		tier = 2,
		hp = 1.45,
		damage = 1.2,
		reward = 1.4,
		level = 6,
		loot = 1.4,
		itemLevel = 1,
	},
	dificil = {
		id = "dificil",
		name = "Difícil",
		tier = 3,
		hp = 2,
		damage = 1.5,
		reward = 2,
		level = 12,
		loot = 1.9,
		itemLevel = 3,
	},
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

return {
	Difficulties = difficulties,
	Order = { "facil", "medio", "dificil" },
	-- mundos com progresso salvo
	Worlds = { "floresta" },
	PartyHpPerExtra = 0.6,
	PartyDamagePerExtra = 0.1,
	MaxParty = 4,
	PortalCountdown = 8,
	RoomSize = 60,
	CellSize = 66,
	Slots = 6,
	SlotSpacing = 900,
	CombatA = combatA,
	CombatB = combatB,
	Trap = { damage = 14, period = 3.0, warn = 0.8, up = 0.5 },
	Chest = { goldMin = 35, goldMax = 70, crystalChance = 0.25, heal = 0.35 },
	Altar = { hpCost = 0.25 },
	Downed = { seconds = 20, reviveHold = 2.5, reviveHp = 0.4 },
	UpgradeSeconds = 30,
	ReturnSeconds = 20,
}
