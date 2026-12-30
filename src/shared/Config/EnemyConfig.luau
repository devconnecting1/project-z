--!strict
--[[
@nome EnemyConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > EnemyConfig
@etapa 3
@depende (nada)
@testar Entrar na Floresta Esquecida e lutar contra cada tipo.
@esperado Vida, dano, velocidade, alcance e recompensa de cada inimigo vêm daqui.
]]
export type EnemyDef = {
	id: string,
	name: string,
	behavior: string,
	hp: number,
	damage: number,
	speed: number,
	radius: number,
	detect: number,
	attackRange: number,
	windup: number,
	recover: number,
	xp: number,
	gold: number,
	crystals: number?,
	keepAway: number?,
	projectileSpeed: number?,
	splitInto: string?,
	splitCount: number?,
	boss: boolean?,
	miniBoss: boolean?,
	passive: boolean?,
}

local Enemies: { [string]: EnemyDef } = {
	cipo = { id = "cipo", name = "Cipó-Vivo", behavior = "melee", hp = 46, damage = 9, speed = 12, radius = 1.6, detect = 48, attackRange = 4, windup = 0.55, recover = 0.8, xp = 12, gold = 5 },
	arqueiro = { id = "arqueiro", name = "Arqueiro Oco", behavior = "archer", hp = 34, damage = 8, speed = 10, radius = 1.5, detect = 60, attackRange = 36, windup = 0.85, recover = 1.3, xp = 14, gold = 7, keepAway = 16, projectileSpeed = 48 },
	gosma = { id = "gosma", name = "Gosma de Breu", behavior = "slime", hp = 56, damage = 11, speed = 9, radius = 2.2, detect = 42, attackRange = 4, windup = 0.5, recover = 0.9, xp = 14, gold = 6, splitInto = "gosminha", splitCount = 2 },
	gosminha = { id = "gosminha", name = "Gosminha", behavior = "slime", hp = 18, damage = 6, speed = 12, radius = 1.2, detect = 60, attackRange = 2.5, windup = 0.4, recover = 0.8, xp = 4, gold = 2 },
	cavaleiro = { id = "cavaleiro", name = "Cavaleiro Musgoso", behavior = "knight", hp = 340, damage = 18, speed = 10, radius = 2.4, detect = 70, attackRange = 6, windup = 0.7, recover = 1.1, xp = 90, gold = 60, miniBoss = true },
	maeraiz = { id = "maeraiz", name = "Mãe-Raiz", behavior = "rootmother", hp = 1100, damage = 20, speed = 0, radius = 5.5, detect = 90, attackRange = 11, windup = 1.0, recover = 1.4, xp = 320, gold = 180, crystals = 3, boss = true },
	espantalho = { id = "espantalho", name = "Espantalho de Treino", behavior = "dummy", hp = 1000000, damage = 0, speed = 0, radius = 1.8, detect = 0, attackRange = 0, windup = 1, recover = 1, xp = 0, gold = 0, passive = true },
	cipoal = { id = "cipoal", name = "Parede de Cipós", behavior = "dummy", hp = 40, damage = 0, speed = 0, radius = 5, detect = 0, attackRange = 0, windup = 1, recover = 1, xp = 0, gold = 0, passive = true },
}

return Enemies
