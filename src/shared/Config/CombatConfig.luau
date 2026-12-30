--!strict
--[[
@nome CombatConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > CombatConfig
@etapa 2
@depende (nada)
@testar Mudar um valor, gerar o place de novo e sentir a diferença no boneco de treino.
@esperado Combo, bloqueio, esquiva e habilidades usam exatamente estes números.
]]
export type ComboStep = { mult: number, range: number, arc: number, delay: number, knockback: number }
export type Skill = {
	id: string,
	name: string,
	cooldown: number,
	energy: number,
	mult: number,
	radius: number?,
	length: number?,
	width: number?,
	knockback: number?,
	stun: number?,
	heal: number?,
}

local combo: { ComboStep } = {
	{ mult = 1.0, range = 8, arc = 120, delay = 0.38, knockback = 1.2 },
	{ mult = 1.15, range = 8, arc = 120, delay = 0.38, knockback = 1.2 },
	{ mult = 1.7, range = 9.5, arc = 180, delay = 0.62, knockback = 4.5 },
}

local skills: { Skill } = {
	{ id = "redemoinho", name = "Redemoinho", cooldown = 7, energy = 25, mult = 1.8, radius = 11, knockback = 4 },
	{ id = "lamina_lunar", name = "Lâmina Lunar", cooldown = 9, energy = 30, mult = 2.2, length = 34, width = 7 },
	{ id = "investida", name = "Investida Solar", cooldown = 11, energy = 30, mult = 1.6, length = 20, width = 7, stun = 0.9 },
	{ id = "aurora", name = "Aurora", cooldown = 18, energy = 40, mult = 0, heal = 0.3, radius = 18 },
}

return {
	Combo = combo,
	ComboResetSeconds = 1.1,
	CritChance = 0.08,
	CritMult = 1.6,
	Block = {
		reduction = 0.7,
		energyPerDamage = 0.7,
		parryWindow = 0.24,
		maxPingBonus = 0.15,
		guardBreakStun = 1.0,
		moveMult = 0.45,
	},
	Parry = { enemyStun = 1.5, bossStun = 0.7, energyRefund = 20, critWindow = 3 },
	Dash = { cost = 22, cooldown = 1.2, iframes = 0.38, speed = 72, duration = 0.2 },
	Sprint = { multiplier = 1.45, drainPerSecond = 12 },
	Skills = skills,
}
