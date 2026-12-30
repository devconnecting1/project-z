--!strict
--[[
@nome UpgradeConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > UpgradeConfig
@etapa 3
@depende (nada)
@testar Limpar uma sala de combate e escolher uma das três cartas.
@esperado A bênção escolhida vale até o fim da corrida; nenhuma passa do limite de acúmulos.
]]
export type Upgrade = { id: string, name: string, desc: string, rare: boolean, max: number, icon: string, value: number }

local list: { Upgrade } = {
	{ id = "dano", name = "Fio Afiado", desc = "+15% de dano", rare = false, max = 3, icon = "espada", value = 0.15 },
	{
		id = "vida",
		name = "Coração de Carvalho",
		desc = "+20% de vida máxima",
		rare = false,
		max = 3,
		icon = "coracao",
		value = 0.2,
	},
	{
		id = "velocidade",
		name = "Passo de Vento",
		desc = "+10% de velocidade",
		rare = false,
		max = 3,
		icon = "bota",
		value = 0.1,
	},
	{ id = "fogo", name = "Chama da Candeia", desc = "Golpes queimam por 3 s", rare = true, max = 2, icon = "chama", value = 5 },
	{
		id = "sanguessuga",
		name = "Sede da Raiz",
		desc = "Cura 4% do dano causado",
		rare = true,
		max = 2,
		icon = "gota",
		value = 0.04,
	},
	{
		id = "espinhos",
		name = "Casca de Espinhos",
		desc = "Devolve 35% do dano recebido",
		rare = false,
		max = 3,
		icon = "espinho",
		value = 0.35,
	},
	{
		id = "recarga",
		name = "Ampulheta Lunar",
		desc = "-15% na recarga das habilidades",
		rare = false,
		max = 2,
		icon = "ampulheta",
		value = 0.15,
	},
	{
		id = "sorte",
		name = "Fita da Sorte",
		desc = "+20% de ouro encontrado",
		rare = false,
		max = 3,
		icon = "moeda",
		value = 0.2,
	},
	{
		id = "foco",
		name = "Olho de Coruja",
		desc = "+8% de chance de crítico",
		rare = false,
		max = 3,
		icon = "olho",
		value = 0.08,
	},
	{
		id = "folego",
		name = "Fôlego Fundo",
		desc = "+30% de energia por segundo",
		rare = false,
		max = 2,
		icon = "raio",
		value = 0.3,
	},
}

local byId: { [string]: Upgrade } = {}
for _, upgrade in list do
	byId[upgrade.id] = upgrade
end

return { List = list, ById = byId, RareWeight = 0.45, Choices = 3 }
