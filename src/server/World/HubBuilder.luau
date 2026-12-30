--!strict
--[[
@nome HubBuilder
@tipo ModuleScript
@local ServerScriptService > Server > World > HubBuilder
@etapa 2
@depende World.Build, World.Models
@testar Entrar no jogo: a Vila Candeia aparece com ferreiro, capitã, bonecos e os dois portais.
@esperado O personagem nasce na praça; os avisos "Missões" e "Afiar espada" aparecem perto dos NPCs.
]]
local CollectionService = game:GetService("CollectionService")
local Lighting = game:GetService("Lighting")

local Build = require(script.Parent.Build)
local Models = require(script.Parent.Models)

export type Hub = {
	spawn: CFrame,
	forge: Vector3,
	forgePrompt: ProximityPrompt,
	questPrompt: ProximityPrompt,
	portals: { [string]: BasePart },
	dummies: { Vector3 },
}

local rgb = Color3.fromRGB
local v = Vector3.new
local WOOD = Enum.Material.Wood
local COBBLE = Enum.Material.Cobblestone
local GRASS = Enum.Material.Grass
local NEON = Enum.Material.Neon

local HubBuilder = {}

local function lighting()
	Lighting.ClockTime = 18.2
	Lighting.Brightness = 2
	Lighting.Ambient = rgb(110, 92, 138)
	Lighting.OutdoorAmbient = rgb(120, 104, 150)
	Lighting.EnvironmentDiffuseScale = 0.3
	local atmosphere = Instance.new("Atmosphere")
	atmosphere.Density = 0.3
	atmosphere.Offset = 0.2
	atmosphere.Color = rgb(150, 126, 180)
	atmosphere.Decay = rgb(92, 70, 130)
	atmosphere.Glare = 0.1
	atmosphere.Haze = 1.4
	atmosphere.Parent = Lighting
	local bloom = Instance.new("BloomEffect")
	bloom.Intensity = 0.5
	bloom.Size = 20
	bloom.Threshold = 1.6
	bloom.Parent = Lighting
end

local function lamp(folder: Instance, at: Vector3)
	Build.part(folder, "Poste", v(0.6, 6, 0.6), CFrame.new(at + v(0, 3, 0)), rgb(72, 52, 40), WOOD)
	local flame = Build.part(folder, "Candeia", v(1.1, 1.3, 1.1), CFrame.new(at + v(0, 6.6, 0)), rgb(255, 190, 96), NEON)
	Build.part(folder, "Tampa", v(1.6, 0.35, 1.6), CFrame.new(at + v(0, 7.45, 0)), rgb(60, 44, 36), WOOD)
	Build.light(flame, rgb(255, 180, 90), 22, 1.6)
end

local function tree(folder: Instance, at: Vector3, height: number)
	Build.part(folder, "Caule", v(1.6, height, 1.6), CFrame.new(at + v(0, height / 2, 0)), rgb(70, 50, 40), WOOD)
	Build.part(folder, "Copa", v(7, 4, 7), CFrame.new(at + v(0, height + 1, 0)), rgb(46, 82, 62), GRASS)
	Build.part(folder, "CopaAlta", v(4.5, 3, 4.5), CFrame.new(at + v(0, height + 4, 0)), rgb(62, 102, 72), GRASS)
end

local function house(folder: Instance, at: Vector3, width: number, roof: Color3)
	Build.part(folder, "Parede", v(width, 9, 12), CFrame.new(at + v(0, 4.5, 0)), rgb(156, 134, 112), Enum.Material.Brick)
	Build.part(folder, "Telhado", v(width + 2, 1.6, 14), CFrame.new(at + v(0, 9.8, 0)), roof, WOOD)
	Build.part(folder, "Cumeeira", v(width - 2, 1.6, 9), CFrame.new(at + v(0, 11.3, 0)), roof, WOOD)
	Build.part(folder, "Porta", v(3, 5, 0.3), CFrame.new(at + v(0, 2.5, 6.1)), rgb(86, 58, 40), WOOD)
	for _, offset in { -width / 2 + 2.5, width / 2 - 2.5 } do
		Build.part(folder, "Janela", v(2.2, 2.2, 0.3), CFrame.new(at + v(offset, 4.8, 6.1)), rgb(255, 204, 120), NEON)
	end
end

local function portal(folder: Instance, at: Vector3, color: Color3, label: string): BasePart
	local stone = rgb(96, 88, 108)
	for _, x in { -6, 6 } do
		Build.part(folder, "Pilar", v(3, 14, 3), CFrame.new(at + v(x, 7, -5)), stone, COBBLE)
	end
	Build.part(folder, "Arco", v(17, 3, 3.4), CFrame.new(at + v(0, 15, -5)), stone, COBBLE)
	Build.part(
		folder,
		"Veu",
		v(9, 13, 0.4),
		CFrame.new(at + v(0, 6.8, -5)),
		color,
		NEON,
		{ CanCollide = false, Transparency = 0.45 }
	)
	local pad = Build.part(
		folder,
		"Circulo",
		v(11, 0.3, 11),
		CFrame.new(at + v(0, 0.2, 1)),
		color,
		NEON,
		{ Transparency = 0.65, CanCollide = false }
	)
	Build.sign(pad, label, rgb(255, 240, 214), 12)
	return pad
end

function HubBuilder.build(): Hub
	lighting()
	local folder = Build.folder(workspace, "VilaCandeia")
	Build.part(folder, "Chao", v(170, 4, 170), CFrame.new(0, -2, 0), rgb(66, 92, 62), GRASS)
	Build.part(folder, "Praca", v(46, 0.4, 46), CFrame.new(0, 0.05, 0), rgb(130, 120, 126), COBBLE)
	Build.part(folder, "CaminhoNorte", v(14, 0.4, 44), CFrame.new(0, 0.04, -42), rgb(130, 120, 126), COBBLE)
	Build.part(folder, "CaminhoLeste", v(30, 0.4, 10), CFrame.new(36, 0.03, 0), rgb(130, 120, 126), COBBLE)
	Build.part(folder, "CaminhoOeste", v(30, 0.4, 10), CFrame.new(-36, 0.03, 0), rgb(130, 120, 126), COBBLE)

	-- muro invisível e floresta em volta
	for _, wall in
		{
			{ v(170, 30, 2), v(0, 15, 86) },
			{ v(170, 30, 2), v(0, 15, -86) },
			{ v(2, 30, 170), v(86, 15, 0) },
			{ v(2, 30, 170), v(-86, 15, 0) },
		}
	do
		Build.part(folder, "Limite", wall[1], CFrame.new(wall[2]), rgb(0, 0, 0), nil, { Transparency = 1, CanQuery = false })
	end
	for step = -5, 5 do
		local offset = step * 15
		tree(folder, v(offset, 0, -78), 8 + (step % 3) * 2)
		tree(folder, v(offset + 6, 0, 78), 7 + (step % 2) * 3)
		tree(folder, v(-78, 0, offset), 9 + (step % 2) * 2)
		tree(folder, v(78, 0, offset + 5), 8 + (step % 3) * 2)
	end

	-- a candeia grande da praça
	Build.part(folder, "Base", v(8, 2, 8), CFrame.new(0, 1, 0), rgb(96, 88, 108), COBBLE)
	Build.part(folder, "Coluna", v(2.4, 9, 2.4), CFrame.new(0, 6.5, 0), rgb(96, 88, 108), COBBLE)
	local heart = Build.part(folder, "Chama", v(3.4, 4, 3.4), CFrame.new(0, 13, 0), rgb(255, 180, 84), NEON)
	Build.light(heart, rgb(255, 170, 80), 45, 2)
	Build.sign(heart, "Vila Candeia", rgb(255, 214, 150), 5)

	for _, at in { v(-20, 0, 20), v(20, 0, 20), v(-20, 0, -20), v(20, 0, -20), v(-9, 0, -45), v(9, 0, -45) } do
		lamp(folder, at)
	end

	house(folder, v(-30, 0, 46), 16, rgb(126, 62, 62))
	house(folder, v(0, 0, 54), 20, rgb(84, 70, 126))
	house(folder, v(32, 0, 46), 15, rgb(62, 98, 110))

	-- ferraria (leste)
	local forge = v(46, 0, 0)
	Build.part(folder, "ForjaPiso", v(18, 0.6, 18), CFrame.new(forge + v(4, 0.1, 0)), rgb(92, 82, 88), COBBLE)
	for _, offset in { v(-3, 0, -8), v(-3, 0, 8), v(11, 0, -8), v(11, 0, 8) } do
		Build.part(folder, "Esteio", v(0.8, 9, 0.8), CFrame.new(forge + offset + v(0, 4.5, 0)), rgb(86, 58, 40), WOOD)
	end
	Build.part(folder, "ForjaTeto", v(17, 1, 19), CFrame.new(forge + v(4, 9.5, 0)), rgb(122, 66, 52), WOOD)
	Build.part(folder, "Fornalha", v(4, 4, 5), CFrame.new(forge + v(9, 2.3, -3)), rgb(76, 66, 70), Enum.Material.Brick)
	local coal = Build.part(folder, "Brasa", v(0.4, 1.6, 2.6), CFrame.new(forge + v(6.9, 1.8, -3)), rgb(255, 120, 40), NEON)
	Build.light(coal, rgb(255, 120, 40), 18, 2)
	Build.part(folder, "Toco", v(1.4, 1.6, 1.4), CFrame.new(forge + v(1, 1.1, 3)), rgb(96, 70, 48), WOOD)
	Build.part(folder, "Bigorna", v(2.8, 0.9, 1.2), CFrame.new(forge + v(1, 2.35, 3)), rgb(80, 84, 94), Enum.Material.Metal)
	local bento = Models.npc("MestreBento", rgb(112, 74, 56), rgb(72, 52, 40), rgb(150, 72, 60))
	bento:PivotTo(CFrame.new(forge + v(-1, 3, 0)) * CFrame.Angles(0, math.rad(90), 0))
	bento.Parent = folder
	Build.sign(bento.PrimaryPart :: BasePart, "Mestre Bento · Ferreiro", rgb(255, 214, 150), 4.2)
	local forgePrompt = Build.prompt(bento.PrimaryPart :: BasePart, "Afiar espada", "Mestre Bento")

	-- quadro de missões (oeste)
	local board = v(-46, 0, 0)
	for _, z in { -5, 5 } do
		Build.part(folder, "QuadroPe", v(0.8, 8, 0.8), CFrame.new(board + v(-4, 4, z)), rgb(86, 58, 40), WOOD)
	end
	Build.part(folder, "Quadro", v(0.5, 5, 11), CFrame.new(board + v(-4, 5.5, 0)), rgb(120, 88, 58), WOOD)
	for index, z in { -3.4, -0.2, 3 } do
		Build.part(folder, "Papel", v(0.2, 2.6, 2.2), CFrame.new(board + v(-3.6, 5.3 + (index % 2) * 0.4, z)), rgb(232, 220, 190))
	end
	local iara = Models.npc("CapitaIara", rgb(64, 70, 120), rgb(214, 170, 92), rgb(160, 52, 60))
	iara:PivotTo(CFrame.new(board + v(1, 3, 0)) * CFrame.Angles(0, math.rad(-90), 0))
	iara.Parent = folder
	Build.sign(iara.PrimaryPart :: BasePart, "Capitã Iara · Missões", rgb(255, 214, 150), 4.2)
	local questPrompt = Build.prompt(iara.PrimaryPart :: BasePart, "Ver missões", "Capitã Iara")

	-- portais (norte)
	local portals = {
		facil = portal(folder, v(-19, 0, -62), rgb(96, 208, 150), "Floresta · Fácil"),
		medio = portal(folder, v(0, 0, -62), rgb(232, 176, 80), "Floresta · Médio"),
		dificil = portal(folder, v(19, 0, -62), rgb(214, 72, 84), "Floresta · Difícil"),
	}
	-- o cliente escreve "trancado" no portal de quem ainda não abriu
	for tier, pad in { portals.facil, portals.medio, portals.dificil } do
		pad:SetAttribute("Tier", tier)
		CollectionService:AddTag(pad, "EclipsePortal")
	end

	-- área de treino (sudeste)
	Build.part(folder, "Treino", v(26, 0.3, 18), CFrame.new(34, 0.05, -30), rgb(150, 126, 88), Enum.Material.Sand)
	local dummies = { v(30, 0, -32), v(40, 0, -30) }

	local spawnPad = Instance.new("SpawnLocation")
	spawnPad.Name = "Nascimento"
	spawnPad.Size = v(8, 0.4, 8)
	spawnPad.CFrame = CFrame.new(0, 0.3, 16)
	spawnPad.Anchored = true
	spawnPad.Transparency = 1
	spawnPad.CanCollide = false
	spawnPad.Neutral = true
	spawnPad.Duration = 0
	spawnPad.Parent = folder

	return {
		spawn = CFrame.new(0, 4, 16),
		forge = forge,
		forgePrompt = forgePrompt,
		questPrompt = questPrompt,
		portals = portals,
		dummies = dummies,
	}
end

return HubBuilder
