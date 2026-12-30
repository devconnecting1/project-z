--!strict
--[[
@nome TalentConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > TalentConfig
@etapa 4
@depende (nada)
@testar Subir de nível, abrir o personagem, "Talentos" e comprar um.
@esperado Um ponto por nível; cada talento pede pontos gastos antes no mesmo ramo.
]]
export type Talent = {
	id: string,
	name: string,
	stat: string, -- um campo dos bônus de equipamento (Logic.ItemMath.Totals)
	value: number, -- por nível do talento
	percent: boolean,
	label: string,
	max: number,
	need: number, -- pontos já gastos no ramo para liberar
}
export type Branch = { id: string, name: string, color: Color3, talents: { Talent } }

local function talent(
	id: string,
	name: string,
	stat: string,
	value: number,
	percent: boolean,
	label: string,
	max: number,
	need: number
): Talent
	return { id = id, name = name, stat = stat, value = value, percent = percent, label = label, max = max, need = need }
end

local branches: { Branch } = {
	{
		id = "forca",
		name = "Força",
		color = Color3.fromRGB(242, 112, 88),
		talents = {
			talent("fio", "Fio da Lâmina", "damagePct", 0.03, true, "dano", 5, 0),
			talent("olho", "Olho Certeiro", "crit", 0.02, true, "crítico", 5, 3),
			talent("sede", "Sede de Batalha", "lifesteal", 0.01, true, "roubo de vida", 3, 7),
			talent("furia", "Fúria do Eclipse", "damagePct", 0.1, true, "dano", 1, 10),
		},
	},
	{
		id = "vigor",
		name = "Vigor",
		color = Color3.fromRGB(114, 204, 116),
		talents = {
			talent("couro", "Couro Grosso", "hp", 8, false, "vida", 5, 0),
			talent("guarda", "Guarda Firme", "defense", 0.015, true, "defesa", 5, 3),
			talent("raiz", "Raízes Fundas", "hp", 15, false, "vida", 3, 7),
			talent("muralha", "Muralha", "defense", 0.06, true, "defesa", 1, 10),
		},
	},
	{
		id = "agilidade",
		name = "Agilidade",
		color = Color3.fromRGB(92, 164, 255),
		talents = {
			talent("passo", "Passo Leve", "speed", 0.015, true, "velocidade", 5, 0),
			talent("folego", "Fôlego Longo", "energy", 0.05, true, "energia por segundo", 5, 3),
			talent("faro", "Faro de Tesouro", "gold", 0.05, true, "ouro", 3, 7),
			talent("vento", "Pé de Vento", "speed", 0.06, true, "velocidade", 1, 10),
		},
	},
}

local byId: { [string]: Talent } = {}
local branchOf: { [string]: Branch } = {}
for _, branch in branches do
	for _, entry in branch.talents do
		byId[entry.id] = entry
		branchOf[entry.id] = branch
	end
end

return {
	Branches = branches,
	ById = byId,
	BranchOf = branchOf,
	-- refazer a árvore custa ouro por ponto gasto
	RespecGoldPerPoint = 25,
}
