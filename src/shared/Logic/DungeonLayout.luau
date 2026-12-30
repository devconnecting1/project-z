--!strict
--[[
@nome DungeonLayout
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > DungeonLayout
@etapa 3
@depende Config.DungeonConfig
@testar Entrar várias vezes: os grupos, os obstáculos e o lado das salas laterais mudam. Testes da CI.
@esperado A mesma semente gera a mesma masmorra; todas as salas se ligam; nada bloqueia as portas.
]]
local DungeonConfig = require(script.Parent.Parent.Config.DungeonConfig)

export type Spawn = { kind: string, x: number, z: number }
export type Obstacle = { x: number, z: number, size: number, height: number }
export type Room = {
	id: string,
	kind: string,
	gx: number,
	gz: number,
	links: { string },
	enemies: { Spawn },
	obstacles: { Obstacle },
	event: string?,
}
export type Layout = { seed: number, world: string, rooms: { Room }, byId: { [string]: Room }, side: number }

local DungeonLayout = {}

function DungeonLayout.random(seed: number): () -> number
	local state = math.floor(seed) % 2147483647
	if state <= 0 then
		state += 2147483646
	end
	return function(): number
		state = (state * 48271) % 2147483647
		return (state - 1) / 2147483646
	end
end

local function between(random: () -> number, low: number, high: number): number
	return low + random() * (high - low)
end

local function cornersOnly(x: number, z: number): boolean
	-- |x| < 9 e |z| < 9 são os corredores entre as portas
	return math.abs(x) > 9 and math.abs(z) > 9
end

local function awayFromEntry(_x: number, z: number): boolean
	return z < 8
end

local function freeSpot(
	random: () -> number,
	taken: { { x: number, z: number } },
	spread: number,
	accept: (number, number) -> boolean
): (number, number)
	local x, z = if accept == cornersOnly then 20 else 0, -18
	for _ = 1, 60 do
		local tryX = between(random, -22, 22)
		local tryZ = between(random, -22, 22)
		local clear = accept(tryX, tryZ)
		for _, other in taken do
			if (other.x - tryX) ^ 2 + (other.z - tryZ) ^ 2 < spread * spread then
				clear = false
				break
			end
		end
		if clear then
			x, z = tryX, tryZ
			break
		end
	end
	table.insert(taken, { x = x, z = z })
	return x, z
end

local function obstacles(random: () -> number, taken: { { x: number, z: number } }, count: number): { Obstacle }
	local list: { Obstacle } = {}
	for _ = 1, count do
		local x, z = freeSpot(random, taken, 10, cornersOnly)
		table.insert(list, { x = x, z = z, size = between(random, 3, 5.5), height = between(random, 2.5, 5) })
	end
	return list
end

local function group(random: () -> number, variants: { { [string]: number } }, taken: { { x: number, z: number } }): { Spawn }
	local variant = variants[math.floor(random() * #variants) + 1]
	-- ordem fixa: a ordem de um mapa em Luau não é garantida
	local kinds: { string } = {}
	for kind in variant do
		table.insert(kinds, kind)
	end
	table.sort(kinds)
	local list: { Spawn } = {}
	for _, kind in kinds do
		for _ = 1, variant[kind] do
			local x, z = freeSpot(random, taken, 6, awayFromEntry)
			table.insert(list, { kind = kind, x = x, z = z })
		end
	end
	return list
end

local function link(a: Room, b: Room)
	table.insert(a.links, b.id)
	table.insert(b.links, a.id)
end

function DungeonLayout.generate(seed: number, worldId: string?): Layout
	local world = DungeonConfig.Worlds[worldId or "floresta"]
	local random = DungeonLayout.random(seed)
	local side = if random() < 0.5 then -1 else 1
	local rooms: { Room } = {}
	local byId: { [string]: Room } = {}

	local function room(id: string, kind: string, gx: number, gz: number): Room
		local value: Room = { id = id, kind = kind, gx = gx, gz = gz, links = {}, enemies = {}, obstacles = {}, event = nil }
		table.insert(rooms, value)
		byId[id] = value
		return value
	end

	local entrance = room("entrada", "entrance", 0, 0)
	local grove = room("bosque", "combat", 0, 1)
	local treasure = room("tesouro", "treasure", side, 1)
	local thorns = room("espinhos", "trap", 0, 2)
	local glade = room("clareira", "combat", 0, 3)
	local secret = room("segredo", "secret", -side, 3)
	local guardian = room("guardiao", "miniboss", 0, 4)
	local boss = room("raiz", "boss", 0, 5)

	link(entrance, grove)
	link(grove, treasure)
	link(grove, thorns)
	link(thorns, glade)
	link(glade, secret)
	link(glade, guardian)
	link(guardian, boss)

	local taken: { { x: number, z: number } } = {}
	grove.obstacles = obstacles(random, taken, 3 + math.floor(random() * 3))
	grove.enemies = group(random, world.combatA, taken)
	taken = {}
	glade.obstacles = obstacles(random, taken, 3 + math.floor(random() * 3))
	glade.enemies = group(random, world.combatB, taken)
	guardian.enemies = { { kind = world.miniboss, x = 0, z = -10 } }
	boss.enemies = { { kind = world.boss, x = 0, z = -16 } }
	treasure.event = if random() < 0.5 then "altar" else "chest"
	secret.event = "chest"

	return { seed = seed, world = world.id, rooms = rooms, byId = byId, side = side }
end

return DungeonLayout
