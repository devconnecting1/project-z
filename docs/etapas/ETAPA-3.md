# Etapa 3: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Config > DungeonConfig
2. ReplicatedStorage > Shared > Config > EnemyConfig
3. ReplicatedStorage > Shared > Config > UpgradeConfig
4. ReplicatedStorage > Shared > Logic > DungeonLayout
5. ReplicatedStorage > Shared > Logic > UpgradeRoller
6. ServerScriptService > Server > Behaviors > Archer
7. ServerScriptService > Server > Behaviors > Knight
8. ServerScriptService > Server > Behaviors > Melee
9. ServerScriptService > Server > Behaviors > RootMother
10. ServerScriptService > Server > Behaviors > Slime
11. ServerScriptService > Server > Services > DungeonService
12. ServerScriptService > Server > Services > EnemyService
13. ServerScriptService > Server > World > DungeonBuilder
14. ServerScriptService > Server > World > Models

---

## DungeonConfig

1. **Nome:** DungeonConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > DungeonConfig
4. **Código completo** (`src/shared/Config/DungeonConfig.luau`):

```lua
--!strict
--[[
@nome DungeonConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > DungeonConfig
@etapa 3
@depende (nada)
@testar Entrar por cada portal; comparar Normal e Sombrio; nas Minas, com menos de 5 de nível.
@esperado Grupos de inimigos, armadilhas, baú, altar, reviver e dificuldades seguem estes valores.
]]
export type Difficulty = { id: string, name: string, hp: number, damage: number, reward: number }
export type Spawn = { [string]: number }
export type World = {
	id: string,
	name: string,
	level: number, -- nível mínimo para entrar
	itemBonus: number, -- os itens caem alguns níveis acima
	combatA: { Spawn },
	combatB: { Spawn },
	miniboss: string,
	boss: string,
	barrier: string, -- o que fecha a passagem secreta
	goal: string,
	minibossHint: string,
	bossHint: string,
	bossTitle: string,
	victory: string,
	defeat: string,
}
export type Portal = { world: string, difficulty: string }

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

local worlds: { [string]: World } = {
	floresta = {
		id = "floresta",
		name = "Floresta Esquecida",
		level = 1,
		itemBonus = 0,
		combatA = combatA,
		combatB = combatB,
		miniboss = "cavaleiro",
		boss = "maeraiz",
		barrier = "cipoal",
		goal = "Avance pela floresta",
		minibossHint = "Derrote o Cavaleiro Musgoso",
		bossHint = "Derrote a Mãe-Raiz",
		bossTitle = "Mãe-Raiz",
		victory = "A Mãe-Raiz caiu!",
		defeat = "A floresta venceu desta vez",
	},
	minas = {
		id = "minas",
		name = "Minas Abandonadas",
		level = 5,
		itemBonus = 3,
		combatA = {
			{ mineiro = 3, atirador = 1 },
			{ mineiro = 2, besouro = 1, atirador = 1 },
			{ mineiro = 2, besouro = 2 },
		},
		combatB = {
			{ mineiro = 3, atirador = 2 },
			{ besouro = 2, atirador = 2 },
			{ mineiro = 4, besouro = 1 },
		},
		miniboss = "capataz",
		boss = "colosso",
		barrier = "entulho",
		goal = "Desça pelos túneis",
		minibossHint = "Derrote o Capataz de Ferro",
		bossHint = "Derrote o Colosso de Cristal",
		bossTitle = "Colosso de Cristal",
		victory = "O Colosso se despedaçou!",
		defeat = "As minas venceram desta vez",
	},
}

-- cada círculo na vila leva a um mundo numa dificuldade
local portals: { [string]: Portal } = {
	normal = { world = "floresta", difficulty = "normal" },
	sombrio = { world = "floresta", difficulty = "sombrio" },
	minas = { world = "minas", difficulty = "normal" },
	minas_sombrio = { world = "minas", difficulty = "sombrio" },
}

return {
	Worlds = worlds,
	Portals = portals,
	Difficulties = difficulties,
	PartyHpPerExtra = 0.6,
	PartyDamagePerExtra = 0.1,
	MaxParty = 4,
	PortalCountdown = 8,
	RoomSize = 60,
	CellSize = 66,
	Slots = 6,
	SlotSpacing = 900,
	Trap = { damage = 14, period = 3.0, warn = 0.8, up = 0.5 },
	Chest = { goldMin = 35, goldMax = 70, crystalChance = 0.25, heal = 0.35 },
	Altar = { hpCost = 0.25 },
	Downed = { seconds = 20, reviveHold = 2.5, reviveHp = 0.4 },
	UpgradeSeconds = 30,
	ReturnSeconds = 20,
}
```

5. **Dependências:** (nada)
6. **Como testar:** Entrar por cada portal; comparar Normal e Sombrio; nas Minas, com menos de 5 de nível.
7. **Resultado esperado:** Grupos de inimigos, armadilhas, baú, altar, reviver e dificuldades seguem estes valores.

---

## EnemyConfig

1. **Nome:** EnemyConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > EnemyConfig
4. **Código completo** (`src/shared/Config/EnemyConfig.luau`):

```lua
--!strict
--[[
@nome EnemyConfig
@tipo ModuleScript
@local ReplicatedStorage > Shared > Config > EnemyConfig
@etapa 3
@depende (nada)
@testar Entrar na Floresta Esquecida e nas Minas Abandonadas e lutar contra cada tipo.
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
	-- chefe: quem ele chama e o que avisa
	summon: string?,
	summonText: string?,
	enrageText: string?,
	boss: boolean?,
	miniBoss: boolean?,
	passive: boolean?,
}

local Enemies: { [string]: EnemyDef } = {
	cipo = {
		id = "cipo",
		name = "Cipó-Vivo",
		behavior = "melee",
		hp = 46,
		damage = 9,
		speed = 12,
		radius = 1.6,
		detect = 48,
		attackRange = 4,
		windup = 0.55,
		recover = 0.8,
		xp = 12,
		gold = 5,
	},
	arqueiro = {
		id = "arqueiro",
		name = "Arqueiro Oco",
		behavior = "archer",
		hp = 34,
		damage = 8,
		speed = 10,
		radius = 1.5,
		detect = 60,
		attackRange = 36,
		windup = 0.85,
		recover = 1.3,
		xp = 14,
		gold = 7,
		keepAway = 16,
		projectileSpeed = 48,
	},
	gosma = {
		id = "gosma",
		name = "Gosma de Breu",
		behavior = "slime",
		hp = 56,
		damage = 11,
		speed = 9,
		radius = 2.2,
		detect = 42,
		attackRange = 4,
		windup = 0.5,
		recover = 0.9,
		xp = 14,
		gold = 6,
		splitInto = "gosminha",
		splitCount = 2,
	},
	gosminha = {
		id = "gosminha",
		name = "Gosminha",
		behavior = "slime",
		hp = 18,
		damage = 6,
		speed = 12,
		radius = 1.2,
		detect = 60,
		attackRange = 2.5,
		windup = 0.4,
		recover = 0.8,
		xp = 4,
		gold = 2,
	},
	cavaleiro = {
		id = "cavaleiro",
		name = "Cavaleiro Musgoso",
		behavior = "knight",
		hp = 340,
		damage = 18,
		speed = 10,
		radius = 2.4,
		detect = 70,
		attackRange = 6,
		windup = 0.7,
		recover = 1.1,
		xp = 90,
		gold = 60,
		miniBoss = true,
	},
	maeraiz = {
		id = "maeraiz",
		name = "Mãe-Raiz",
		behavior = "rootmother",
		hp = 1100,
		damage = 20,
		speed = 0,
		radius = 5.5,
		detect = 90,
		attackRange = 11,
		windup = 1.0,
		recover = 1.4,
		xp = 320,
		gold = 180,
		crystals = 3,
		boss = true,
		summon = "cipo",
		summonText = "A Mãe-Raiz chama os brotos!",
		enrageText = "A Mãe-Raiz desperta de vez!",
	},
	mineiro = {
		id = "mineiro",
		name = "Mineiro Oco",
		behavior = "melee",
		hp = 74,
		damage = 14,
		speed = 11,
		radius = 1.6,
		detect = 48,
		attackRange = 4.5,
		windup = 0.6,
		recover = 0.8,
		xp = 22,
		gold = 9,
	},
	atirador = {
		id = "atirador",
		name = "Atirador de Cristal",
		behavior = "archer",
		hp = 54,
		damage = 13,
		speed = 9,
		radius = 1.6,
		detect = 60,
		attackRange = 34,
		windup = 0.9,
		recover = 1.4,
		xp = 24,
		gold = 11,
		keepAway = 16,
		projectileSpeed = 54,
	},
	besouro = {
		id = "besouro",
		name = "Besouro de Cristal",
		behavior = "slime",
		hp = 92,
		damage = 16,
		speed = 9,
		radius = 2.2,
		detect = 42,
		attackRange = 4,
		windup = 0.55,
		recover = 0.9,
		xp = 26,
		gold = 10,
		splitInto = "caco",
		splitCount = 2,
	},
	caco = {
		id = "caco",
		name = "Caco Vivo",
		behavior = "slime",
		hp = 28,
		damage = 9,
		speed = 13,
		radius = 1.2,
		detect = 60,
		attackRange = 2.5,
		windup = 0.4,
		recover = 0.8,
		xp = 6,
		gold = 3,
	},
	capataz = {
		id = "capataz",
		name = "Capataz de Ferro",
		behavior = "knight",
		hp = 620,
		damage = 25,
		speed = 10,
		radius = 2.4,
		detect = 70,
		attackRange = 6,
		windup = 0.65,
		recover = 1.0,
		xp = 170,
		gold = 110,
		miniBoss = true,
	},
	colosso = {
		id = "colosso",
		name = "Colosso de Cristal",
		behavior = "rootmother",
		hp = 2000,
		damage = 28,
		speed = 0,
		radius = 5.5,
		detect = 90,
		attackRange = 11,
		windup = 0.9,
		recover = 1.3,
		xp = 620,
		gold = 340,
		crystals = 5,
		boss = true,
		summon = "caco",
		summonText = "O Colosso solta cacos vivos!",
		enrageText = "O Colosso racha e acelera!",
	},
	espantalho = {
		id = "espantalho",
		name = "Espantalho de Treino",
		behavior = "dummy",
		hp = 1000000,
		damage = 0,
		speed = 0,
		radius = 1.8,
		detect = 0,
		attackRange = 0,
		windup = 1,
		recover = 1,
		xp = 0,
		gold = 0,
		passive = true,
	},
	cipoal = {
		id = "cipoal",
		name = "Parede de Cipós",
		behavior = "dummy",
		hp = 40,
		damage = 0,
		speed = 0,
		radius = 5,
		detect = 0,
		attackRange = 0,
		windup = 1,
		recover = 1,
		xp = 0,
		gold = 0,
		passive = true,
	},
	entulho = {
		id = "entulho",
		name = "Entulho Rachado",
		behavior = "dummy",
		hp = 60,
		damage = 0,
		speed = 0,
		radius = 5,
		detect = 0,
		attackRange = 0,
		windup = 1,
		recover = 1,
		xp = 0,
		gold = 0,
		passive = true,
	},
}

return Enemies
```

5. **Dependências:** (nada)
6. **Como testar:** Entrar na Floresta Esquecida e nas Minas Abandonadas e lutar contra cada tipo.
7. **Resultado esperado:** Vida, dano, velocidade, alcance e recompensa de cada inimigo vêm daqui.

---

## UpgradeConfig

1. **Nome:** UpgradeConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > UpgradeConfig
4. **Código completo** (`src/shared/Config/UpgradeConfig.luau`):

```lua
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
```

5. **Dependências:** (nada)
6. **Como testar:** Limpar uma sala de combate e escolher uma das três cartas.
7. **Resultado esperado:** A bênção escolhida vale até o fim da corrida; nenhuma passa do limite de acúmulos.

---

## DungeonLayout

1. **Nome:** DungeonLayout
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > DungeonLayout
4. **Código completo** (`src/shared/Logic/DungeonLayout.luau`):

```lua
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
```

5. **Dependências:** Config.DungeonConfig
6. **Como testar:** Entrar várias vezes: os grupos, os obstáculos e o lado das salas laterais mudam. Testes da CI.
7. **Resultado esperado:** A mesma semente gera a mesma masmorra; todas as salas se ligam; nada bloqueia as portas.

---

## UpgradeRoller

1. **Nome:** UpgradeRoller
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > UpgradeRoller
4. **Código completo** (`src/shared/Logic/UpgradeRoller.luau`):

```lua
--!strict
--[[
@nome UpgradeRoller
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > UpgradeRoller
@etapa 3
@depende Config.UpgradeConfig
@testar Limpar várias salas seguidas; testes da CI.
@esperado Três bênçãos diferentes, raras saem menos, nenhuma acima do limite.
]]
local UpgradeConfig = require(script.Parent.Parent.Config.UpgradeConfig)

local UpgradeRoller = {}

function UpgradeRoller.roll(random: () -> number, stacks: { [string]: number }, count: number): { string }
	local pool: { { id: string, weight: number } } = {}
	for _, upgrade in UpgradeConfig.List do
		if (stacks[upgrade.id] or 0) < upgrade.max then
			table.insert(pool, { id = upgrade.id, weight = if upgrade.rare then UpgradeConfig.RareWeight else 1 })
		end
	end
	local result: { string } = {}
	while #result < count and #pool > 0 do
		local total = 0
		for _, entry in pool do
			total += entry.weight
		end
		local pick = random() * total
		local chosen = #pool
		for index, entry in pool do
			pick -= entry.weight
			if pick <= 0 then
				chosen = index
				break
			end
		end
		table.insert(result, pool[chosen].id)
		table.remove(pool, chosen)
	end
	return result
end

return UpgradeRoller
```

5. **Dependências:** Config.UpgradeConfig
6. **Como testar:** Limpar várias salas seguidas; testes da CI.
7. **Resultado esperado:** Três bênçãos diferentes, raras saem menos, nenhuma acima do limite.

---

## Archer

1. **Nome:** Archer
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > Archer
4. **Código completo** (`src/server/Behaviors/Archer.luau`):

```lua
--!strict
--[[
@nome Archer
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Archer
@etapa 3
@depende Logic.Geometry
@testar Chegar perto de um Arqueiro Oco e depois se afastar; esquivar da linha roxa.
@esperado Mantém distância, mostra a linha de mira, atira uma flecha que dá para desviar ou aparar.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Archer = {}

function Archer.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	if enemy.state == "windup" then
		api.projectile(enemy, root.Position + Vector3.new(0, 0.5, 0), enemy.data.aim, def.projectileSpeed, enemy.damage)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	-- recua quando encostam, mas não foge para sempre
	if distance < def.keepAway and now - (enemy.data.retreatedAt or -10) > 3 then
		enemy.data.retreatedAt = now
		local away = Geometry.flatUnit(root.Position - position, Vector3.new(0, 0, -1))
		api.moveTo(enemy, root.Position + away * 14)
		api.setState(enemy, "chase", 0.9)
		return
	end
	if distance > def.attackRange then
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
		return
	end
	api.stop(enemy)
	api.face(enemy, position)
	enemy.data.aim = Geometry.flatUnit(position - root.Position, root.CFrame.LookVector)
	api.telegraph(enemy, {
		shape = "rect",
		from = root.Position,
		dir = enemy.data.aim,
		length = math.min(distance + 6, def.attackRange + 6),
		width = 1,
		duration = def.windup,
	})
	api.setState(enemy, "windup", def.windup)
end

return Archer
```

5. **Dependências:** Logic.Geometry
6. **Como testar:** Chegar perto de um Arqueiro Oco e depois se afastar; esquivar da linha roxa.
7. **Resultado esperado:** Mantém distância, mostra a linha de mira, atira uma flecha que dá para desviar ou aparar.

---

## Knight

1. **Nome:** Knight
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > Knight
4. **Código completo** (`src/server/Behaviors/Knight.luau`):

```lua
--!strict
--[[
@nome Knight
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Knight
@etapa 3
@depende Logic.Geometry
@testar Sala do Guardião: desviar da faixa vermelha da investida; aparar o golpe largo.
@esperado Alterna golpe largo e investida com aviso no chão; aparado, fica vulnerável.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local CHARGE_LENGTH = 26
local CHARGE_WIDTH = 7

local Knight = {}

function Knight.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	if enemy.state == "windup" then
		local origin = root.Position
		if enemy.data.attack == "charge" then
			local dir: Vector3 = enemy.data.aim
			local finish = origin + dir * CHARGE_LENGTH
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inSegment(origin, finish, CHARGE_WIDTH, point, 1.2)
			end, enemy.damage * 1.2)
			api.leap(enemy, finish, 6)
			api.setState(enemy, "attack", 0.45)
		else
			local forward = root.CFrame.LookVector
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inArc(origin, forward, point, def.attackRange + def.radius + 1, 170, 1.2)
			end, enemy.damage)
			api.setState(enemy, "recover", def.recover)
		end
		return
	end
	if enemy.state == "attack" then
		api.stop(enemy)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance > 11 and now >= (enemy.data.chargeAt or 0) then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.attack = "charge"
		enemy.data.chargeAt = now + 6
		enemy.data.aim = Geometry.flatUnit(position - root.Position, root.CFrame.LookVector)
		api.telegraph(enemy, {
			shape = "rect",
			from = root.Position,
			dir = enemy.data.aim,
			length = CHARGE_LENGTH,
			width = CHARGE_WIDTH,
			duration = 1,
		})
		api.setState(enemy, "windup", 1)
	elseif distance <= def.attackRange + def.radius then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.attack = "swipe"
		api.telegraph(
			enemy,
			{ shape = "circle", position = root.Position, radius = def.attackRange + def.radius + 1, duration = def.windup }
		)
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Knight
```

5. **Dependências:** Logic.Geometry
6. **Como testar:** Sala do Guardião: desviar da faixa vermelha da investida; aparar o golpe largo.
7. **Resultado esperado:** Alterna golpe largo e investida com aviso no chão; aparado, fica vulnerável.

---

## Melee

1. **Nome:** Melee
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > Melee
4. **Código completo** (`src/server/Behaviors/Melee.luau`):

```lua
--!strict
--[[
@nome Melee
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Melee
@etapa 3
@depende Logic.Geometry (recebe o EnemyService como `api`)
@testar Deixar um Cipó-Vivo chegar perto; dar um passo para trás quando o braço subir.
@esperado Persegue, ergue o porrete (aviso), bate só em quem está na frente e perto, descansa.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Melee = {}

function Melee.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	if enemy.state == "windup" then
		local origin = enemy.root.Position
		local forward = enemy.root.CFrame.LookVector
		api.strikeWhere(enemy, function(point: Vector3): boolean
			return Geometry.inArc(origin, forward, point, def.attackRange + def.radius, 130, 1.2)
		end, enemy.damage)
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance <= def.attackRange + def.radius then
		api.stop(enemy)
		api.face(enemy, position)
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Melee
```

5. **Dependências:** Logic.Geometry (recebe o EnemyService como `api`)
6. **Como testar:** Deixar um Cipó-Vivo chegar perto; dar um passo para trás quando o braço subir.
7. **Resultado esperado:** Persegue, ergue o porrete (aviso), bate só em quem está na frente e perto, descansa.

---

## RootMother

1. **Nome:** RootMother
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > RootMother
4. **Código completo** (`src/server/Behaviors/RootMother.luau`):

```lua
--!strict
--[[
@nome RootMother
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > RootMother
@etapa 3
@depende Logic.Geometry
@testar Mãe-Raiz e Colosso: sair dos círculos, desviar da linha de espinhos; na fase 2, ficar perto do tronco no anel.
@esperado Três ataques com aviso, brotos em 66% e 33% da vida, fase 2 mais rápida com o anel.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local SLAM_RADIUS = 7
local RING_INNER = 13
local RING_OUTER = 34

local RootMother = {}

local function sprout(enemy: any, api: any)
	local ground = enemy.data.ground
	for index, offset in { Vector3.new(-12, 0, 8), Vector3.new(12, 0, 8), Vector3.new(0, 0, 14) } do
		local at = enemy.root.Position + offset
		api.spawn(
			enemy.def.summon,
			Vector3.new(at.X, ground, at.Z),
			enemy.zone,
			enemy.room,
			enemy.data.hpMult,
			enemy.data.damageMult
		)
		if index == 1 then
			api.message(enemy.zone, enemy.def.summonText)
		end
	end
end

function RootMother.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local root = enemy.root
	local target, distance, position = api.target(enemy)
	if not target then
		api.setState(enemy, "idle", 0.3)
		return
	end
	local ratio = enemy.hp / enemy.maxHp
	local phase2 = ratio <= 0.5
	if phase2 and not enemy.data.phase2 then
		enemy.data.phase2 = true
		enemy.model:SetAttribute("Phase", 2)
		api.message(enemy.zone, enemy.def.enrageText)
	end
	for index, threshold in { 0.66, 0.33 } do
		if ratio <= threshold and not enemy.data["sprout" .. index] then
			enemy.data["sprout" .. index] = true
			sprout(enemy, api)
		end
	end
	if enemy.state == "windup" then
		api.setState(enemy, "recover", if phase2 then def.recover * 0.6 else def.recover)
		return
	end
	if distance <= def.attackRange + 2 then
		local center = root.Position
		local radius = def.attackRange + 3
		api.telegraph(enemy, { shape = "circle", position = center, radius = radius, duration = def.windup })
		api.after(enemy, def.windup, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inCircle(center, radius, point, 1)
			end, enemy.damage)
		end)
		api.setState(enemy, "windup", def.windup)
		return
	end
	local order = if phase2 then { "slam", "thorns", "ring", "thorns" } else { "slam", "thorns", "slam" }
	enemy.data.step = (enemy.data.step or 0) + 1
	local attack = order[(enemy.data.step - 1) % #order + 1]
	if attack == "slam" then
		for _, state in api.targets(enemy.zone) do
			local at: Vector3 = api.positionOf(state)
			api.telegraph(enemy, { shape = "circle", position = at, radius = SLAM_RADIUS, duration = 1.1 })
			api.after(enemy, 1.1, function()
				api.strikeWhere(enemy, function(point: Vector3): boolean
					return Geometry.inCircle(at, SLAM_RADIUS, point, 0.8)
				end, enemy.damage)
			end)
		end
		api.setState(enemy, "windup", 1.1)
	elseif attack == "thorns" then
		local origin = root.Position
		local dir = Geometry.flatUnit(position - origin, Vector3.new(0, 0, 1))
		local finish = origin + dir * 46
		api.telegraph(enemy, { shape = "rect", from = origin, dir = dir, length = 46, width = 7, duration = 1 })
		api.after(enemy, 1, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inSegment(origin, finish, 7, point, 1)
			end, enemy.damage * 1.15)
		end)
		api.setState(enemy, "windup", 1)
	else
		local center = root.Position
		api.telegraph(enemy, { shape = "ring", position = center, inner = RING_INNER, outer = RING_OUTER, duration = 1.5 })
		api.after(enemy, 1.5, function()
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inRing(center, RING_INNER, RING_OUTER, point, -0.8)
			end, enemy.damage * 1.25)
		end)
		api.setState(enemy, "windup", 1.5)
	end
end

return RootMother
```

5. **Dependências:** Logic.Geometry
6. **Como testar:** Mãe-Raiz e Colosso: sair dos círculos, desviar da linha de espinhos; na fase 2, ficar perto do tronco no anel.
7. **Resultado esperado:** Três ataques com aviso, brotos em 66% e 33% da vida, fase 2 mais rápida com o anel.

---

## Slime

1. **Nome:** Slime
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > Slime
4. **Código completo** (`src/server/Behaviors/Slime.luau`):

```lua
--!strict
--[[
@nome Slime
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Slime
@etapa 3
@depende Logic.Geometry
@testar Lutar com a Gosma de Breu: sair do círculo antes do salto; matar e ver as gosminhas.
@esperado Marca onde vai cair, salta, machuca quem ficou no círculo; grande vira duas pequenas.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local Geometry = require(ReplicatedStorage:WaitForChild("Shared").Logic.Geometry)

local Slime = {}

function Slime.step(enemy: any, api: any, now: number)
	if now < enemy.stateUntil then
		return
	end
	local def = enemy.def
	local radius = def.radius + 1.8
	if enemy.state == "windup" then
		local landing: Vector3 = enemy.data.landing
		api.leap(enemy, landing, 2.4)
		api.setState(enemy, "attack", 0.45)
		api.after(enemy, 0.45, function()
			local center = enemy.root.Position
			api.strikeWhere(enemy, function(point: Vector3): boolean
				return Geometry.inCircle(center, radius, point, 1.2)
			end, enemy.damage)
		end)
		return
	end
	if enemy.state == "attack" then
		api.setState(enemy, "recover", def.recover)
		return
	end
	local target, distance, position = api.target(enemy)
	if not target then
		api.stop(enemy)
		api.setState(enemy, "idle", 0.3)
		return
	end
	if distance <= def.attackRange + def.radius + 4 then
		api.stop(enemy)
		api.face(enemy, position)
		enemy.data.landing = position
		api.telegraph(enemy, { shape = "circle", position = position, radius = radius, duration = def.windup + 0.45 })
		api.setState(enemy, "windup", def.windup)
	else
		api.moveTo(enemy, position)
		api.setState(enemy, "chase", 0)
	end
end

return Slime
```

5. **Dependências:** Logic.Geometry
6. **Como testar:** Lutar com a Gosma de Breu: sair do círculo antes do salto; matar e ver as gosminhas.
7. **Resultado esperado:** Marca onde vai cair, salta, machuca quem ficou no círculo; grande vira duas pequenas.

---

## DungeonService

1. **Nome:** DungeonService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > DungeonService
4. **Código completo** (`src/server/Services/DungeonService.luau`):

```lua
--!strict
--[[
@nome DungeonService
@tipo ModuleScript
@local ServerScriptService > Server > Services > DungeonService
@etapa 3
@depende PlayerService, PartyService, EnemyService, World.DungeonBuilder, Logic (DungeonLayout, UpgradeRoller), Config (Dungeon, Upgrade)
@testar Ficar no círculo de um portal, limpar as salas, escolher bênçãos, derrotar o chefe do mundo.
@esperado Grupo entra junto, portões fecham no combate, recompensa individual, volta para a vila no fim.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local DungeonConfig = require(Shared.Config.DungeonConfig)
local UpgradeConfig = require(Shared.Config.UpgradeConfig)
local DungeonLayout = require(Shared.Logic.DungeonLayout)
local Geometry = require(Shared.Logic.Geometry)
local RateLimiter = require(Shared.Logic.RateLimiter)
local UpgradeRoller = require(Shared.Logic.UpgradeRoller)
local PlayerService = require(script.Parent.PlayerService)
local PartyService = require(script.Parent.PartyService)
local EnemyService = require(script.Parent.EnemyService)
local DungeonBuilder = require(script.Parent.Parent.World.DungeonBuilder)
local InventoryService = require(script.Parent.InventoryService)

type State = PlayerService.State
type Earned = { gold: number, xp: number, crystals: number }
type Run = {
	zone: string,
	slot: number,
	difficulty: DungeonConfig.Difficulty,
	world: DungeonConfig.World,
	layout: DungeonLayout.Layout,
	built: DungeonBuilder.Built,
	members: { [State]: Earned },
	partySize: number,
	status: { [string]: string },
	startedAt: number,
	trapAt: number,
	trapUp: boolean,
	hit: { [State]: boolean },
	finished: boolean,
	closeAt: number,
}

local DungeonService = {}

local remotes: Net.Remotes = {}
local runs: { [string]: Run } = {}
local portals: { [string]: BasePart } = {}
local countdown: { [string]: number } = {}
local random = Random.new()

local function now(): number
	return PlayerService.now()
end

local function runOf(state: State): Run?
	return runs[state.zone]
end

local function membersOf(run: Run): { State }
	local list: { State } = {}
	for state in run.members do
		table.insert(list, state)
	end
	table.sort(list, function(a, b)
		return a.player.UserId < b.player.UserId
	end)
	return list
end

local function banner(run: Run, text: string, seconds: number?)
	for state in run.members do
		PlayerService.notify(state, text, "banner", seconds or 3)
	end
end

local function objective(run: Run, text: string)
	for state in run.members do
		PlayerService.notify(state, text, "objective", 0)
	end
end

local function give(run: Run, state: State, gold: number, xp: number, crystals: number)
	local earned = run.members[state]
	if not earned then
		return
	end
	local received = PlayerService.reward(state, gold, xp, crystals)
	earned.gold += received
	earned.xp += xp
	earned.crystals += crystals
end

local function applyUpgrade(state: State, id: string)
	local upgrade = UpgradeConfig.ById[id]
	if not upgrade or (state.upgrades[id] or 0) >= upgrade.max then
		return
	end
	local before = PlayerService.maxHp(state)
	state.upgrades[id] = (state.upgrades[id] or 0) + 1
	local after = PlayerService.maxHp(state)
	if after > before and not state.downed then
		state.hp += after - before
	end
	PlayerService.notify(state, "Bênção: " .. upgrade.name, "toast", 2)
	PlayerService.sync(state)
end

local function sendOffer(state: State)
	local options = UpgradeRoller.roll(function()
		return random:NextNumber()
	end, state.upgrades, UpgradeConfig.Choices)
	if #options == 0 then
		return
	end
	state.offer = options
	state.offerDeadline = now() + DungeonConfig.UpgradeSeconds
	remotes.Offer:FireClient(state.player, { options = options, deadline = state.offerDeadline })
end

function DungeonService.pick(state: State, index: number)
	local options = state.offer
	if not options then
		return
	end
	local id = options[index]
	if not id then
		return
	end
	state.offer = nil
	applyUpgrade(state, id)
	remotes.Offer:FireClient(state.player, { options = {} })
end

local function freeSlot(): number?
	for slot = 1, DungeonConfig.Slots do
		if not runs["d" .. slot] then
			return slot
		end
	end
	return nil
end

function DungeonService.start(party: { State }, portalId: string): boolean
	local portal = DungeonConfig.Portals[portalId]
	if not portal or #party == 0 then
		return false
	end
	local difficulty = DungeonConfig.Difficulties[portal.difficulty]
	local world = DungeonConfig.Worlds[portal.world]
	local slot = freeSlot()
	if not slot then
		for _, state in party do
			PlayerService.notify(state, "Todas as masmorras estão ocupadas. Tente em instantes.", "banner", 4)
		end
		return false
	end
	local zone = "d" .. slot
	local layout = DungeonLayout.generate(random:NextInteger(1, 1000000), world.id)
	local built = DungeonBuilder.build(layout, Vector3.new(1200 + (slot - 1) * DungeonConfig.SlotSpacing, 0, 0))
	local run: Run = {
		zone = zone,
		slot = slot,
		difficulty = difficulty,
		world = world,
		layout = layout,
		built = built,
		members = {},
		partySize = math.min(#party, DungeonConfig.MaxParty),
		status = {},
		startedAt = now(),
		trapAt = now() + DungeonConfig.Trap.period,
		trapUp = false,
		hit = {},
		finished = false,
		closeAt = 0,
	}
	runs[zone] = run

	for _, gate in built.gates do
		if gate.secret then
			-- a parede de cipós no lugar do portão
			local at = Vector3.new(gate.position.X, 0, gate.position.Z)
			local wall = EnemyService.spawn(world.barrier, at, zone, "segredo")
			if wall and gate.alongX then
				wall.model:PivotTo(wall.model:GetPivot() * CFrame.Angles(0, math.pi / 2, 0))
			end
		end
	end

	for index, state in party do
		if index > DungeonConfig.MaxParty then
			break
		end
		run.members[state] = { gold = 0, xp = 0, crystals = 0 }
		state.upgrades = {}
		state.offer = nil
		state.hp = PlayerService.maxHp(state)
		state.energy = 100
		local offset = Vector3.new((index - 2.5) * 4, 0, 0)
		PlayerService.setZone(state, zone, built.entry + offset)
		PlayerService.teleport(state, built.entry + offset)
	end

	local chestRoom = layout.byId.tesouro
	local function openChest(prompt: ProximityPrompt)
		local opened: { [State]: boolean } = {}
		prompt.Triggered:Connect(function(player: Player)
			local state = PlayerService.get(player)
			if not state or opened[state] or not run.members[state] or state.downed then
				return
			end
			opened[state] = true
			local chest = DungeonConfig.Chest
			local gold = math.floor(random:NextInteger(chest.goldMin, chest.goldMax) * difficulty.reward)
			local crystals = if random:NextNumber() < chest.crystalChance then 1 else 0
			give(run, state, gold, 0, crystals)
			InventoryService.loot(state, "chest", run.difficulty.id, run.world.itemBonus)
			PlayerService.heal(state, PlayerService.maxHp(state) * chest.heal)
			PlayerService.sync(state)
			PlayerService.notify(
				state,
				"Baú: ouro" .. (if crystals > 0 then " e um Cristal de Eclipse" else "") .. ", e um pouco de vida",
				"toast",
				3
			)
			PlayerService.fx(zone, { type = "heal", position = PlayerService.position(state), amount = 0 })
		end)
	end
	local treasureAt = built.centers.tesouro
	if chestRoom.event == "altar" then
		local used: { [State]: boolean } = {}
		DungeonBuilder.altar(built.folder, treasureAt).Triggered:Connect(function(player: Player)
			local state = PlayerService.get(player)
			if not state or used[state] or not run.members[state] or state.downed or state.offer then
				return
			end
			local cost = math.floor(PlayerService.maxHp(state) * DungeonConfig.Altar.hpCost)
			if state.hp <= cost then
				PlayerService.notify(state, "O altar pede mais vida do que você tem", "toast", 2.5)
				return
			end
			local options = UpgradeRoller.roll(function()
				return random:NextNumber()
			end, state.upgrades, 1)
			if options[1] then
				used[state] = true
				state.hp -= cost
				applyUpgrade(state, options[1])
			end
		end)
	else
		openChest(DungeonBuilder.chest(built.folder, treasureAt))
	end
	openChest(DungeonBuilder.chest(built.folder, built.centers.segredo))

	banner(run, world.name .. " · " .. difficulty.name, 3.5)
	objective(run, world.goal)
	return true
end

local function destroy(run: Run)
	runs[run.zone] = nil
	EnemyService.clearZone(run.zone)
	run.built.folder:Destroy()
end

function DungeonService.leave(state: State)
	local run = runOf(state)
	if not run or not run.members[state] then
		return
	end
	run.members[state] = nil
	PlayerService.backToHub(state)
	PlayerService.notify(state, "", "objective", 0)
	remotes.Offer:FireClient(state.player, { options = {} })
	if next(run.members) == nil then
		destroy(run)
	end
end

local function summary(run: Run, victory: boolean)
	local seconds = math.floor(now() - run.startedAt)
	for state, earned in run.members do
		state.offer = nil
		remotes.Offer:FireClient(state.player, { options = {} })
		remotes.Summary:FireClient(state.player, {
			victory = victory,
			difficulty = run.difficulty.name,
			world = run.world.name,
			seconds = seconds,
			gold = earned.gold,
			xp = earned.xp,
			crystals = earned.crystals,
			returnIn = if victory then DungeonConfig.ReturnSeconds else 8,
		})
	end
end

local function finish(run: Run, victory: boolean)
	if run.finished then
		return
	end
	run.finished = true
	for state in run.members do
		if state.downed then
			PlayerService.revive(state, 0.5)
		end
		if victory then
			give(run, state, math.floor(80 * run.difficulty.reward), math.floor(120 * run.difficulty.reward), 1)
		end
	end
	objective(run, if victory then run.world.victory else run.world.defeat)
	summary(run, victory)
	run.closeAt = now() + (if victory then DungeonConfig.ReturnSeconds else 8)
end

local function onDowned(state: State)
	local run = runOf(state)
	if not run or not run.members[state] then
		-- na vila ninguém fica caído
		if state.zone == "hub" then
			PlayerService.revive(state, 1)
		end
		return
	end
	local standing = false
	for other in run.members do
		if not other.downed then
			standing = true
		end
	end
	if not standing then
		finish(run, false)
		return
	end
	PlayerService.notify(state, "Você caiu! Um aliado pode te levantar.", "banner", 4)
	local _, _, root = PlayerService.character(state)
	if not root then
		return
	end
	local prompt = Instance.new("ProximityPrompt")
	prompt.Name = "Reviver"
	prompt.ActionText = "Levantar"
	prompt.ObjectText = state.player.DisplayName
	prompt.HoldDuration = DungeonConfig.Downed.reviveHold
	prompt.MaxActivationDistance = 8
	prompt.RequiresLineOfSight = false
	prompt.Parent = root
	prompt.Triggered:Connect(function(helper: Player)
		local ally = PlayerService.get(helper)
		if ally and ally ~= state and not ally.downed and run.members[ally] and state.downed then
			prompt:Destroy()
			PlayerService.revive(state, DungeonConfig.Downed.reviveHp)
			PlayerService.notify(state, ally.player.DisplayName .. " te levantou", "toast", 2)
		end
	end)
end

local function roomEnemies(run: Run, room: DungeonLayout.Room)
	local center = run.built.centers[room.id]
	local size = run.partySize
	local hp = run.difficulty.hp * (1 + DungeonConfig.PartyHpPerExtra * (size - 1))
	local damage = run.difficulty.damage * (1 + DungeonConfig.PartyDamagePerExtra * (size - 1))
	for _, spawn in room.enemies do
		EnemyService.spawn(spawn.kind, center + Vector3.new(spawn.x, 0, spawn.z), run.zone, room.id, hp, damage)
	end
end

local function setRoomGates(run: Run, roomId: string, closed: boolean)
	for _, gate in run.built.gates do
		if not gate.secret and (gate.a == roomId or gate.b == roomId) then
			DungeonBuilder.setGate(gate, closed)
		end
	end
end

local function hint(world: DungeonConfig.World, kind: string): string
	if kind == "miniboss" then
		return world.minibossHint
	elseif kind == "boss" then
		return world.bossHint
	end
	return if kind == "combat" then "Derrote os inimigos" else ""
end

local function activate(run: Run, room: DungeonLayout.Room)
	run.status[room.id] = "active"
	setRoomGates(run, room.id, true)
	local center = run.built.centers[room.id]
	local half = DungeonConfig.RoomSize / 2 - 2
	for state in run.members do
		state.checkpoint = CFrame.new(center + Vector3.new(0, 4, half - 4))
		local position = PlayerService.position(state)
		if position and (math.abs(position.X - center.X) > half or math.abs(position.Z - center.Z) > half) then
			PlayerService.teleport(state, state.checkpoint :: CFrame)
		end
	end
	roomEnemies(run, room)
	objective(run, hint(run.world, room.kind))
	if room.kind == "boss" then
		banner(run, run.world.bossTitle, 3)
	end
end

local function clear(run: Run, room: DungeonLayout.Room)
	run.status[room.id] = "clear"
	setRoomGates(run, room.id, false)
	if room.kind == "boss" then
		finish(run, true)
		return
	end
	banner(run, "Sala limpa!", 2)
	objective(run, "Siga em frente")
	for state in run.members do
		if state.downed then
			PlayerService.revive(state, DungeonConfig.Downed.reviveHp)
		end
		if state.offer then
			DungeonService.pick(state, 1)
		end
		sendOffer(state)
	end
end

local function stepTraps(run: Run, time: number)
	local trap = DungeonConfig.Trap
	local warning = time >= run.trapAt - trap.warn and time < run.trapAt
	local up = time >= run.trapAt and time < run.trapAt + trap.up
	if time >= run.trapAt + trap.up then
		run.trapAt = time + trap.period
		run.hit = {}
	end
	for _, plate in run.built.plates do
		local row = plate:GetAttribute("Row") :: number
		local offRow = row == 2 -- a fileira do meio pisca em outro ritmo
		local active = if offRow then false else up
		local color = if active
			then Color3.fromRGB(214, 72, 84)
			elseif warning and not offRow then Color3.fromRGB(150, 72, 80)
			else Color3.fromRGB(70, 62, 70)
		if plate.Color ~= color then
			plate.Color = color
			plate.Size = Vector3.new(plate.Size.X, if active then 1.6 else 0.3, plate.Size.Z)
		end
		if active then
			for state in run.members do
				local position = PlayerService.position(state)
				if position and not run.hit[state] and not state.downed then
					local local_ = plate.CFrame:PointToObjectSpace(position)
					if math.abs(local_.X) < plate.Size.X / 2 and math.abs(local_.Z) < plate.Size.Z / 2 then
						run.hit[state] = true
						PlayerService.damage(state, trap.damage * run.difficulty.damage)
					end
				end
			end
		end
	end
end

local function stepRun(run: Run, time: number)
	if run.finished then
		if time >= run.closeAt then
			for _, state in membersOf(run) do
				DungeonService.leave(state)
			end
		end
		return
	end
	local half = DungeonConfig.RoomSize / 2 - 3
	for _, room in run.layout.rooms do
		local status = run.status[room.id]
		if room.kind == "combat" or room.kind == "miniboss" or room.kind == "boss" then
			if status == nil then
				local center = run.built.centers[room.id]
				for state in run.members do
					local position = PlayerService.position(state)
					if
						position
						and not state.downed
						and math.abs(position.X - center.X) < half
						and math.abs(position.Z - center.Z) < half
					then
						activate(run, room)
						break
					end
				end
			elseif status == "active" and EnemyService.count(run.zone, room.id) == 0 then
				clear(run, room)
				if run.finished then
					return
				end
			end
		end
	end
	stepTraps(run, time)
	for state in run.members do
		if state.downed and time >= state.downedUntil then
			PlayerService.notify(state, "Você voltou para a vila", "banner", 3)
			DungeonService.leave(state)
		elseif state.offer and time >= state.offerDeadline then
			DungeonService.pick(state, 1)
		end
	end
end

local function withGroups(standing: { State }): { State }
	local party: { State } = {}
	local added: { [State]: boolean } = {}
	local function add(state: State)
		if not added[state] then
			added[state] = true
			table.insert(party, state)
		end
	end
	for _, state in standing do
		local group = PartyService.following(state)
		if #group > 1 then
			for _, member in group do
				add(member)
			end
		end
	end
	for _, state in standing do
		add(state)
	end
	return party
end

-- quem ainda não tem nível para o mundo fica na vila, avisado
local function ready(standing: { State }, portalId: string): { State }
	local world = DungeonConfig.Worlds[DungeonConfig.Portals[portalId].world]
	local list: { State } = {}
	for _, state in standing do
		if state.level >= world.level then
			table.insert(list, state)
		else
			PlayerService.notify(state, world.name .. ": precisa do nível " .. world.level, "portal", 0.6)
		end
	end
	return list
end

local function stepPortals(time: number)
	for id, pad in portals do
		local standing: { State } = {}
		for _, state in PlayerService.inZone("hub") do
			local position = PlayerService.position(state) :: Vector3
			if Geometry.inCircle(pad.Position, pad.Size.X / 2, position, 0) and math.abs(position.Y - pad.Position.Y) < 8 then
				table.insert(standing, state)
			end
		end
		table.sort(standing, function(a, b)
			return a.player.UserId < b.player.UserId
		end)
		-- o líder no círculo leva o grupo inteiro; o grupo tem a preferência das vagas
		standing = ready(withGroups(standing), id)
		if #standing == 0 then
			countdown[id] = nil
		else
			local deadline = countdown[id]
			if not deadline then
				local alone = #PlayerService.members("hub") == 1
				deadline = time + (if alone then 3 else DungeonConfig.PortalCountdown)
				countdown[id] = deadline
			end
			if #standing >= DungeonConfig.MaxParty then
				deadline = math.min(deadline, time + 2)
				countdown[id] = deadline
			end
			local left = math.max(0, math.ceil(deadline - time))
			for _, state in standing do
				PlayerService.notify(
					state,
					"Entrando em " .. left .. " s · " .. #standing .. "/" .. DungeonConfig.MaxParty,
					"portal",
					0.6
				)
			end
			if time >= deadline then
				countdown[id] = nil
				DungeonService.start(standing, id)
			end
		end
	end
end

local portalClock = 0

function DungeonService.step(dt: number)
	local time = now()
	portalClock += dt
	if portalClock >= 0.25 then
		portalClock = 0
		stepPortals(time)
	end
	for _, run in runs do
		stepRun(run, time)
	end
end

-- para os testes e para o HubService
function DungeonService.runs(): { [string]: Run }
	return runs
end

function DungeonService.init(serverRemotes: Net.Remotes, hubPortals: { [string]: BasePart })
	remotes = serverRemotes
	portals = hubPortals
	PlayerService.Downed:Connect(onDowned)
	PlayerService.Removing:Connect(function(state: State)
		local run = runOf(state)
		if run then
			run.members[state] = nil
			if next(run.members) == nil then
				destroy(run)
			end
		end
	end)
	EnemyService.Died:Connect(function(enemy: EnemyService.Enemy)
		local run = runs[enemy.zone]
		if not run or enemy.def.passive then
			if run and enemy.kind == run.world.barrier then
				banner(run, "Passagem secreta!", 2.5)
			end
			return
		end
		if enemy.def.boss then
			for _, other in EnemyService.list(enemy.zone) do
				if other.room == enemy.room and not other.def.passive then
					EnemyService.kill(other)
				end
			end
		end
		for state in run.members do
			give(
				run,
				state,
				math.floor(enemy.def.gold * run.difficulty.reward),
				math.floor(enemy.def.xp * run.difficulty.reward),
				math.floor((enemy.def.crystals or 0) * run.difficulty.reward)
			)
			-- cada um recebe o próprio item
			local source = if enemy.def.boss then "boss" elseif enemy.def.miniBoss then "miniboss" else "enemy"
			InventoryService.loot(state, source, run.difficulty.id, run.world.itemBonus)
		end
	end)
	local limiter = RateLimiter.new(5, 10, os.clock)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if kind ~= "pick" and kind ~= "leave" then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) then
			return
		end
		if kind == "pick" and type(value) == "number" then
			DungeonService.pick(state, value)
		elseif kind == "leave" then
			DungeonService.leave(state)
		end
	end)
end

return DungeonService
```

5. **Dependências:** PlayerService, PartyService, EnemyService, World.DungeonBuilder, Logic (DungeonLayout, UpgradeRoller), Config (Dungeon, Upgrade)
6. **Como testar:** Ficar no círculo de um portal, limpar as salas, escolher bênçãos, derrotar o chefe do mundo.
7. **Resultado esperado:** Grupo entra junto, portões fecham no combate, recompensa individual, volta para a vila no fim.

---

## EnemyService

1. **Nome:** EnemyService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > EnemyService
4. **Código completo** (`src/server/Services/EnemyService.luau`):

```lua
--!strict
--[[
@nome EnemyService
@tipo ModuleScript
@local ServerScriptService > Server > Services > EnemyService
@etapa 3
@depende PlayerService, World.Models, Behaviors, Config (Enemy, Combat), Logic (Geometry, DamageMath)
@testar Lutar em cada sala; usar Chama da Candeia e Casca de Espinhos; aparar um golpe.
@esperado Inimigos nascem, pensam 10x por segundo, desviam de obstáculos, levam dano, queimam, morrem e soltam recompensa.
]]
local CollectionService = game:GetService("CollectionService")
local Debris = game:GetService("Debris")
local PathfindingService = game:GetService("PathfindingService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Signal = require(Shared.Signal)
local CombatConfig = require(Shared.Config.CombatConfig)
local EnemyConfig = require(Shared.Config.EnemyConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Geometry = require(Shared.Logic.Geometry)
local PlayerService = require(script.Parent.PlayerService)
local Models = require(script.Parent.Parent.World.Models)
local Behaviors = script.Parent.Parent.Behaviors

local BEHAVIORS: { [string]: any } = {
	melee = require(Behaviors.Melee),
	archer = require(Behaviors.Archer),
	slime = require(Behaviors.Slime),
	knight = require(Behaviors.Knight),
	rootmother = require(Behaviors.RootMother),
	dummy = require(Behaviors.Dummy),
}

local THINK = 0.1
local MAX_PER_ZONE = 24

export type Enemy = {
	id: number,
	kind: string,
	def: EnemyConfig.EnemyDef,
	model: Model,
	root: BasePart,
	humanoid: Humanoid?,
	zone: string,
	room: string,
	hp: number,
	maxHp: number,
	damage: number,
	state: string,
	stateUntil: number,
	alive: boolean,
	burnUntil: number,
	burnDps: number,
	nextBurnAt: number,
	burnSource: Player?,
	data: { [string]: any },
}

export type HitInfo = { crit: boolean?, knockback: number?, from: Vector3?, stun: number?, burnDps: number?, burnTick: boolean? }

type Scheduled = { enemy: Enemy, at: number, run: () -> () }
type Projectile = { id: number, enemy: Enemy, pos: Vector3, dir: Vector3, speed: number, damage: number, expires: number }

local EnemyService = {}
EnemyService.Died = Signal.new()

local alive: { [number]: Enemy } = {}
local scheduled: { Scheduled } = {}
local projectiles: { Projectile } = {}
local nextId = 0
local thinkClock = 0
local folder: Folder

local function now(): number
	return PlayerService.now()
end

local function raycastParams(): RaycastParams
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	local ignore: { Instance } = { folder }
	for _, state in PlayerService.states do
		if state.player.Character then
			table.insert(ignore, state.player.Character)
		end
	end
	params.FilterDescendantsInstances = ignore
	return params
end

local function blocked(from: Vector3, to: Vector3): boolean
	local delta = Vector3.new(to.X - from.X, 0, to.Z - from.Z)
	return workspace:Raycast(from, delta, raycastParams()) ~= nil
end

function EnemyService.setState(enemy: Enemy, name: string, duration: number)
	enemy.stateUntil = now() + duration
	if enemy.state ~= name then
		enemy.state = name
		enemy.model:SetAttribute("State", name)
	end
end

function EnemyService.stop(enemy: Enemy)
	local humanoid = enemy.humanoid
	if humanoid then
		humanoid.WalkSpeed = enemy.def.speed
		humanoid:MoveTo(enemy.root.Position)
	end
end

local function computePath(enemy: Enemy, goal: Vector3)
	enemy.data.pathAt = now()
	task.spawn(function()
		local path = PathfindingService:CreatePath({ AgentRadius = enemy.def.radius, AgentHeight = 5, AgentCanJump = false })
		local ok = pcall(function()
			path:ComputeAsync(enemy.root.Position, goal)
		end)
		if ok and path.Status == Enum.PathStatus.Success then
			local points: { Vector3 } = {}
			for _, waypoint in path:GetWaypoints() do
				table.insert(points, waypoint.Position)
			end
			enemy.data.path = points
		end
	end)
end

function EnemyService.moveTo(enemy: Enemy, goal: Vector3)
	local humanoid = enemy.humanoid
	if not humanoid then
		return
	end
	humanoid.WalkSpeed = enemy.def.speed
	local target = goal
	if blocked(enemy.root.Position, goal) then
		if now() - (enemy.data.pathAt or 0) > 1.2 then
			computePath(enemy, goal)
		end
		local path: { Vector3 }? = enemy.data.path
		if path and #path > 0 then
			while #path > 1 and Geometry.flat(path[1] - enemy.root.Position).Magnitude < 3 do
				table.remove(path, 1)
			end
			target = path[1]
		end
	else
		enemy.data.path = nil
	end
	humanoid:MoveTo(target)
end

-- avanço rápido (salto da gosma, investida do cavaleiro)
function EnemyService.leap(enemy: Enemy, goal: Vector3, multiplier: number)
	local humanoid = enemy.humanoid
	if humanoid then
		humanoid.WalkSpeed = enemy.def.speed * multiplier
		humanoid:MoveTo(goal)
	end
end

function EnemyService.face(enemy: Enemy, point: Vector3)
	if enemy.root.Anchored then
		return
	end
	local origin = enemy.root.Position
	local flat = Vector3.new(point.X, origin.Y, point.Z)
	if (flat - origin).Magnitude > 0.1 then
		enemy.root.CFrame = CFrame.lookAt(origin, flat)
	end
end

function EnemyService.targets(zone: string)
	return PlayerService.inZone(zone)
end

function EnemyService.positionOf(state: PlayerService.State): Vector3
	return PlayerService.position(state) or Vector3.zero
end

function EnemyService.target(enemy: Enemy): (PlayerService.State?, number, Vector3)
	local best: PlayerService.State? = nil
	local bestDistance = math.huge
	local bestPosition = Vector3.zero
	local range = if enemy.data.aggro then 90 else enemy.def.detect
	for _, state in PlayerService.inZone(enemy.zone) do
		local position = PlayerService.position(state) :: Vector3
		local distance = Geometry.flat(position - enemy.root.Position).Magnitude
		if distance < bestDistance and distance <= range then
			best, bestDistance, bestPosition = state, distance, position
		end
	end
	return best, bestDistance, bestPosition
end

function EnemyService.telegraph(enemy: Enemy, payload: { [string]: any })
	payload.type = "telegraph"
	payload.ground = enemy.data.ground
	PlayerService.fx(enemy.zone, payload)
end

function EnemyService.message(zone: string, text: string)
	for _, state in PlayerService.members(zone) do
		PlayerService.notify(state, text, "banner", 3)
	end
end

function EnemyService.after(enemy: Enemy, delay: number, run: () -> ())
	table.insert(scheduled, { enemy = enemy, at = now() + delay, run = run })
end

function EnemyService.stun(enemy: Enemy, seconds: number)
	if not enemy.alive or enemy.def.passive then
		return
	end
	EnemyService.stop(enemy)
	EnemyService.setState(enemy, "stunned", seconds)
end

function EnemyService.strike(enemy: Enemy, state: PlayerService.State, amount: number)
	local outcome, taken = PlayerService.damage(state, math.floor(amount + 0.5))
	if outcome == "parry" then
		local isBoss = enemy.def.boss or enemy.def.miniBoss
		EnemyService.stun(enemy, if isBoss then CombatConfig.Parry.bossStun else CombatConfig.Parry.enemyStun)
	end
	local thorns = DamageMath.bonus(state.upgrades, "espinhos")
	if taken > 0 and thorns > 0 then
		EnemyService.damage(enemy, taken * thorns, state.player, {})
	end
end

function EnemyService.strikeWhere(enemy: Enemy, test: (Vector3) -> boolean, amount: number)
	for _, state in PlayerService.inZone(enemy.zone) do
		local position = PlayerService.position(state) :: Vector3
		if math.abs(position.Y - enemy.root.Position.Y) < 12 and test(position) then
			EnemyService.strike(enemy, state, amount)
		end
	end
end

function EnemyService.projectile(enemy: Enemy, from: Vector3, dir: Vector3, speed: number, amount: number)
	nextId += 1
	local life = 48 / speed + 0.2
	table.insert(
		projectiles,
		{ id = nextId, enemy = enemy, pos = from, dir = dir, speed = speed, damage = amount, expires = now() + life }
	)
	PlayerService.fx(enemy.zone, { type = "projectile", id = nextId, from = from, dir = dir, speed = speed, life = life })
end

function EnemyService.list(zone: string): { Enemy }
	local result: { Enemy } = {}
	for _, enemy in alive do
		if enemy.zone == zone then
			table.insert(result, enemy)
		end
	end
	table.sort(result, function(a, b)
		return a.id < b.id
	end)
	return result
end

function EnemyService.count(zone: string, room: string?): number
	local total = 0
	for _, enemy in alive do
		if enemy.zone == zone and not enemy.def.passive and (room == nil or enemy.room == room) then
			total += 1
		end
	end
	return total
end

function EnemyService.spawn(
	kind: string,
	ground: Vector3,
	zone: string,
	room: string,
	hpMult: number?,
	damageMult: number?
): Enemy?
	local def = EnemyConfig[kind]
	assert(def, "inimigo desconhecido: " .. kind)
	if not def.passive and EnemyService.count(zone) >= MAX_PER_ZONE then
		return nil
	end
	local model = Models.enemy(kind)
	local root = model.PrimaryPart :: BasePart
	local height = root.Position.Y
	nextId += 1
	local hp = math.floor(def.hp * (hpMult or 1))
	local enemy: Enemy = {
		id = nextId,
		kind = kind,
		def = def,
		model = model,
		root = root,
		humanoid = model:FindFirstChildOfClass("Humanoid"),
		zone = zone,
		room = room,
		hp = hp,
		maxHp = hp,
		damage = def.damage * (damageMult or 1),
		state = "idle",
		stateUntil = now() + 0.6,
		alive = true,
		burnUntil = 0,
		burnDps = 0,
		nextBurnAt = 0,
		burnSource = nil,
		data = { ground = ground.Y, hpMult = hpMult or 1, damageMult = damageMult or 1 },
	}
	-- de frente para a entrada (+Z)
	model:PivotTo(CFrame.new(ground + Vector3.new(0, height, 0)) * CFrame.Angles(0, math.pi, 0))
	model:SetAttribute("Kind", kind)
	model:SetAttribute("Zone", zone)
	model:SetAttribute("DisplayName", def.name)
	model:SetAttribute("HP", hp)
	model:SetAttribute("MaxHP", hp)
	model:SetAttribute("State", "idle")
	model:SetAttribute("Boss", def.boss == true)
	model:SetAttribute("MiniBoss", def.miniBoss == true)
	model.Parent = folder
	if enemy.humanoid then
		root:SetNetworkOwner(nil)
	end
	CollectionService:AddTag(model, "EclipseEnemy")
	alive[enemy.id] = enemy
	PlayerService.fx(zone, { type = "spawn", position = ground })
	return enemy
end

local function die(enemy: Enemy, source: Player?)
	enemy.alive = false
	alive[enemy.id] = nil
	EnemyService.stop(enemy)
	EnemyService.setState(enemy, "dead", 0)
	for _, item in enemy.model:GetDescendants() do
		if item:IsA("BasePart") then
			item.CanCollide = false
			item.CanQuery = false
		end
	end
	enemy.root.Anchored = true
	Debris:AddItem(enemy.model, 1.2)
	PlayerService.fx(enemy.zone, { type = "death", position = enemy.root.Position, kind = enemy.kind })
	local splitInto = enemy.def.splitInto
	if splitInto then
		local ground = Vector3.new(enemy.root.Position.X, enemy.data.ground, enemy.root.Position.Z)
		for index = 1, enemy.def.splitCount or 2 do
			local side = if index % 2 == 0 then 2.5 else -2.5
			local child = EnemyService.spawn(
				splitInto,
				ground + Vector3.new(side, 0, 0),
				enemy.zone,
				enemy.room,
				enemy.data.hpMult,
				enemy.data.damageMult
			)
			if child then
				child.data.aggro = true
			end
		end
	end
	EnemyService.Died:Fire(enemy, source)
end

function EnemyService.damage(enemy: Enemy, amount: number, source: Player?, info: HitInfo): number
	if not enemy.alive or amount <= 0 then
		return 0
	end
	if (enemy.def.boss or enemy.def.miniBoss) and enemy.state == "stunned" then
		amount *= 1.4
	end
	amount = math.max(1, math.floor(amount + 0.5))
	local dealt = math.min(enemy.hp, amount)
	enemy.hp -= amount
	enemy.data.aggro = true
	if enemy.kind == "espantalho" then
		enemy.hp = enemy.maxHp
	end
	enemy.model:SetAttribute("HP", math.max(0, enemy.hp))
	PlayerService.fx(enemy.zone, {
		type = "hit",
		position = enemy.root.Position,
		amount = amount,
		crit = info.crit == true,
		burn = info.burnTick == true,
		model = enemy.model,
	})
	if info.knockback and info.from and not enemy.def.boss and not enemy.def.passive then
		local push = info.knockback * (if enemy.def.miniBoss then 0.3 else 1)
		local dir = Geometry.flatUnit(enemy.root.Position - info.from, Vector3.new(0, 0, -1))
		if not workspace:Raycast(enemy.root.Position, dir * (push + enemy.def.radius), raycastParams()) then
			enemy.model:PivotTo(enemy.model:GetPivot() + dir * push)
		end
	end
	if info.stun and not enemy.def.boss then
		EnemyService.stun(enemy, info.stun)
	end
	if info.burnDps and info.burnDps > 0 then
		enemy.burnUntil = now() + 3
		enemy.burnDps = info.burnDps
		enemy.burnSource = source
		if enemy.nextBurnAt < now() then
			enemy.nextBurnAt = now() + 0.5
		end
	end
	if enemy.hp <= 0 then
		die(enemy, source)
	end
	return dealt
end

-- derruba sem recompensa de golpe (os brotos quando a Mãe-Raiz cai)
function EnemyService.kill(enemy: Enemy)
	if enemy.alive then
		die(enemy, nil)
	end
end

function EnemyService.clearZone(zone: string)
	for _, enemy in EnemyService.list(zone) do
		enemy.alive = false
		alive[enemy.id] = nil
		enemy.model:Destroy()
	end
end

function EnemyService.init()
	folder = Instance.new("Folder")
	folder.Name = "EclipseEnemies"
	folder.Parent = workspace
end

local function stepProjectiles(dt: number, time: number)
	for index = #projectiles, 1, -1 do
		local shot = projectiles[index]
		local after = shot.pos + shot.dir * shot.speed * dt
		local finished = time >= shot.expires
		if not finished then
			for _, state in PlayerService.inZone(shot.enemy.zone) do
				local position = PlayerService.position(state) :: Vector3
				if math.abs(position.Y - shot.pos.Y) < 6 and Geometry.inSegment(shot.pos, after, 2.4, position, 1) then
					EnemyService.strike(shot.enemy, state, shot.damage)
					finished = true
					break
				end
			end
		end
		if not finished and blocked(shot.pos, after) then
			finished = true
		end
		if finished then
			PlayerService.fx(shot.enemy.zone, { type = "projectileEnd", id = shot.id })
			table.remove(projectiles, index)
		else
			shot.pos = after
		end
	end
end

function EnemyService.step(dt: number)
	local time = now()
	local due: { Scheduled } = {}
	for index = #scheduled, 1, -1 do
		if time >= scheduled[index].at then
			table.insert(due, 1, scheduled[index])
			table.remove(scheduled, index)
		end
	end
	for _, item in due do
		if item.enemy.alive then
			item.run()
		end
	end
	stepProjectiles(dt, time)
	thinkClock += dt
	if thinkClock < THINK then
		return
	end
	thinkClock %= THINK
	-- cópia: um inimigo pode morrer e outros nascerem durante o laço
	local thinking: { Enemy } = {}
	for _, enemy in alive do
		table.insert(thinking, enemy)
	end
	for _, enemy in thinking do
		if not enemy.alive then
			continue
		end
		if enemy.burnUntil > time and time >= enemy.nextBurnAt then
			enemy.nextBurnAt = time + 0.5
			EnemyService.damage(enemy, enemy.burnDps * 0.5, enemy.burnSource, { burnTick = true })
		end
		if enemy.alive and not (enemy.state == "stunned" and time < enemy.stateUntil) then
			BEHAVIORS[enemy.def.behavior].step(enemy, EnemyService, time)
		end
	end
end

return EnemyService
```

5. **Dependências:** PlayerService, World.Models, Behaviors, Config (Enemy, Combat), Logic (Geometry, DamageMath)
6. **Como testar:** Lutar em cada sala; usar Chama da Candeia e Casca de Espinhos; aparar um golpe.
7. **Resultado esperado:** Inimigos nascem, pensam 10x por segundo, desviam de obstáculos, levam dano, queimam, morrem e soltam recompensa.

---

## DungeonBuilder

1. **Nome:** DungeonBuilder
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > DungeonBuilder
4. **Código completo** (`src/server/World/DungeonBuilder.luau`):

```lua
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
```

5. **Dependências:** World.Build, Logic.DungeonLayout, Config.DungeonConfig
6. **Como testar:** Entrar por um portal da floresta e um das minas e comparar.
7. **Resultado esperado:** Salas ligadas por passagens, portões que fecham no combate, armadilhas, obstáculos e árvores em volta.

---

## Models

1. **Nome:** Models
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > Models
4. **Código completo** (`src/server/World/Models.luau`):

```lua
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
```

5. **Dependências:** World.Build
6. **Como testar:** Ver cada inimigo na floresta, o boneco na vila e a espada na mão do personagem.
7. **Resultado esperado:** Modelos voxel próprios, feitos só com peças; braços e cabeças têm juntas para animar.
