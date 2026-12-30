--!strict
--[[
@nome ProgressionConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > ProgressionConfig
@etapa 2
@depende (nada)
@testar Derrotar inimigos até subir de nível; afiar a espada com o Mestre Bento; pegar uma missão com a Capitã Iara.
@esperado Nível dá vida e dano; o ferreiro cobra ouro e soma dano; missões pagam uma vez.
]]
export type Quest = {
	id: string,
	name: string,
	desc: string,
	target: string,
	count: number,
	gold: number,
	xp: number,
	crystals: number,
}

local quests: { Quest } = {
	{
		id = "podar",
		name = "Podar a Praga",
		desc = "Derrote 10 Cipós-Vivos.",
		target = "cipo",
		count = 10,
		gold = 80,
		xp = 60,
		crystals = 0,
	},
	{
		id = "primeira_raiz",
		name = "Silenciar a Mãe-Raiz",
		desc = "Derrote a Mãe-Raiz na Floresta Esquecida.",
		target = "maeraiz",
		count = 1,
		gold = 150,
		xp = 120,
		crystals = 2,
	},
	{
		id = "desentulhar",
		name = "Turno Encerrado",
		desc = "Derrote 12 Mineiros Ocos nas Minas.",
		target = "mineiro",
		count = 12,
		gold = 180,
		xp = 220,
		crystals = 1,
	},
	{
		id = "calar_colosso",
		name = "Quebrar o Colosso",
		desc = "Derrote o Colosso de Cristal.",
		target = "colosso",
		count = 1,
		gold = 320,
		xp = 340,
		crystals = 4,
	},
}

return {
	BaseHp = 110,
	HpPerLevel = 10,
	BaseDamage = 8,
	DamagePerLevel = 1.5,
	SwordDamage = 8,
	ForgeDamage = 2.5,
	ForgeMax = 10,
	ForgeBaseCost = 40,
	BaseEnergy = 100,
	EnergyRegen = 20,
	EnergyRegenDelay = 0.7,
	HubHealPerSecond = 0.12,
	BaseSpeed = 16,
	MaxLevel = 30,
	Quests = quests,
}
