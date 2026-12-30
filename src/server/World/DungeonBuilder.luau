--!strict
--[[
@nome DungeonBuilder
@tipo ModuleScript
@local ServerScriptService > Server > World > DungeonBuilder
@etapa 3
@depende World.Build, Logic.DungeonLayout, Config.DungeonConfig
@testar Entrar por um portal da floresta e um das minas e comparar.
@esperado Salas ligadas por passagens, portões que fecham no combate, armadilhas, obstáculos e árvores em volta.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local DungeonConfig = require(Shared.Config.DungeonConfig)
local DungeonLayout = require(Shared.Logic.DungeonLayout)
local Build = require(script.Parent.Build)

export type Gate = { a: string, b: string, part: Part, secret: boolean, position: Vector3, alongX: boolean }
export type Built = {
	folder: Folder,
	centers: { [string]: Vector3 },
	gates: { Gate },
	plates: { Part },
	entry: CFrame,
}

local rgb = Color3.fromRGB
local v = Vector3.new
local WOOD = Enum.Material.Wood
local GRASS = Enum.Material.Grass
local ROCK = Enum.Material.Rock
local NEON = Enum.Material.Neon

local WALL_HEIGHT = 7
local DOOR = 14

local FLOORS: { [string]: Color3 } = {
	entrance = rgb(84, 96, 74),
	combat = rgb(58, 86, 60),
	trap = rgb(88, 76, 62),
	treasure = rgb(96, 88, 62),
	secret = rgb(64, 68, 96),
	miniboss = rgb(66, 70, 62),
	boss = rgb(52, 46, 66),
}

type Theme = {
	floors: { [string]: Color3 },
	ground: Enum.Material,
	wall: Color3,
	trim: Color3,
	trimMaterial: Enum.Material,
	block: Color3,
	blockMaterial: Enum.Material,
	cap: Color3,
	capMaterial: Enum.Material,
	glows: { Color3 },
	bossGlow: Color3,
}

local THEMES: { [string]: Theme } = {
	floresta = {
		floors = FLOORS,
		ground = GRASS,
		wall = rgb(70, 60, 52),
		trim = rgb(52, 92, 58),
		trimMaterial = GRASS,
		block = rgb(92, 66, 46),
		blockMaterial = WOOD,
		cap = rgb(70, 118, 66),
		capMaterial = GRASS,
		glows = { rgb(96, 224, 200), rgb(255, 176, 92) },
		bossGlow = rgb(188, 96, 255),
	},
	minas = {
		floors = {
			entrance = rgb(96, 84, 72),
			combat = rgb(80, 72, 68),
			trap = rgb(94, 72, 56),
			treasure = rgb(106, 92, 60),
			secret = rgb(60, 68, 100),
			miniboss = rgb(72, 62, 60),
			boss = rgb(46, 46, 68),
		},
		ground = Enum.Material.Slate,
		wall = rgb(76, 66, 60),
		trim = rgb(124, 88, 56),
		trimMaterial = WOOD,
		block = rgb(108, 100, 98),
		blockMaterial = ROCK,
		cap = rgb(108, 208, 232),
		capMaterial = NEON,
		glows = { rgb(108, 208, 232), rgb(255, 176, 92) },
		bossGlow = rgb(120, 150, 255),
	},
}

local DungeonBuilder = {}

local function mushroom(folder: Instance, at: Vector3, color: Color3)
	Build.part(folder, "Pe", v(0.5, 1.4, 0.5), CFrame.new(at + v(0, 0.7, 0)), rgb(214, 204, 186), nil, { CanCollide = false })
	local cap = Build.part(folder, "Chapeu", v(1.8, 0.7, 1.8), CFrame.new(at + v(0, 1.7, 0)), color, NEON, { CanCollide = false })
	Build.light(cap, color, 14, 1.2)
end

local function outsideTree(folder: Instance, at: Vector3, height: number)
	Build.part(
		folder,
		"Caule",
		v(2, height, 2),
		CFrame.new(at + v(0, height / 2, 0)),
		rgb(56, 40, 36),
		WOOD,
		{ CanCollide = false }
	)
	Build.part(folder, "Copa", v(8, 4, 8), CFrame.new(at + v(0, height + 1, 0)), rgb(36, 64, 52), GRASS, { CanCollide = false })
end

-- fora das paredes das minas: rocha empilhada e veios de cristal
local function outsideRock(folder: Instance, at: Vector3, height: number)
	Build.part(
		folder,
		"Rocha",
		v(7, height, 7),
		CFrame.new(at + v(0, height / 2, 0)),
		rgb(62, 54, 52),
		ROCK,
		{ CanCollide = false }
	)
	Build.part(
		folder,
		"Veio",
		v(1.4, 2.6, 1.4),
		CFrame.new(at + v(0, height + 1, 0)) * CFrame.Angles(0.3, 0.6, 0.2),
		rgb(108, 208, 232),
		NEON,
		{ CanCollide = false }
	)
end

-- um lado da sala: parede inteira ou duas metades com o vão da porta
local function side(folder: Instance, theme: Theme, center: Vector3, dx: number, dz: number, open: boolean)
	local half = DungeonConfig.RoomSize / 2
	local color = theme.wall
	local function segment(from: number, to: number)
		local length = to - from
		local mid = (from + to) / 2
		local size = if dx ~= 0 then v(2, WALL_HEIGHT, length) else v(length, WALL_HEIGHT, 2)
		local offset = if dx ~= 0 then v(dx * (half + 1), WALL_HEIGHT / 2, mid) else v(mid, WALL_HEIGHT / 2, dz * (half + 1))
		Build.part(folder, "Muro", size, CFrame.new(center + offset), color, ROCK)
		local top = if dx ~= 0 then v(2.6, 1, length) else v(length, 1, 2.6)
		local above = CFrame.new(center + offset + v(0, WALL_HEIGHT / 2 + 0.4, 0))
		Build.part(folder, "Hera", top, above, theme.trim, theme.trimMaterial)
	end
	if open then
		segment(-half, -DOOR / 2)
		segment(DOOR / 2, half)
	else
		segment(-half, half)
	end
end

function DungeonBuilder.centerOf(origin: Vector3, room: DungeonLayout.Room): Vector3
	return origin + v(room.gx * DungeonConfig.CellSize, 0, -room.gz * DungeonConfig.CellSize)
end

function DungeonBuilder.build(layout: DungeonLayout.Layout, origin: Vector3): Built
	local folder = Build.folder(workspace, "Masmorra")
	local half = DungeonConfig.RoomSize / 2
	local centers: { [string]: Vector3 } = {}
	local gates: { Gate } = {}
	local plates: { Part } = {}
	local random = DungeonLayout.random(layout.seed + 7)
	local theme = THEMES[layout.world] or THEMES.floresta
	local mine = layout.world == "minas"

	for _, room in layout.rooms do
		local center = DungeonBuilder.centerOf(origin, room)
		centers[room.id] = center
		local floor = theme.floors[room.kind] or theme.floors.combat
		Build.part(folder, "Piso", v(half * 2 + 4, 4, half * 2 + 4), CFrame.new(center + v(0, -2, 0)), floor, theme.ground)
		-- manchas no chão, para não ficar uma placa lisa
		for _ = 1, 14 do
			local x, z = (random() - 0.5) * (half * 2 - 8), (random() - 0.5) * (half * 2 - 8)
			local tone = floor:Lerp(rgb(0, 0, 0), 0.12 + random() * 0.14)
			Build.part(
				folder,
				"Mancha",
				v(3 + random() * 5, 0.1, 3 + random() * 5),
				CFrame.new(center + v(x, 0.02 + random() * 0.04, z)),
				tone,
				theme.ground,
				{ CanCollide = false }
			)
		end
		-- os trilhos que os mineiros deixaram
		if mine and room.kind ~= "boss" then
			for _, x in { -2, 2 } do
				Build.part(
					folder,
					"Trilho",
					v(0.4, 0.2, half * 2),
					CFrame.new(center + v(x, 0.12, 0)),
					rgb(150, 150, 160),
					Enum.Material.Metal,
					{ CanCollide = false }
				)
			end
		end

		local open = { e = false, w = false, n = false, s = false }
		for _, otherId in room.links do
			local other = layout.byId[otherId]
			if other.gx > room.gx then
				open.e = true
			elseif other.gx < room.gx then
				open.w = true
			elseif other.gz > room.gz then
				open.n = true
			else
				open.s = true
			end
		end
		side(folder, theme, center, 1, 0, open.e)
		side(folder, theme, center, -1, 0, open.w)
		side(folder, theme, center, 0, -1, open.n)
		side(folder, theme, center, 0, 1, open.s)

		for _, obstacle in room.obstacles do
			local at = center + v(obstacle.x, obstacle.height / 2, obstacle.z)
			local size = v(obstacle.size, obstacle.height, obstacle.size)
			Build.part(folder, "Toco", size, CFrame.new(at), theme.block, theme.blockMaterial)
			-- musgo na floresta; na mina, um veio de cristal menor por cima
			local lid = if mine then obstacle.size * 0.45 else obstacle.size + 0.4
			Build.part(
				folder,
				"Musgo",
				v(lid, if mine then 1 else 0.5, lid),
				CFrame.new(at + v(0, obstacle.height / 2, 0)),
				theme.cap,
				theme.capMaterial
			)
		end

		for _, corner in { v(1, 0, 1), v(-1, 0, 1), v(1, 0, -1), v(-1, 0, -1) } do
			local color = if room.kind == "boss" then theme.bossGlow elseif random() < 0.5 then theme.glows[1] else theme.glows[2]
			mushroom(folder, center + corner * (half - 3), color)
		end
		local outside: (Instance, Vector3, number) -> () = if mine then outsideRock else outsideTree
		for step = -1, 1 do
			if not open.e then
				outside(folder, center + v(half + 7, 0, step * 20 + random() * 5), 9 + random() * 5)
			end
			if not open.w then
				outside(folder, center + v(-half - 7, 0, step * 20 + random() * 5), 9 + random() * 5)
			end
		end

		if room.kind == "trap" then
			for row = -1, 1 do
				for column = -2, 2 do
					local plate = Build.part(
						folder,
						"Espinhos",
						v(8, 0.3, 6),
						CFrame.new(center + v(column * 11, 0.2, row * 15)),
						rgb(70, 62, 70),
						Enum.Material.Metal,
						{ CanCollide = false }
					)
					plate:SetAttribute("Row", row + 2)
					table.insert(plates, plate)
				end
			end
		end
	end

	-- passagens e portões: um por ligação
	local done: { [string]: boolean } = {}
	for _, room in layout.rooms do
		for _, otherId in room.links do
			local key = if room.id < otherId then room.id .. otherId else otherId .. room.id
			if not done[key] then
				done[key] = true
				local a, b = centers[room.id], centers[otherId]
				local middle = (a + b) / 2
				local alongX = math.abs(a.X - b.X) > 1
				local gap = DungeonConfig.CellSize - DungeonConfig.RoomSize
				local size = if alongX then v(gap + 2, 4, DOOR) else v(DOOR, 4, gap + 2)
				Build.part(folder, "Passagem", size, CFrame.new(middle + v(0, -2, 0)), rgb(110, 96, 76), Enum.Material.Ground)
				for _, edge in { -1, 1 } do
					local offset = if alongX
						then v(0, WALL_HEIGHT / 2, edge * (DOOR / 2 + 1))
						else v(edge * (DOOR / 2 + 1), WALL_HEIGHT / 2, 0)
					local post = if alongX then v(gap, WALL_HEIGHT, 2) else v(2, WALL_HEIGHT, gap)
					Build.part(folder, "Batente", post, CFrame.new(middle + offset), theme.wall, ROCK)
				end
				local secret = layout.byId[otherId].kind == "secret" or room.kind == "secret"
				local gateSize = if alongX then v(1.2, WALL_HEIGHT, DOOR) else v(DOOR, WALL_HEIGHT, 1.2)
				local gate = Build.part(
					folder,
					"Portao",
					gateSize,
					CFrame.new(middle + v(0, WALL_HEIGHT / 2, 0)),
					rgb(150, 80, 210),
					NEON,
					{
						Transparency = 1,
						CanCollide = false,
						CanQuery = false,
					}
				)
				table.insert(
					gates,
					{ a = room.id, b = otherId, part = gate, secret = secret, position = middle, alongX = alongX }
				)
			end
		end
	end

	local entry = CFrame.lookAt(centers.entrada + v(0, 4, 14), centers.entrada + v(0, 4, -20))
	return { folder = folder, centers = centers, gates = gates, plates = plates, entry = entry }
end

function DungeonBuilder.setGate(gate: Gate, closed: boolean)
	gate.part.Transparency = if closed then 0.35 else 1
	gate.part.CanCollide = closed
end

function DungeonBuilder.chest(folder: Instance, at: Vector3): ProximityPrompt
	local base = Build.part(folder, "Bau", v(4, 2, 2.6), CFrame.new(at + v(0, 1, 0)), rgb(126, 82, 46), WOOD)
	Build.part(folder, "BauTampa", v(4.2, 1, 2.8), CFrame.new(at + v(0, 2.4, 0)), rgb(150, 100, 56), WOOD)
	Build.part(folder, "BauFerro", v(0.5, 3.1, 2.9), CFrame.new(at + v(0, 1.55, 0)), rgb(214, 170, 92), Enum.Material.Metal)
	Build.light(base, rgb(255, 200, 110), 12, 1.5)
	return Build.prompt(base, "Abrir", "Baú", 0.4)
end

function DungeonBuilder.altar(folder: Instance, at: Vector3): ProximityPrompt
	local base = Build.part(folder, "Altar", v(5, 2.4, 3), CFrame.new(at + v(0, 1.2, 0)), rgb(72, 58, 92), ROCK)
	local orb = Build.part(
		folder,
		"Orbe",
		v(1.6, 1.6, 1.6),
		CFrame.new(at + v(0, 4.4, 0)),
		rgb(188, 96, 255),
		NEON,
		{ CanCollide = false }
	)
	Build.light(orb, rgb(188, 96, 255), 20, 2)
	Build.sign(orb, "Altar do Eclipse", rgb(226, 190, 255), 2.6)
	return Build.prompt(base, "Trocar vida por bênção", "Altar do Eclipse", 1)
end

return DungeonBuilder
