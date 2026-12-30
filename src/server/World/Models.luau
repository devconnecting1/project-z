--!strict
--[[
@nome Models
@tipo ModuleScript
@local ServerScriptService > Server > World > Models
@etapa 3
@depende World.Build
@testar Ver cada inimigo na floresta, o boneco na vila e a espada na mão do personagem.
@esperado Modelos voxel próprios, feitos só com peças; braços e cabeças têm juntas para animar.
]]
local Build = require(script.Parent.Build)

type Piece = {
	name: string,
	size: Vector3,
	at: Vector3,
	color: Color3,
	material: Enum.Material?,
	transparency: number?,
	joint: Vector3?,
	on: string?,
}

local rgb = Color3.fromRGB
local v = Vector3.new
local NEON = Enum.Material.Neon
local WOOD = Enum.Material.Wood
local METAL = Enum.Material.Metal
local GRASS = Enum.Material.Grass

local Models = {}

local function piece(name: string, size: Vector3, at: Vector3, color: Color3, material: Enum.Material?): Piece
	return { name = name, size = size, at = at, color = color, material = material }
end

local function jointed(value: Piece, pivot: Vector3): Piece
	value.joint = pivot
	return value
end

local function heldBy(value: Piece, host: string): Piece
	value.on = host
	return value
end

local function eyes(y: number, z: number, spread: number, color: Color3, host: string?): { Piece }
	local left = piece("OlhoE", v(0.28, 0.22, 0.12), v(-spread, y, z), color, NEON)
	local right = piece("OlhoD", v(0.28, 0.22, 0.12), v(spread, y, z), color, NEON)
	if host then
		left.on = host
		right.on = host
	end
	return { left, right }
end

local function append(list: { Piece }, more: { Piece })
	for _, value in more do
		table.insert(list, value)
	end
end

-- monta um boneco: `at` é relativo ao chão (y) e ao centro; a frente é -Z
local function assemble(name: string, hip: number, rootSize: Vector3, pieces: { Piece }, anchored: boolean): Model
	local model = Build.model(nil, name)
	local center = v(0, hip + rootSize.Y / 2, 0)
	local root = Instance.new("Part")
	root.Name = "HumanoidRootPart"
	root.Size = rootSize
	root.CFrame = CFrame.new(center)
	root.Transparency = 1
	root.CanCollide = not anchored
	root.Anchored = anchored
	root.Parent = model
	model.PrimaryPart = root

	local parts: { [string]: BasePart } = {}
	for _, value in pieces do
		local part = Instance.new("Part")
		part.Name = value.name
		part.Size = value.size
		part.CFrame = CFrame.new(value.at)
		part.Color = value.color
		part.Material = value.material or Enum.Material.SmoothPlastic
		part.Transparency = value.transparency or 0
		part.CanCollide = false
		part.CanQuery = false
		part.Massless = true
		part.Anchored = false
		part.TopSurface = Enum.SurfaceType.Smooth
		part.BottomSurface = Enum.SurfaceType.Smooth
		parts[value.name] = part
		local host = if value.on then parts[value.on] else root
		if value.joint then
			local motor = Instance.new("Motor6D")
			motor.Name = value.name
			motor.Part0 = root
			motor.Part1 = part
			motor.C0 = CFrame.new(value.joint - center)
			motor.C1 = CFrame.new(value.joint - value.at)
			motor.Parent = root
		else
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = host
			weld.Part1 = part
			weld.Parent = part
		end
		part.Parent = model
	end

	if not anchored then
		local humanoid = Instance.new("Humanoid")
		humanoid.RigType = Enum.HumanoidRigType.R15
		humanoid.HipHeight = hip
		humanoid.RequiresNeck = false
		humanoid.BreakJointsOnDeath = false
		humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
		humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
		humanoid.MaxHealth = 100
		humanoid.Health = 100
		humanoid.Parent = model
	end
	return model
end

local function cipo(): Model
	local bark, leaf = rgb(94, 72, 46), rgb(78, 132, 60)
	local list = {
		piece("PernaE", v(0.6, 1.2, 0.6), v(-0.45, 0.6, 0), bark, WOOD),
		piece("PernaD", v(0.6, 1.2, 0.6), v(0.45, 0.6, 0), bark, WOOD),
		piece("Tronco", v(1.8, 1.7, 1.1), v(0, 2.05, 0), rgb(66, 98, 52), GRASS),
		jointed(piece("Cabeca", v(1.5, 1.3, 1.3), v(0, 3.55, 0), leaf, GRASS), v(0, 2.95, 0)),
		heldBy(piece("Broto", v(0.5, 0.7, 0.5), v(0.3, 4.5, 0), rgb(118, 170, 70), GRASS), "Cabeca"),
		jointed(piece("Braco", v(0.5, 1.6, 0.5), v(1.2, 2.05, 0), bark, WOOD), v(1.2, 2.75, 0)),
		heldBy(piece("Porrete", v(0.75, 0.75, 1.9), v(1.2, 1.3, -0.9), rgb(120, 86, 52), WOOD), "Braco"),
		piece("BracoE", v(0.5, 1.4, 0.5), v(-1.2, 2.15, 0), bark, WOOD),
	}
	append(list, eyes(3.6, -0.68, 0.35, rgb(255, 214, 90), "Cabeca"))
	return assemble("Cipo", 1.2, v(1.6, 1.6, 1), list, false)
end

local function arqueiro(): Model
	local bone, cloth = rgb(222, 212, 188), rgb(68, 46, 96)
	local list = {
		piece("PernaE", v(0.4, 1.5, 0.4), v(-0.35, 0.75, 0), bone),
		piece("PernaD", v(0.4, 1.5, 0.4), v(0.35, 0.75, 0), bone),
		piece("Costelas", v(1.2, 1.5, 0.7), v(0, 2.3, 0), bone),
		piece("Capa", v(1.4, 1.6, 0.2), v(0, 2.3, 0.5), cloth, Enum.Material.Fabric),
		jointed(piece("Cabeca", v(1.1, 1.0, 1.0), v(0, 3.6, 0), bone), v(0, 3.1, 0)),
		heldBy(piece("Capuz", v(1.3, 0.55, 1.25), v(0, 4.2, 0.05), cloth, Enum.Material.Fabric), "Cabeca"),
		jointed(piece("Braco", v(0.35, 1.5, 0.35), v(-0.9, 2.25, 0), bone), v(-0.9, 2.9, 0)),
		heldBy(piece("Arco", v(0.22, 2.6, 0.22), v(-0.9, 1.9, -0.6), rgb(110, 74, 44), WOOD), "Braco"),
		heldBy(piece("Corda", v(0.06, 2.4, 0.06), v(-0.9, 1.9, -0.25), rgb(235, 235, 220)), "Braco"),
		piece("BracoD", v(0.35, 1.4, 0.35), v(0.9, 2.3, 0), bone),
	}
	append(list, eyes(3.65, -0.52, 0.27, rgb(160, 110, 255), "Cabeca"))
	return assemble("Arqueiro", 1.5, v(1.4, 1.6, 0.9), list, false)
end

local function gosma(scale: number, name: string): Model
	local body, core = rgb(92, 56, 140), rgb(206, 150, 255)
	local jelly = piece("Corpo", v(3, 2.4, 3) * scale, v(0, 1.25 * scale, 0), body, Enum.Material.SmoothPlastic)
	jelly.transparency = 0.25
	local list = {
		jointed(jelly, v(0, 0, 0)),
		heldBy(piece("Nucleo", v(0.9, 0.9, 0.9) * scale, v(0, 1.3 * scale, 0), core, NEON), "Corpo"),
		heldBy(piece("Topo", v(1.6, 0.6, 1.6) * scale, v(0, 2.7 * scale, 0), body), "Corpo"),
	}
	append(list, eyes(1.5 * scale, -1.53 * scale, 0.55 * scale, rgb(255, 255, 255), "Corpo"))
	return assemble(name, 0.1, v(2.6, 2, 2.6) * scale, list, false)
end

local function cavaleiro(): Model
	local iron, moss, gold = rgb(108, 112, 118), rgb(70, 110, 62), rgb(190, 158, 92)
	local list = {
		piece("PernaE", v(1, 2, 1), v(-0.65, 1, 0), iron, METAL),
		piece("PernaD", v(1, 2, 1), v(0.65, 1, 0), iron, METAL),
		piece("Peito", v(2.8, 2.6, 1.6), v(0, 3.3, 0), iron, METAL),
		piece("Musgo", v(3, 0.6, 1.8), v(0, 4.5, 0.05), moss, GRASS),
		piece("Cinto", v(2.9, 0.4, 1.7), v(0, 2.2, 0), gold, METAL),
		jointed(piece("Cabeca", v(1.7, 1.6, 1.6), v(0, 5.5, 0), iron, METAL), v(0, 4.8, 0)),
		heldBy(piece("Viseira", v(1.3, 0.25, 0.15), v(0, 5.55, -0.82), rgb(150, 255, 130), NEON), "Cabeca"),
		heldBy(piece("Crista", v(0.3, 0.8, 1.4), v(0, 6.6, 0), moss, GRASS), "Cabeca"),
		jointed(piece("Braco", v(0.8, 2.4, 0.8), v(1.85, 3.3, 0), iron, METAL), v(1.85, 4.4, 0)),
		heldBy(piece("Cabo", v(0.35, 0.35, 1.2), v(1.85, 2.1, -0.4), rgb(70, 50, 36), WOOD), "Braco"),
		heldBy(piece("Lamina", v(0.25, 0.9, 4.6), v(1.85, 2.1, -3.2), rgb(176, 190, 196), METAL), "Braco"),
		piece("BracoE", v(0.8, 2.2, 0.8), v(-1.85, 3.3, 0), iron, METAL),
		piece("Escudo", v(2.2, 3, 0.4), v(-1.9, 3, -0.9), rgb(84, 66, 48), WOOD),
		piece("Brasao", v(0.9, 0.9, 0.15), v(-1.9, 3.1, -1.15), gold, METAL),
	}
	return assemble("Cavaleiro", 2, v(2.4, 2.4, 1.4), list, false)
end

local function maeraiz(): Model
	local bark, dark, leaf, glow = rgb(78, 56, 42), rgb(54, 38, 32), rgb(52, 92, 58), rgb(190, 96, 255)
	local list = {
		piece("Tronco", v(7, 11, 6), v(0, 5.5, 0), bark, WOOD),
		piece("Base", v(10, 3, 9), v(0, 1.5, 0), dark, WOOD),
		piece("RaizE", v(3, 1.4, 9), v(-5, 0.7, -3), dark, WOOD),
		piece("RaizD", v(3, 1.4, 9), v(5, 0.7, -3), dark, WOOD),
		piece("RaizF", v(2, 1, 7), v(0, 0.5, -7), dark, WOOD),
		piece("Copa", v(14, 5, 12), v(0, 13.5, 0), leaf, GRASS),
		piece("CopaAlta", v(9, 4, 9), v(0, 17.5, 0), rgb(68, 112, 66), GRASS),
		piece("CopaE", v(6, 3.5, 6), v(-8, 12, 1), leaf, GRASS),
		piece("CopaD", v(6, 3.5, 6), v(8, 12, 1), leaf, GRASS),
		piece("Boca", v(3.4, 1.2, 0.4), v(0, 6, -3.05), rgb(24, 12, 30)),
		piece("Coracao", v(1.4, 1.4, 0.5), v(0, 3.8, -3.1), glow, NEON),
		jointed(piece("Braco", v(2, 2, 8), v(5.2, 8.5, -2.5), bark, WOOD), v(3.5, 8.5, 0)),
		jointed(piece("Braco2", v(2, 2, 8), v(-5.2, 8.5, -2.5), bark, WOOD), v(-3.5, 8.5, 0)),
		heldBy(piece("Garra", v(2.6, 1, 2.6), v(5.2, 8.5, -7.2), leaf, GRASS), "Braco"),
		heldBy(piece("Garra2", v(2.6, 1, 2.6), v(-5.2, 8.5, -7.2), leaf, GRASS), "Braco2"),
		piece("OlhoE", v(1.2, 0.7, 0.4), v(-1.7, 8.4, -3.1), glow, NEON),
		piece("OlhoD", v(1.2, 0.7, 0.4), v(1.7, 8.4, -3.1), glow, NEON),
	}
	local model = assemble("MaeRaiz", 0, v(7, 2, 6), list, true)
	for _, name in { "Tronco", "Base" } do
		(model:FindFirstChild(name) :: BasePart).CanCollide = true
	end
	return model
end

local function espantalho(): Model
	local straw, wood = rgb(214, 178, 92), rgb(110, 80, 52)
	local list = {
		piece("Estaca", v(0.6, 3, 0.6), v(0, 1.5, 0), wood, WOOD),
		piece("Saco", v(2, 2.2, 1.3), v(0, 3.4, 0), straw, Enum.Material.Fabric),
		piece("Travessa", v(3.8, 0.4, 0.4), v(0, 3.9, 0), wood, WOOD),
		piece("Cabeca", v(1.3, 1.3, 1.3), v(0, 5.2, 0), straw, Enum.Material.Fabric),
		piece("Chapeu", v(2.1, 0.3, 2.1), v(0, 5.95, 0), rgb(92, 60, 40), WOOD),
		piece("Alvo", v(0.9, 0.9, 0.2), v(0, 3.4, -0.72), rgb(190, 60, 60)),
	}
	return assemble("Espantalho", 0, v(2, 2, 1.4), list, true)
end

-- o que fecha uma passagem: ancorado, inteiro, some quando é cortado
local function wall(name: string, list: { Piece }): Model
	local model = assemble(name, 0, v(14, 2, 1.8), list, true)
	local root = model.PrimaryPart :: BasePart
	root.CanCollide = true
	root.Size = v(14, 7, 1.8)
	root.CFrame = CFrame.new(0, 3.5, 0)
	for _, motorOrWeld in model:GetDescendants() do
		if motorOrWeld:IsA("WeldConstraint") then
			local part = motorOrWeld.Part1 :: BasePart
			motorOrWeld:Destroy()
			part.Anchored = true
		end
	end
	return model
end

local function entulho(): Model
	local rock = rgb(104, 94, 90)
	return wall("Entulho", {
		piece("Pedra1", v(14, 3, 1.6), v(0, 1.5, 0), rock, Enum.Material.Rock),
		piece("Pedra2", v(9, 2.4, 1.8), v(-2, 4.1, 0), rgb(92, 82, 80), Enum.Material.Rock),
		piece("Pedra3", v(5, 2, 1.7), v(3, 6, 0), rock, Enum.Material.Rock),
		piece("Viga", v(1, 7, 1.9), v(-6, 3.5, 0), rgb(120, 86, 52), WOOD),
		piece("Brilho", v(0.5, 1.4, 0.3), v(1.4, 3.2, -0.95), rgb(108, 208, 232), NEON),
		piece("Brilho2", v(0.4, 1, 0.3), v(-3.4, 1.6, -0.95), rgb(108, 208, 232), NEON),
	})
end

local function cipoal(): Model
	local leaf = rgb(58, 104, 56)
	local list = {
		piece("Folhas", v(14, 7, 1.6), v(0, 3.5, 0), leaf, GRASS),
		piece("Cipo1", v(1, 7.6, 1.9), v(-4, 3.8, 0), rgb(90, 66, 42), WOOD),
		piece("Cipo2", v(1, 6.8, 1.9), v(1, 3.4, 0), rgb(90, 66, 42), WOOD),
		piece("Cipo3", v(1, 7.4, 1.9), v(4.6, 3.7, 0), rgb(90, 66, 42), WOOD),
		piece("Flor", v(0.5, 0.5, 0.3), v(-1.6, 4.6, -0.95), rgb(206, 150, 255), NEON),
		piece("Flor2", v(0.5, 0.5, 0.3), v(2.8, 2.4, -0.95), rgb(206, 150, 255), NEON),
	}
	return wall("Cipoal", list)
end

-- minas ---------------------------------------------------------------------
local crystal = rgb(108, 208, 232)

local function mineiro(): Model
	local bone, cloth, iron = rgb(214, 206, 188), rgb(92, 74, 60), rgb(128, 132, 142)
	local list = {
		piece("PernaE", v(0.55, 1.3, 0.55), v(-0.4, 0.65, 0), cloth, Enum.Material.Fabric),
		piece("PernaD", v(0.55, 1.3, 0.55), v(0.4, 0.65, 0), cloth, Enum.Material.Fabric),
		piece("Tronco", v(1.6, 1.6, 0.9), v(0, 2.1, 0), cloth, Enum.Material.Fabric),
		jointed(piece("Cabeca", v(1.1, 1.0, 1.0), v(0, 3.45, 0), bone), v(0, 2.95, 0)),
		heldBy(piece("Capacete", v(1.35, 0.5, 1.3), v(0, 4.1, 0), rgb(214, 170, 92), METAL), "Cabeca"),
		heldBy(piece("Lanterna", v(0.4, 0.4, 0.2), v(0, 4.1, -0.72), rgb(255, 236, 160), NEON), "Cabeca"),
		jointed(piece("Braco", v(0.45, 1.6, 0.45), v(1.05, 2.1, 0), bone), v(1.05, 2.8, 0)),
		heldBy(piece("Cabo", v(0.3, 0.3, 2.4), v(1.05, 1.35, -0.9), rgb(120, 86, 52), WOOD), "Braco"),
		heldBy(piece("Picareta", v(0.35, 1.8, 0.35), v(1.05, 1.35, -2), iron, METAL), "Braco"),
		piece("BracoE", v(0.45, 1.5, 0.45), v(-1.05, 2.15, 0), bone),
	}
	append(list, eyes(3.45, -0.52, 0.27, crystal, "Cabeca"))
	return assemble("Mineiro", 1.3, v(1.5, 1.6, 0.9), list, false)
end

local function atirador(): Model
	local stone, dark = rgb(112, 104, 108), rgb(74, 68, 76)
	local list = {
		piece("PernaE", v(0.7, 0.9, 0.7), v(-0.5, 0.45, 0), dark, Enum.Material.Rock),
		piece("PernaD", v(0.7, 0.9, 0.7), v(0.5, 0.45, 0), dark, Enum.Material.Rock),
		piece("Tronco", v(2, 1.5, 1.4), v(0, 1.65, 0), stone, Enum.Material.Rock),
		piece("Cristal1", v(0.5, 1.4, 0.5), v(-0.55, 2.9, 0.3), crystal, NEON),
		piece("Cristal2", v(0.4, 1, 0.4), v(0.5, 2.75, 0.4), crystal, NEON),
		jointed(piece("Cabeca", v(1.2, 0.9, 1.1), v(0, 2.85, -0.2), stone, Enum.Material.Rock), v(0, 2.4, 0)),
		jointed(piece("Braco", v(0.5, 1.3, 0.5), v(1.3, 1.8, 0), dark, Enum.Material.Rock), v(1.3, 2.35, 0)),
		heldBy(piece("Lasca", v(0.45, 0.45, 1.4), v(1.3, 1.15, -0.6), crystal, NEON), "Braco"),
		piece("BracoE", v(0.5, 1.3, 0.5), v(-1.3, 1.8, 0), dark, Enum.Material.Rock),
	}
	append(list, eyes(2.9, -0.78, 0.3, rgb(255, 196, 104), "Cabeca"))
	return assemble("Atirador", 0.9, v(2, 1.5, 1.3), list, false)
end

local function besouro(scale: number, name: string): Model
	local shell, leg = rgb(58, 66, 92), rgb(40, 38, 52)
	local list = {
		jointed(piece("Corpo", v(3, 1.6, 3.4) * scale, v(0, 1.2 * scale, 0), shell, METAL), v(0, 0, 0)),
		heldBy(piece("Cabeca", v(1.6, 1, 1) * scale, v(0, 1.1 * scale, -2.1 * scale), leg), "Corpo"),
		heldBy(piece("Espinho", v(0.6, 1.5, 0.6) * scale, v(0, 2.7 * scale, -0.3 * scale), crystal, NEON), "Corpo"),
		heldBy(piece("Espinho2", v(0.5, 1, 0.5) * scale, v(-0.8 * scale, 2.4 * scale, 0.7 * scale), crystal, NEON), "Corpo"),
		heldBy(piece("Espinho3", v(0.5, 1, 0.5) * scale, v(0.8 * scale, 2.4 * scale, 0.9 * scale), crystal, NEON), "Corpo"),
		heldBy(piece("PatasE", v(0.5, 0.6, 2.8) * scale, v(-1.7 * scale, 0.35 * scale, 0), leg), "Corpo"),
		heldBy(piece("PatasD", v(0.5, 0.6, 2.8) * scale, v(1.7 * scale, 0.35 * scale, 0), leg), "Corpo"),
	}
	append(list, eyes(1.25 * scale, -2.64 * scale, 0.45 * scale, rgb(255, 120, 90), "Corpo"))
	return assemble(name, 0.1, v(2.8, 1.8, 3) * scale, list, false)
end

local function capataz(): Model
	local iron, rust, brass = rgb(84, 80, 86), rgb(150, 86, 56), rgb(214, 170, 92)
	local list = {
		piece("PernaE", v(1.1, 2, 1.1), v(-0.7, 1, 0), iron, METAL),
		piece("PernaD", v(1.1, 2, 1.1), v(0.7, 1, 0), iron, METAL),
		piece("Peito", v(3.2, 2.6, 1.8), v(0, 3.3, 0), iron, METAL),
		piece("Avental", v(2.4, 2, 0.2), v(0, 2.7, -1), rust, Enum.Material.Fabric),
		jointed(piece("Cabeca", v(1.6, 1.5, 1.5), v(0, 5.45, 0), iron, METAL), v(0, 4.8, 0)),
		heldBy(piece("Capacete", v(2, 0.6, 2), v(0, 6.4, 0), brass, METAL), "Cabeca"),
		heldBy(piece("Lanterna", v(0.6, 0.6, 0.3), v(0, 6.4, -1.1), rgb(255, 236, 160), NEON), "Cabeca"),
		heldBy(piece("Fresta", v(1.2, 0.3, 0.15), v(0, 5.5, -0.78), rgb(255, 120, 60), NEON), "Cabeca"),
		jointed(piece("Braco", v(0.9, 2.4, 0.9), v(2.1, 3.3, 0), iron, METAL), v(2.1, 4.4, 0)),
		heldBy(piece("Cabo", v(0.4, 0.4, 3.6), v(2.1, 2.1, -1.6), rgb(96, 70, 48), WOOD), "Braco"),
		heldBy(piece("Marreta", v(1.6, 1.6, 1.4), v(2.1, 2.1, -3.8), rgb(128, 132, 142), METAL), "Braco"),
		piece("BracoE", v(0.9, 2.2, 0.9), v(-2.1, 3.3, 0), iron, METAL),
	}
	return assemble("Capataz", 2, v(2.6, 2.4, 1.5), list, false)
end

local function colosso(): Model
	local rock, dark = rgb(86, 80, 92), rgb(58, 52, 68)
	local list = {
		piece("Tronco", v(8, 9, 6), v(0, 6, 0), rock, Enum.Material.Rock),
		piece("Base", v(10, 3, 8), v(0, 1.5, 0), dark, Enum.Material.Rock),
		piece("OmbroE", v(4, 4, 5), v(-5.5, 10, 0), dark, Enum.Material.Rock),
		piece("OmbroD", v(4, 4, 5), v(5.5, 10, 0), dark, Enum.Material.Rock),
		piece("Cabeca", v(4, 3.4, 4), v(0, 12.6, -0.4), rock, Enum.Material.Rock),
		piece("Coroa", v(1.6, 4, 1.6), v(0, 15.8, 0), crystal, NEON),
		piece("PontaE", v(1.2, 3.2, 1.2), v(-5.6, 13.4, 0), crystal, NEON),
		piece("PontaD", v(1.2, 3.2, 1.2), v(5.6, 13.4, 0), crystal, NEON),
		piece("Coracao", v(2.2, 2.2, 0.5), v(0, 6, -3.1), crystal, NEON),
		piece("Rachadura", v(0.4, 4, 0.4), v(1.8, 7, -3.05), crystal, NEON),
		jointed(piece("Braco", v(2.4, 2.4, 8), v(5.6, 8, -2.5), rock, Enum.Material.Rock), v(4, 9, 0)),
		jointed(piece("Braco2", v(2.4, 2.4, 8), v(-5.6, 8, -2.5), rock, Enum.Material.Rock), v(-4, 9, 0)),
		heldBy(piece("Punho", v(3.6, 3.6, 3), v(5.6, 8, -7.4), dark, Enum.Material.Rock), "Braco"),
		heldBy(piece("Punho2", v(3.6, 3.6, 3), v(-5.6, 8, -7.4), dark, Enum.Material.Rock), "Braco2"),
		piece("OlhoE", v(0.9, 0.5, 0.3), v(-0.9, 12.8, -2.45), rgb(255, 196, 104), NEON),
		piece("OlhoD", v(0.9, 0.5, 0.3), v(0.9, 12.8, -2.45), rgb(255, 196, 104), NEON),
	}
	local model = assemble("Colosso", 0, v(8, 2, 6), list, true)
	for _, name in { "Tronco", "Base" } do
		(model:FindFirstChild(name) :: BasePart).CanCollide = true
	end
	return model
end

local builders: { [string]: () -> Model } = {
	cipo = cipo,
	arqueiro = arqueiro,
	gosma = function(): Model
		return gosma(1, "Gosma")
	end,
	gosminha = function(): Model
		return gosma(0.55, "Gosminha")
	end,
	cavaleiro = cavaleiro,
	maeraiz = maeraiz,
	espantalho = espantalho,
	cipoal = cipoal,
	mineiro = mineiro,
	atirador = atirador,
	besouro = function(): Model
		return besouro(1, "Besouro")
	end,
	caco = function(): Model
		return besouro(0.5, "Caco")
	end,
	capataz = capataz,
	colosso = colosso,
	entulho = entulho,
}

function Models.enemy(kind: string): Model
	local make = builders[kind]
	assert(make, "inimigo sem modelo: " .. kind)
	return make()
end

type Bit = { n: string, s: Vector3, o: Vector3, c: Color3, m: Enum.Material?, ball: boolean?, tilt: number? }

local steel, brass, leather = rgb(190, 200, 214), rgb(214, 170, 92), rgb(86, 58, 40)

local function bit(n: string, s: Vector3, o: Vector3, c: Color3, m: Enum.Material?): Bit
	return { n = n, s = s, o = o, c = c, m = m }
end

-- +Y aponta para a frente da mão; a primeira peça é o cabo, soldado na mão
local weapons: { [string]: (Color3) -> { Bit } } = {
	espada = function(tint)
		return {
			bit("Cabo", v(0.3, 1, 0.3), v(0, 0, 0), leather, WOOD),
			bit("Guarda", v(1.2, 0.25, 0.45), v(0, 0.62, 0), brass, METAL),
			bit("Fio", v(0.42, 2.9, 0.14), v(0, 2.2, 0), steel, METAL),
			bit("Ponta", v(0.22, 0.4, 0.14), v(0, 3.85, 0), steel, METAL),
			bit("Brilho", v(0.1, 2.4, 0.18), v(0, 2.1, 0), tint, NEON),
			bit("Pomo", v(0.45, 0.3, 0.45), v(0, -0.6, 0), brass, METAL),
		}
	end,
	espadao = function(tint)
		return {
			bit("Cabo", v(0.35, 1.5, 0.35), v(0, 0, 0), leather, WOOD),
			bit("Guarda", v(2, 0.35, 0.55), v(0, 0.9, 0), brass, METAL),
			bit("Fio", v(0.8, 4, 0.18), v(0, 3.05, 0), steel, METAL),
			bit("Ponta", v(0.45, 0.5, 0.18), v(0, 5.3, 0), steel, METAL),
			bit("Brilho", v(0.18, 3.4, 0.22), v(0, 2.9, 0), tint, NEON),
			bit("Pomo", v(0.55, 0.4, 0.55), v(0, -0.9, 0), brass, METAL),
		}
	end,
	adaga = function(tint)
		return {
			bit("Cabo", v(0.25, 0.8, 0.25), v(0, 0, 0), leather, WOOD),
			bit("Guarda", v(0.8, 0.2, 0.35), v(0, 0.48, 0), brass, METAL),
			bit("Fio", v(0.34, 1.4, 0.12), v(0, 1.28, 0), steel, METAL),
			bit("Ponta", v(0.16, 0.35, 0.12), v(0, 2.15, 0), steel, METAL),
			bit("Brilho", v(0.08, 1.1, 0.16), v(0, 1.2, 0), tint, NEON),
		}
	end,
	lanca = function(tint)
		return {
			bit("Cabo", v(0.25, 5, 0.25), v(0, 0.8, 0), rgb(120, 86, 52), WOOD),
			bit("Anel", v(0.45, 0.3, 0.45), v(0, 3.3, 0), brass, METAL),
			bit("Fita", v(0.7, 0.5, 0.1), v(0.35, 3, 0), tint, nil),
			bit("Folha", v(0.55, 1.1, 0.14), v(0, 4, 0), steel, METAL),
			bit("Ponta", v(0.24, 0.5, 0.14), v(0, 4.75, 0), steel, METAL),
			bit("Brilho", v(0.1, 0.9, 0.18), v(0, 4, 0), tint, NEON),
		}
	end,
	machado = function(tint)
		return {
			bit("Cabo", v(0.3, 3.4, 0.3), v(0, 0.9, 0), leather, WOOD),
			bit("Cabeca", v(1.2, 1, 0.3), v(0.6, 2.2, 0), steel, METAL),
			bit("Corte", v(0.3, 1.6, 0.22), v(1.3, 2.2, 0), steel, METAL),
			bit("Costas", v(0.5, 0.5, 0.3), v(-0.35, 2.2, 0), steel, METAL),
			bit("Brilho", v(0.9, 0.16, 0.34), v(0.6, 2.2, 0), tint, NEON),
		}
	end,
	arco = function(tint)
		local upper = bit("BracoA", v(0.22, 0.24, 1.5), v(0, 0.12, 0.95), rgb(120, 86, 52), WOOD)
		local lower = bit("BracoB", v(0.22, 0.24, 1.5), v(0, 0.12, -0.95), rgb(120, 86, 52), WOOD)
		upper.tilt, lower.tilt = 0.28, -0.28
		return {
			bit("Cabo", v(0.32, 0.4, 0.6), v(0, 0.3, 0), leather, WOOD),
			upper,
			lower,
			bit("PontaA", v(0.28, 0.28, 0.28), v(0, -0.1, 1.7), tint, NEON),
			bit("PontaB", v(0.28, 0.28, 0.28), v(0, -0.1, -1.7), tint, NEON),
			bit("Corda", v(0.06, 0.06, 3.3), v(0, -0.15, 0), rgb(232, 226, 210), nil),
		}
	end,
	cajado = function(tint)
		local orb = bit("Orbe", v(0.9, 0.9, 0.9), v(0, 3.4, 0), tint, NEON)
		orb.ball = true
		return {
			bit("Cabo", v(0.28, 4.2, 0.28), v(0, 0.8, 0), rgb(92, 66, 44), WOOD),
			bit("Garra", v(0.9, 0.2, 0.9), v(0, 2.9, 0), brass, METAL),
			orb,
			bit("Pomo", v(0.4, 0.4, 0.4), v(0, -1.4, 0), brass, METAL),
		}
	end,
	manopla = function(tint)
		return {
			bit("Cabo", v(1.15, 1.1, 1.15), v(0, 0, 0), rgb(98, 104, 120), METAL),
			bit("Punho", v(1.3, 0.35, 1.3), v(0, -0.6, 0), brass, METAL),
			bit("Placa", v(1.25, 0.3, 1.0), v(0, 0.6, 0), steel, METAL),
			bit("CravoA", v(0.25, 0.4, 0.25), v(-0.3, 0.85, 0), tint, NEON),
			bit("CravoB", v(0.25, 0.4, 0.25), v(0.3, 0.85, 0), tint, NEON),
		}
	end,
}

function Models.weapon(kind: string, tint: Color3): Model
	local model = Build.model(nil, "Arma")
	local make = weapons[kind] or weapons.espada
	local handle: Part? = nil
	for _, piece in make(tint) do
		local part = Instance.new("Part")
		part.Name = if handle then piece.n else "Cabo"
		part.Size = piece.s
		part.CFrame = CFrame.new(piece.o) * CFrame.Angles(piece.tilt or 0, 0, 0)
		part.Color = piece.c
		part.Material = piece.m or Enum.Material.SmoothPlastic
		if piece.ball then
			part.Shape = Enum.PartType.Ball
		end
		part.CanCollide = false
		part.CanQuery = false
		part.Massless = true
		part.Parent = model
		if handle then
			local weld = Instance.new("WeldConstraint")
			weld.Part0 = handle
			weld.Part1 = part
			weld.Parent = part
		else
			handle = part
		end
	end
	model.PrimaryPart = handle
	return model
end

-- NPCs da vila: parados, ancorados
function Models.npc(name: string, coat: Color3, trim: Color3, hat: Color3): Model
	local model = Build.model(nil, name)
	local skin = rgb(176, 122, 88)
	local function add(partName: string, size: Vector3, at: Vector3, color: Color3): Part
		return Build.part(model, partName, size, CFrame.new(at), color, nil, { CanCollide = false })
	end
	add("PernaE", v(0.8, 2, 0.8), v(-0.45, 1, 0), rgb(60, 48, 44))
	add("PernaD", v(0.8, 2, 0.8), v(0.45, 1, 0), rgb(60, 48, 44))
	local torso = add("Tronco", v(2, 2, 1.1), v(0, 3, 0), coat)
	add("Faixa", v(2.1, 0.35, 1.2), v(0, 2.4, 0), trim)
	add("BracoE", v(0.6, 1.9, 0.6), v(-1.3, 3, 0), coat)
	add("BracoD", v(0.6, 1.9, 0.6), v(1.3, 3, 0), coat)
	add("Cabeca", v(1.3, 1.2, 1.2), v(0, 4.6, 0), skin)
	add("Chapeu", v(1.6, 0.5, 1.5), v(0, 5.4, 0), hat)
	add("OlhoE", v(0.18, 0.18, 0.1), v(-0.28, 4.7, -0.62), rgb(30, 22, 20))
	add("OlhoD", v(0.18, 0.18, 0.1), v(0.28, 4.7, -0.62), rgb(30, 22, 20))
	model.PrimaryPart = torso
	return model
end

return Models
