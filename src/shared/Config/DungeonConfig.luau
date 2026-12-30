--!strict
--[[
@nome DungeonConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > DungeonConfig
@etapa 3
@depende (nada)
@testar Entrar pelos dois portais e comparar Normal e Sombrio.
@esperado Grupos de inimigos, armadilhas, baú, altar, reviver e dificuldades seguem estes valores.
]]
export type Difficulty = { id: string, name: string, hp: number, damage: number, reward: number }
export type Spawn = { [string]: number }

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

return {
	Difficulties = difficulties,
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
