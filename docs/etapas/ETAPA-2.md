# Etapa 2: scripts

Gerado por `node tools/gen-docs.mjs`; não edite à mão.

1. ReplicatedStorage > Shared > Config > CombatConfig
2. ReplicatedStorage > Shared > Config > ProgressionConfig
3. ReplicatedStorage > Shared > Logic > DamageMath
4. ReplicatedStorage > Shared > Logic > Geometry
5. ReplicatedStorage > Shared > Logic > Leveling
6. ReplicatedStorage > Shared > Logic > RateLimiter
7. ReplicatedStorage > Shared > Net
8. ReplicatedStorage > Shared > Signal
9. ServerScriptService > Server > Behaviors > Dummy
10. ServerScriptService > Server > Main
11. ServerScriptService > Server > Services > CombatService
12. ServerScriptService > Server > Services > HubService
13. ServerScriptService > Server > Services > PlayerService
14. ServerScriptService > Server > World > Build
15. ServerScriptService > Server > World > HubBuilder
16. StarterPlayer > StarterCharacterScripts > Health
17. StarterPlayer > StarterPlayerScripts > Client > Controllers > ActionController
18. StarterPlayer > StarterPlayerScripts > Client > Controllers > AnimationController
19. StarterPlayer > StarterPlayerScripts > Client > Controllers > CameraController
20. StarterPlayer > StarterPlayerScripts > Client > Controllers > EffectsController
21. StarterPlayer > StarterPlayerScripts > Client > Controllers > HudController
22. StarterPlayer > StarterPlayerScripts > Client > Controllers > InputController
23. StarterPlayer > StarterPlayerScripts > Client > Controllers > PanelController
24. StarterPlayer > StarterPlayerScripts > Client > Controllers > TouchController
25. StarterPlayer > StarterPlayerScripts > Client > Main
26. StarterPlayer > StarterPlayerScripts > Client > UI > PixelIcon
27. StarterPlayer > StarterPlayerScripts > Client > UI > Theme
28. StarterPlayer > StarterPlayerScripts > Client > UI > Widgets

---

## CombatConfig

1. **Nome:** CombatConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > CombatConfig
4. **Código completo** (`src/shared/Config/CombatConfig.luau`):

```lua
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
```

5. **Dependências:** (nada)
6. **Como testar:** Mudar um valor, gerar o place de novo e sentir a diferença no boneco de treino.
7. **Resultado esperado:** Combo, bloqueio, esquiva e habilidades usam exatamente estes números.

---

## ProgressionConfig

1. **Nome:** ProgressionConfig
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Config > ProgressionConfig
4. **Código completo** (`src/shared/Config/ProgressionConfig.luau`):

```lua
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
```

5. **Dependências:** (nada)
6. **Como testar:** Derrotar inimigos até subir de nível; afiar a espada com o Mestre Bento; pegar uma missão com a Capitã Iara.
7. **Resultado esperado:** Nível dá vida e dano; o ferreiro cobra ouro e soma dano; missões pagam uma vez.

---

## DamageMath

1. **Nome:** DamageMath
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > DamageMath
4. **Código completo** (`src/shared/Logic/DamageMath.luau`):

```lua
--!strict
--[[
@nome DamageMath
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > DamageMath
@etapa 2
@depende Config.CombatConfig, Config.ProgressionConfig, Config.UpgradeConfig
@testar Comparar o dano no boneco antes e depois de afiar a espada; testes da CI.
@esperado Dano cresce com nível, ferreiro e bênçãos; bloqueio reduz; aparar anula.
]]
local CombatConfig = require(script.Parent.Parent.Config.CombatConfig)
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)
local UpgradeConfig = require(script.Parent.Parent.Config.UpgradeConfig)

export type Stacks = { [string]: number }
export type Outcome = "parry" | "block" | "guardbreak" | "hit" | "evade"
export type Defense = { invulnerable: boolean, blocking: boolean, sinceBlock: number, ping: number, energy: number }

local DamageMath = {}

function DamageMath.bonus(stacks: Stacks, id: string): number
	local upgrade = UpgradeConfig.ById[id]
	if not upgrade then
		return 0
	end
	return (stacks[id] or 0) * upgrade.value
end

function DamageMath.maxHp(level: number, stacks: Stacks): number
	local base = Progression.BaseHp + Progression.HpPerLevel * (level - 1)
	return math.floor(base * (1 + DamageMath.bonus(stacks, "vida")) + 0.5)
end

-- `gear` é o dano da arma somado ao dano das outras peças; `gearPct` o bônus em porcentagem
function DamageMath.attack(level: number, gear: number, stacks: Stacks, gearPct: number?): number
	local base = Progression.BaseDamage + gear + Progression.DamagePerLevel * (level - 1)
	return base * (1 + DamageMath.bonus(stacks, "dano") + (gearPct or 0))
end

function DamageMath.hit(attack: number, mult: number, crit: boolean): number
	local value = attack * mult
	if crit then
		value *= CombatConfig.CritMult
	end
	return math.max(1, math.floor(value + 0.5))
end

function DamageMath.parryWindow(ping: number): number
	return CombatConfig.Block.parryWindow + math.clamp(ping, 0, CombatConfig.Block.maxPingBonus)
end

-- devolve: dano sofrido, energia que sobra, o que aconteceu
function DamageMath.incoming(damage: number, defense: Defense): (number, number, Outcome)
	if defense.invulnerable then
		return 0, defense.energy, "evade"
	end
	if defense.blocking then
		if defense.sinceBlock <= DamageMath.parryWindow(defense.ping) then
			return 0, defense.energy, "parry"
		end
		local cost = damage * CombatConfig.Block.energyPerDamage
		if defense.energy >= cost then
			local taken = math.max(1, math.floor(damage * (1 - CombatConfig.Block.reduction) + 0.5))
			return taken, defense.energy - cost, "block"
		end
		return damage, 0, "guardbreak"
	end
	return damage, defense.energy, "hit"
end

return DamageMath
```

5. **Dependências:** Config.CombatConfig, Config.ProgressionConfig, Config.UpgradeConfig
6. **Como testar:** Comparar o dano no boneco antes e depois de afiar a espada; testes da CI.
7. **Resultado esperado:** Dano cresce com nível, ferreiro e bênçãos; bloqueio reduz; aparar anula.

---

## Geometry

1. **Nome:** Geometry
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > Geometry
4. **Código completo** (`src/shared/Logic/Geometry.luau`):

```lua
--!strict
--[[
@nome Geometry
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Geometry
@etapa 2
@depende (nada)
@testar Bater de lado e de costas num inimigo; os testes da CI (tests/logic.spec.luau).
@esperado Só acerta quem está dentro do leque, da linha, do círculo ou do anel do golpe.
]]
local Geometry = {}

function Geometry.flat(v: Vector3): Vector3
	return Vector3.new(v.X, 0, v.Z)
end

function Geometry.flatUnit(v: Vector3, fallback: Vector3): Vector3
	local flat = Vector3.new(v.X, 0, v.Z)
	if flat.Magnitude < 1e-3 then
		return fallback
	end
	return flat.Unit
end

function Geometry.isFinite(v: Vector3): boolean
	return v.X == v.X and v.Y == v.Y and v.Z == v.Z and v.Magnitude < 1e6
end

function Geometry.inCircle(center: Vector3, radius: number, point: Vector3, pointRadius: number): boolean
	return Geometry.flat(point - center).Magnitude <= radius + pointRadius
end

function Geometry.inRing(center: Vector3, inner: number, outer: number, point: Vector3, pointRadius: number): boolean
	local distance = Geometry.flat(point - center).Magnitude
	return distance + pointRadius >= inner and distance - pointRadius <= outer
end

function Geometry.inArc(
	origin: Vector3,
	direction: Vector3,
	target: Vector3,
	range: number,
	arcDegrees: number,
	targetRadius: number
): boolean
	local delta = Geometry.flat(target - origin)
	local distance = delta.Magnitude
	if distance > range + targetRadius then
		return false
	end
	-- colado no jogador acerta mesmo de lado
	if distance <= targetRadius + 1.5 then
		return true
	end
	local forward = Geometry.flatUnit(direction, Vector3.new(0, 0, -1))
	local cos = math.clamp(forward:Dot(delta.Unit), -1, 1)
	-- o raio do alvo alarga um pouco o leque
	local slack = math.atan2(targetRadius, distance)
	return math.acos(cos) <= math.rad(arcDegrees) / 2 + slack
end

function Geometry.inSegment(a: Vector3, b: Vector3, width: number, point: Vector3, pointRadius: number): boolean
	local ab = Geometry.flat(b - a)
	local ap = Geometry.flat(point - a)
	local lengthSq = ab:Dot(ab)
	local t = 0
	if lengthSq > 1e-6 then
		t = math.clamp(ap:Dot(ab) / lengthSq, 0, 1)
	end
	local closest = ab * t
	return (ap - closest).Magnitude <= width / 2 + pointRadius
end

return Geometry
```

5. **Dependências:** (nada)
6. **Como testar:** Bater de lado e de costas num inimigo; os testes da CI (tests/logic.spec.luau).
7. **Resultado esperado:** Só acerta quem está dentro do leque, da linha, do círculo ou do anel do golpe.

---

## Leveling

1. **Nome:** Leveling
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > Leveling
4. **Código completo** (`src/shared/Logic/Leveling.luau`):

```lua
--!strict
--[[
@nome Leveling
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > Leveling
@etapa 2
@depende Config.ProgressionConfig
@testar Derrotar inimigos e ver a barra de XP encher e o nível subir; testes da CI.
@esperado XP que sobra passa para o nível seguinte; o nível para no máximo.
]]
local Progression = require(script.Parent.Parent.Config.ProgressionConfig)

local Leveling = {}

function Leveling.xpToNext(level: number): number
	return 50 + 30 * (level - 1) + 6 * (level - 1) ^ 2
end

function Leveling.add(level: number, xp: number, amount: number): (number, number, number)
	local gained = 0
	xp += amount
	while level < Progression.MaxLevel and xp >= Leveling.xpToNext(level) do
		xp -= Leveling.xpToNext(level)
		level += 1
		gained += 1
	end
	if level >= Progression.MaxLevel then
		xp = 0
	end
	return level, xp, gained
end

return Leveling
```

5. **Dependências:** Config.ProgressionConfig
6. **Como testar:** Derrotar inimigos e ver a barra de XP encher e o nível subir; testes da CI.
7. **Resultado esperado:** XP que sobra passa para o nível seguinte; o nível para no máximo.

---

## RateLimiter

1. **Nome:** RateLimiter
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Logic > RateLimiter
4. **Código completo** (`src/shared/Logic/RateLimiter.luau`):

```lua
--!strict
--[[
@nome RateLimiter
@tipo ModuleScript
@local ReplicatedStorage > Shared > Logic > RateLimiter
@etapa 2
@depende (nada)
@testar Testes da CI; no jogo, clicar muito rápido não faz mais do que a recarga permite.
@esperado Rajadas acima do limite são ignoradas; o balde enche de novo com o tempo.
]]
local RateLimiter = {}
RateLimiter.__index = RateLimiter

type Bucket = { tokens: number, at: number }
export type RateLimiter = typeof(setmetatable(
	{} :: { rate: number, burst: number, clock: () -> number, buckets: { [any]: Bucket } },
	RateLimiter
))

function RateLimiter.new(rate: number, burst: number, clock: () -> number): RateLimiter
	return setmetatable({ rate = rate, burst = burst, clock = clock, buckets = {} :: { [any]: Bucket } }, RateLimiter)
end

function RateLimiter.allow(self: RateLimiter, key: any): boolean
	local now = self.clock()
	local bucket = self.buckets[key]
	if not bucket then
		bucket = { tokens = self.burst, at = now }
		self.buckets[key] = bucket
	end
	bucket.tokens = math.min(self.burst, bucket.tokens + (now - bucket.at) * self.rate)
	bucket.at = now
	if bucket.tokens < 1 then
		return false
	end
	bucket.tokens -= 1
	return true
end

function RateLimiter.forget(self: RateLimiter, key: any)
	self.buckets[key] = nil
end

return RateLimiter
```

5. **Dependências:** (nada)
6. **Como testar:** Testes da CI; no jogo, clicar muito rápido não faz mais do que a recarga permite.
7. **Resultado esperado:** Rajadas acima do limite são ignoradas; o balde enche de novo com o tempo.

---

## Net

1. **Nome:** Net
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Net
4. **Código completo** (`src/shared/Net.luau`):

```lua
--!strict
--[[
@nome Net
@tipo ModuleScript
@local ReplicatedStorage > Shared > Net
@etapa 2
@depende (nada)
@testar Jogar e atacar: os pedidos passam pelos RemoteEvents criados aqui.
@esperado A pasta ReplicatedStorage.EclipseRemotes aparece com um RemoteEvent para cada nome.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Net = {}

Net.FOLDER = "EclipseRemotes"
-- Combat, Ui: cliente -> servidor. Os outros: servidor -> cliente.
Net.NAMES = { "Combat", "Ui", "Fx", "Notice", "Offer", "Panel", "Summary" }

export type Remotes = { [string]: RemoteEvent }

function Net.create(): Remotes
	local folder = Instance.new("Folder")
	folder.Name = Net.FOLDER
	local remotes: Remotes = {}
	for _, name in Net.NAMES do
		local remote = Instance.new("RemoteEvent")
		remote.Name = name
		remote.Parent = folder
		remotes[name] = remote
	end
	folder.Parent = ReplicatedStorage
	return remotes
end

function Net.wait(): Remotes
	local folder = ReplicatedStorage:WaitForChild(Net.FOLDER)
	local remotes: Remotes = {}
	for _, name in Net.NAMES do
		remotes[name] = folder:WaitForChild(name) :: RemoteEvent
	end
	return remotes
end

return Net
```

5. **Dependências:** (nada)
6. **Como testar:** Jogar e atacar: os pedidos passam pelos RemoteEvents criados aqui.
7. **Resultado esperado:** A pasta ReplicatedStorage.EclipseRemotes aparece com um RemoteEvent para cada nome.

---

## Signal

1. **Nome:** Signal
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ReplicatedStorage > Shared > Signal
4. **Código completo** (`src/shared/Signal.luau`):

```lua
--!strict
--[[
@nome Signal
@tipo ModuleScript
@local ReplicatedStorage > Shared > Signal
@etapa 2
@depende (nada)
@testar Usado pelos serviços do servidor para avisar mortes, quedas e saídas.
@esperado Cada função conectada recebe o aviso, sem um serviço precisar requerer o outro.
]]
local Signal = {}
Signal.__index = Signal

export type Signal = typeof(setmetatable({} :: { _handlers: { (...any) -> () } }, Signal))

function Signal.new(): Signal
	return setmetatable({ _handlers = {} :: { (...any) -> () } }, Signal)
end

function Signal.Connect(self: Signal, handler: (...any) -> ())
	table.insert(self._handlers, handler)
end

function Signal.Fire(self: Signal, ...: any)
	for _, handler in self._handlers do
		task.spawn(handler, ...)
	end
end

return Signal
```

5. **Dependências:** (nada)
6. **Como testar:** Usado pelos serviços do servidor para avisar mortes, quedas e saídas.
7. **Resultado esperado:** Cada função conectada recebe o aviso, sem um serviço precisar requerer o outro.

---

## Dummy

1. **Nome:** Dummy
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Behaviors > Dummy
4. **Código completo** (`src/server/Behaviors/Dummy.luau`):

```lua
--!strict
--[[
@nome Dummy
@tipo ModuleScript
@local ServerScriptService > Server > Behaviors > Dummy
@etapa 2
@depende (nada)
@testar Bater no espantalho da vila e na parede de cipós.
@esperado Não anda nem ataca; só recebe dano.
]]
local Dummy = {}

function Dummy.step(_enemy: any, _api: any, _now: number) end

return Dummy
```

5. **Dependências:** (nada)
6. **Como testar:** Bater no espantalho da vila e na parede de cipós.
7. **Resultado esperado:** Não anda nem ataca; só recebe dano.

---

## Main

1. **Nome:** Main
2. **Tipo:** Script
3. **Local no Roblox Studio:** ServerScriptService > Server > Main
4. **Código completo** (`src/server/Main.server.luau`):

```lua
--!strict
--[[
@nome Main
@tipo Script
@local ServerScriptService > Server > Main
@etapa 2
@depende Shared.Net, World.HubBuilder, Services (Data, Player, Enemy, Combat, Inventory, Talent, Party, Dungeon, Hub)
@testar Apertar Play no Studio (ou entrar no jogo publicado).
@esperado A vila é montada, os remotes aparecem e nenhum erro vermelho na saída.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Net = require(ReplicatedStorage:WaitForChild("Shared").Net)
local Server = script.Parent
local HubBuilder = require(Server.World.HubBuilder)
local PlayerService = require(Server.Services.PlayerService)
local EnemyService = require(Server.Services.EnemyService)
local CombatService = require(Server.Services.CombatService)
local DungeonService = require(Server.Services.DungeonService)
local HubService = require(Server.Services.HubService)
local InventoryService = require(Server.Services.InventoryService)
local TalentService = require(Server.Services.TalentService)
local PartyService = require(Server.Services.PartyService)
local DataService = require(Server.Services.DataService)

local remotes = Net.create()
EnemyService.init()
local hub = HubBuilder.build()
DataService.init()
PlayerService.loader = DataService.load
PlayerService.init(remotes, hub.spawn)
CombatService.init(remotes)
InventoryService.init(remotes)
TalentService.init(remotes)
PartyService.init(remotes)
DungeonService.init(remotes, hub.portals)
HubService.init(remotes, hub)

RunService.Heartbeat:Connect(function(dt: number)
	PlayerService.step(dt)
	EnemyService.step(dt)
	DungeonService.step(dt)
end)
```

5. **Dependências:** Shared.Net, World.HubBuilder, Services (Data, Player, Enemy, Combat, Inventory, Talent, Party, Dungeon, Hub)
6. **Como testar:** Apertar Play no Studio (ou entrar no jogo publicado).
7. **Resultado esperado:** A vila é montada, os remotes aparecem e nenhum erro vermelho na saída.

---

## CombatService

1. **Nome:** CombatService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > CombatService
4. **Código completo** (`src/server/Services/CombatService.luau`):

```lua
--!strict
--[[
@nome CombatService
@tipo ModuleScript
@local ServerScriptService > Server > Services > CombatService
@etapa 2
@depende PlayerService, EnemyService, Config.CombatConfig, Logic (Geometry, DamageMath, RateLimiter), Net
@testar No boneco de treino: combo de três golpes, bloqueio, esquiva e as habilidades 1 a 4.
@esperado O servidor confere recarga, energia e alcance; pedidos estranhos ou rápidos demais são ignorados.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local CombatConfig = require(Shared.Config.CombatConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Geometry = require(Shared.Logic.Geometry)
local RateLimiter = require(Shared.Logic.RateLimiter)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local PlayerService = require(script.Parent.PlayerService)
local EnemyService = require(script.Parent.EnemyService)

local CombatService = {}

local random = Random.new()

local function canAct(state: PlayerService.State): BasePart?
	if state.downed or state.hp <= 0 or PlayerService.now() < state.stunnedUntil then
		return nil
	end
	local _, _, root = PlayerService.character(state)
	return root
end

-- direção horizontal vinda do cliente: nada de NaN, infinito ou zero
local function aimFrom(value: any): Vector3?
	if typeof(value) ~= "Vector3" then
		return nil
	end
	local vector = value :: Vector3
	if not Geometry.isFinite(vector) then
		return nil
	end
	local flat = Geometry.flat(vector)
	if flat.Magnitude < 0.1 or flat.Magnitude > 10 then
		return nil
	end
	return flat.Unit
end

local function rollCrit(state: PlayerService.State): boolean
	if PlayerService.now() < state.parryCritUntil then
		state.parryCritUntil = 0
		return true
	end
	return random:NextNumber() < CombatConfig.CritChance + DamageMath.bonus(state.upgrades, "foco") + state.gear.crit
end

local function hitEnemies(
	state: PlayerService.State,
	origin: Vector3,
	test: (EnemyService.Enemy) -> boolean,
	mult: number,
	knockback: number,
	stun: number?
): number
	local crit = rollCrit(state)
	local amount = DamageMath.hit(PlayerService.attackPower(state), mult, crit)
	local burn = DamageMath.bonus(state.upgrades, "fogo") + state.gear.burn
	local dealt, count = 0, 0
	for _, enemy in EnemyService.list(state.zone) do
		if enemy.alive and math.abs(enemy.root.Position.Y - origin.Y) < 14 and test(enemy) then
			count += 1
			local daze = stun
			if not daze and state.gear.stun > 0 and random:NextNumber() < state.gear.stun then
				daze = 0.6
			end
			dealt += EnemyService.damage(enemy, amount, state.player, {
				crit = crit,
				knockback = knockback,
				from = origin,
				stun = daze,
				burnDps = burn,
			})
		end
	end
	local steal = DamageMath.bonus(state.upgrades, "sanguessuga") + state.gear.lifesteal
	if steal > 0 and dealt > 0 then
		PlayerService.heal(state, dealt * steal)
	end
	return count
end

function CombatService.attack(state: PlayerService.State, aim: Vector3)
	local root = canAct(state)
	local now = PlayerService.now()
	-- 0,05 s de folga para o atraso da rede
	if not root or state.blocking or now < state.attackReadyAt - 0.05 then
		return
	end
	if now - state.lastAttackAt > CombatConfig.ComboResetSeconds then
		state.combo = 1
	else
		state.combo = state.combo % #CombatConfig.Combo + 1
	end
	local kind = state.gear.weaponKind
	local weapon = ItemConfig.Weapons[kind]
	local step = ItemMath.comboStep(kind, state.combo)
	state.lastAttackAt = now
	state.attackReadyAt = now + step.delay
	local origin = root.Position
	-- arco e cajado acertam numa linha; o resto, num leque na frente
	local length, width = weapon.length, weapon.width * (if state.combo == 3 then 1.6 else 1)
	PlayerService.fx(state.zone, {
		type = "swing",
		userId = state.player.UserId,
		combo = state.combo,
		kind = kind,
		position = origin,
		dir = aim,
		length = length,
		width = width,
		range = step.range,
		arc = step.arc,
	})
	if weapon.ranged then
		local finish = origin + aim * length
		hitEnemies(state, origin, function(enemy)
			return Geometry.inSegment(origin, finish, width, enemy.root.Position, enemy.def.radius)
		end, step.mult, step.knockback, nil)
	else
		hitEnemies(state, origin, function(enemy)
			return Geometry.inArc(origin, aim, enemy.root.Position, step.range, step.arc, enemy.def.radius)
		end, step.mult, step.knockback, nil)
	end
end

function CombatService.block(state: PlayerService.State, on: boolean)
	if on then
		if not canAct(state) or state.blocking then
			return
		end
		state.blocking = true
		state.blockStartedAt = PlayerService.now()
	else
		state.blocking = false
	end
	PlayerService.sync(state)
end

function CombatService.dash(state: PlayerService.State)
	local root = canAct(state)
	local now = PlayerService.now()
	if not root or now < state.dashReadyAt - 0.05 or not PlayerService.spendEnergy(state, CombatConfig.Dash.cost) then
		return
	end
	state.dashReadyAt = now + CombatConfig.Dash.cooldown
	state.invulnerableUntil = math.max(state.invulnerableUntil, now + CombatConfig.Dash.iframes)
	state.blocking = false
	PlayerService.fx(state.zone, { type = "dash", userId = state.player.UserId, position = root.Position })
	PlayerService.sync(state)
end

function CombatService.skill(state: PlayerService.State, index: number, aim: Vector3)
	local skill = CombatConfig.Skills[index]
	local root = canAct(state)
	local now = PlayerService.now()
	if not skill or not root or state.blocking or now < (state.skillReadyAt[index] or 0) - 0.05 then
		return
	end
	if not PlayerService.spendEnergy(state, skill.energy) then
		PlayerService.notify(state, "Sem energia", "toast", 1.2)
		return
	end
	state.skillReadyAt[index] = now + skill.cooldown * (1 - DamageMath.bonus(state.upgrades, "recarga"))
	local origin = root.Position
	local radius, length, width = skill.radius or 10, skill.length or 20, skill.width or 6
	PlayerService.fx(state.zone, {
		type = "skill",
		userId = state.player.UserId,
		skill = skill.id,
		position = origin,
		dir = aim,
		radius = radius,
		length = length,
		width = width,
	})
	if skill.id == "redemoinho" then
		hitEnemies(state, origin, function(enemy)
			return Geometry.inCircle(origin, radius, enemy.root.Position, enemy.def.radius)
		end, skill.mult, skill.knockback or 0, nil)
	elseif skill.id == "lamina_lunar" or skill.id == "investida" then
		local finish = origin + aim * length
		if skill.id == "investida" then
			state.invulnerableUntil = math.max(state.invulnerableUntil, now + 0.35)
		end
		hitEnemies(state, origin, function(enemy)
			return Geometry.inSegment(origin, finish, width, enemy.root.Position, enemy.def.radius)
		end, skill.mult, 1, skill.stun)
	elseif skill.id == "aurora" then
		for _, ally in PlayerService.inZone(state.zone) do
			local position = PlayerService.position(ally) :: Vector3
			if Geometry.inCircle(origin, radius, position, 1) then
				local healed = PlayerService.heal(ally, PlayerService.maxHp(ally) * (skill.heal or 0))
				PlayerService.fx(state.zone, { type = "heal", position = position, amount = math.floor(healed) })
				PlayerService.sync(ally)
			end
		end
	end
	PlayerService.sync(state)
end

function CombatService.init(remotes: Net.Remotes)
	local limiter = RateLimiter.new(15, 25, os.clock)
	PlayerService.Removing:Connect(function(state)
		limiter:forget(state.player)
	end)
	remotes.Combat.OnServerEvent:Connect(function(player: Player, kind: any, a: any, b: any)
		if not limiter:allow(player) then
			return
		end
		local state = PlayerService.get(player)
		if not state then
			return
		end
		if kind == "attack" then
			local aim = aimFrom(a)
			if aim then
				CombatService.attack(state, aim)
			end
		elseif kind == "block" and type(a) == "boolean" then
			CombatService.block(state, a)
		elseif kind == "dash" then
			CombatService.dash(state)
		elseif kind == "sprint" and type(a) == "boolean" then
			state.sprinting = a and not state.downed
		elseif kind == "skill" and type(a) == "number" then
			local aim = aimFrom(b)
			if aim and CombatConfig.Skills[a] then
				CombatService.skill(state, a, aim)
			end
		end
	end)
end

return CombatService
```

5. **Dependências:** PlayerService, EnemyService, Config.CombatConfig, Logic (Geometry, DamageMath, RateLimiter), Net
6. **Como testar:** No boneco de treino: combo de três golpes, bloqueio, esquiva e as habilidades 1 a 4.
7. **Resultado esperado:** O servidor confere recarga, energia e alcance; pedidos estranhos ou rápidos demais são ignorados.

---

## HubService

1. **Nome:** HubService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > HubService
4. **Código completo** (`src/server/Services/HubService.luau`):

```lua
--!strict
--[[
@nome HubService
@tipo ModuleScript
@local ServerScriptService > Server > Services > HubService
@etapa 2
@depende PlayerService, InventoryService, EnemyService, Config (Progression, Item), Logic (Inventory, ItemMath, RateLimiter), Net
@testar Falar com o Mestre Bento (afiar) e a Capitã Iara (missões); bater no boneco de treino.
@esperado O painel abre; o ouro é cobrado só se der; a missão paga uma vez.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local Progression = require(Shared.Config.ProgressionConfig)
local RateLimiter = require(Shared.Logic.RateLimiter)
local Inventory = require(Shared.Logic.Inventory)
local ItemMath = require(Shared.Logic.ItemMath)
local ItemConfig = require(Shared.Config.ItemConfig)
local PlayerService = require(script.Parent.PlayerService)
local InventoryService = require(script.Parent.InventoryService)
local EnemyService = require(script.Parent.EnemyService)

type State = PlayerService.State

local HubService = {}

local remotes: Net.Remotes = {}
local forgeAt = Vector3.zero

local function questState(state: State, id: string): PlayerService.QuestState
	local quest = state.quests[id]
	if not quest then
		quest = { progress = 0, claimed = false }
		state.quests[id] = quest
	end
	return quest
end

-- o ferreiro afia a arma equipada
local function sendForge(state: State)
	local item = Inventory.weapon(state.inventory)
	local after = table.clone(item)
	after.plus += 1
	local gain = ItemMath.totals({ after }).weapon - ItemMath.totals({ item }).weapon
	local current = PlayerService.attackPower(state)
	remotes.Panel:FireClient(state.player, {
		panel = "forge",
		name = ItemMath.name(item),
		level = item.plus,
		max = ItemConfig.MaxPlus,
		cost = ItemMath.upgradeGold(item),
		fragments = ItemMath.upgradeFragments(item),
		haveFragments = state.inventory.fragments,
		gold = state.gold,
		damage = math.floor(current + 0.5),
		nextDamage = math.floor(current + gain * (1 + state.gear.damagePct) + 0.5),
	})
end

local function sendQuests(state: State)
	local list = {}
	for _, quest in Progression.Quests do
		local progress = questState(state, quest.id)
		table.insert(list, {
			id = quest.id,
			name = quest.name,
			desc = quest.desc,
			count = quest.count,
			progress = progress.progress,
			claimed = progress.claimed,
			gold = quest.gold,
			xp = quest.xp,
			crystals = quest.crystals,
		})
	end
	remotes.Panel:FireClient(state.player, { panel = "quests", quests = list })
end

function HubService.forge(state: State)
	local position = PlayerService.position(state)
	if state.zone ~= "hub" or not position or (position - forgeAt).Magnitude > 18 then
		return
	end
	InventoryService.upgrade(state, state.inventory.equipped.weapon)
	sendForge(state)
end

function HubService.claim(state: State, id: string)
	if state.zone ~= "hub" then
		return
	end
	for _, quest in Progression.Quests do
		if quest.id == id then
			local progress = questState(state, id)
			if progress.claimed or progress.progress < quest.count then
				return
			end
			progress.claimed = true
			PlayerService.reward(state, quest.gold, quest.xp, quest.crystals)
			PlayerService.notify(state, "Recompensa da missão recebida", "toast", 2.5)
			sendQuests(state)
			return
		end
	end
end

function HubService.init(
	serverRemotes: Net.Remotes,
	hub: { forge: Vector3, forgePrompt: ProximityPrompt, questPrompt: ProximityPrompt, dummies: { Vector3 } }
)
	remotes = serverRemotes
	forgeAt = hub.forge
	hub.forgePrompt.Triggered:Connect(function(player: Player)
		local state = PlayerService.get(player)
		if state and state.zone == "hub" then
			sendForge(state)
		end
	end)
	hub.questPrompt.Triggered:Connect(function(player: Player)
		local state = PlayerService.get(player)
		if state and state.zone == "hub" then
			sendQuests(state)
		end
	end)
	for _, at in hub.dummies do
		EnemyService.spawn("espantalho", at, "hub", "treino")
	end
	EnemyService.Died:Connect(function(enemy: EnemyService.Enemy)
		for _, state in PlayerService.members(enemy.zone) do
			for _, quest in Progression.Quests do
				local progress = questState(state, quest.id)
				if quest.target == enemy.kind and not progress.claimed and progress.progress < quest.count then
					progress.progress += 1
					if progress.progress == quest.count then
						PlayerService.notify(state, "Missão concluída: fale com a Capitã Iara", "toast", 4)
					end
				end
			end
		end
	end)
	local limiter = RateLimiter.new(5, 10, os.clock)
	remotes.Ui.OnServerEvent:Connect(function(player: Player, kind: any, value: any)
		if kind ~= "forge" and kind ~= "quest" then
			return
		end
		local state = PlayerService.get(player)
		if not state or not limiter:allow(player) then
			return
		end
		if kind == "forge" then
			HubService.forge(state)
		elseif kind == "quest" and type(value) == "string" then
			HubService.claim(state, value)
		end
	end)
end

return HubService
```

5. **Dependências:** PlayerService, InventoryService, EnemyService, Config (Progression, Item), Logic (Inventory, ItemMath, RateLimiter), Net
6. **Como testar:** Falar com o Mestre Bento (afiar) e a Capitã Iara (missões); bater no boneco de treino.
7. **Resultado esperado:** O painel abre; o ouro é cobrado só se der; a missão paga uma vez.

---

## PlayerService

1. **Nome:** PlayerService
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > Services > PlayerService
4. **Código completo** (`src/server/Services/PlayerService.luau`):

```lua
--!strict
--[[
@nome PlayerService
@tipo ModuleScript
@local ServerScriptService > Server > Services > PlayerService
@etapa 2
@depende Shared (Net, Signal, Config, Logic), World (Models, Skins)
@testar Levar dano de um inimigo, bloquear, aparar, correr até a energia acabar, subir de nível.
@esperado Vida, energia, XP, ouro e recargas mudam só no servidor e aparecem na tela; a espada aparece na mão.
]]
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local Signal = require(Shared.Signal)
local CombatConfig = require(Shared.Config.CombatConfig)
local Progression = require(Shared.Config.ProgressionConfig)
local DamageMath = require(Shared.Logic.DamageMath)
local Leveling = require(Shared.Logic.Leveling)
local ItemConfig = require(Shared.Config.ItemConfig)
local Inventory = require(Shared.Logic.Inventory)
local ItemMath = require(Shared.Logic.ItemMath)
local SaveData = require(Shared.Logic.SaveData)
local TalentTree = require(Shared.Logic.TalentTree)
local Models = require(script.Parent.Parent.World.Models)
local Skins = require(script.Parent.Parent.World.Skins)

export type QuestState = { progress: number, claimed: boolean }

export type State = {
	player: Player,
	level: number,
	xp: number,
	gold: number,
	crystals: number,
	inventory: Inventory.Inventory,
	gear: ItemMath.Totals,
	talents: TalentTree.Talents,
	best: ItemMath.Choice,
	weaponLook: string,
	hp: number,
	energy: number,
	lastSpendAt: number,
	zone: string,
	downed: boolean,
	downedUntil: number,
	combo: number,
	lastAttackAt: number,
	attackReadyAt: number,
	blocking: boolean,
	blockStartedAt: number,
	sprinting: boolean,
	dashReadyAt: number,
	invulnerableUntil: number,
	stunnedUntil: number,
	parryCritUntil: number,
	skillReadyAt: { number },
	upgrades: { [string]: number },
	offer: { string }?,
	offerDeadline: number,
	checkpoint: CFrame?,
	quests: { [string]: QuestState },
	clears: { [string]: number },
	canSave: boolean,
}

local PlayerService = {}

local SKIN_TITLE = "Rônin da Candeia"

PlayerService.states = {} :: { [Player]: State }
PlayerService.Downed = Signal.new()
PlayerService.Removing = Signal.new()

local remotes: Net.Remotes = {}
local hubSpawn = CFrame.new(0, 4, 0)

function PlayerService.now(): number
	return workspace:GetServerTimeNow()
end

function PlayerService.get(player: Player): State?
	return PlayerService.states[player]
end

function PlayerService.character(state: State): (Model?, Humanoid?, BasePart?)
	local character = state.player.Character
	if not character then
		return nil, nil, nil
	end
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	return character, humanoid, root
end

function PlayerService.position(state: State): Vector3?
	local _, _, root = PlayerService.character(state)
	return if root then root.Position else nil
end

-- vivos e de pé numa zona: alvos de inimigos, curas, recompensas
function PlayerService.inZone(zone: string): { State }
	local list: { State } = {}
	for _, state in PlayerService.states do
		if state.zone == zone and not state.downed and PlayerService.position(state) then
			table.insert(list, state)
		end
	end
	return list
end

function PlayerService.members(zone: string): { State }
	local list: { State } = {}
	for _, state in PlayerService.states do
		if state.zone == zone then
			table.insert(list, state)
		end
	end
	return list
end

function PlayerService.maxHp(state: State): number
	return DamageMath.maxHp(state.level, state.upgrades) + math.floor(state.gear.hp)
end

function PlayerService.attackPower(state: State): number
	return DamageMath.attack(state.level, state.gear.weapon + state.gear.damage, state.upgrades, state.gear.damagePct)
end

function PlayerService.fx(zone: string, payload: { [string]: any })
	for _, state in PlayerService.states do
		if state.zone == zone then
			remotes.Fx:FireClient(state.player, payload)
		end
	end
end

function PlayerService.notify(state: State, text: string, kind: string?, seconds: number?, color: Color3?)
	remotes.Notice:FireClient(state.player, { text = text, kind = kind or "toast", seconds = seconds or 3, color = color })
end

function PlayerService.sync(state: State)
	local player = state.player
	local function set(name: string, value: any)
		if player:GetAttribute(name) ~= value then
			player:SetAttribute(name, value)
		end
	end
	set("HP", math.ceil(math.max(0, state.hp)))
	set("MaxHP", PlayerService.maxHp(state))
	set("Energy", math.floor(state.energy))
	set("MaxEnergy", Progression.BaseEnergy)
	set("Level", state.level)
	set("XP", math.floor(state.xp))
	set("XPNext", Leveling.xpToNext(state.level))
	set("Gold", state.gold)
	set("Crystals", state.crystals)
	local weapon = Inventory.weapon(state.inventory)
	set("WeaponName", ItemMath.name(weapon))
	set("WeaponKind", weapon.kind)
	set("WeaponPlus", weapon.plus)
	set("Defense", state.gear.defense)
	set("Zone", state.zone)
	set("Cleared", state.clears.floresta or 0)
	set("Downed", state.downed)
	set("DownedUntil", if state.downed then state.downedUntil else 0)
	set("Blocking", state.blocking)
	set("DashReadyAt", state.dashReadyAt)
	set("Attack", math.floor(PlayerService.attackPower(state) + 0.5))
	set("Crit", CombatConfig.CritChance + DamageMath.bonus(state.upgrades, "foco") + state.gear.crit)
	for index in CombatConfig.Skills do
		set("Skill" .. index .. "ReadyAt", state.skillReadyAt[index] or 0)
	end
	local parts: { string } = {}
	for id, count in state.upgrades do
		table.insert(parts, id .. ":" .. count)
	end
	table.sort(parts)
	set("Upgrades", table.concat(parts, ","))
	set("TalentPoints", TalentTree.available(state.talents, state.level))
end

function PlayerService.walkSpeed(state: State, now: number): number
	if state.downed or now < state.stunnedUntil then
		return 0
	end
	local speed = Progression.BaseSpeed * (1 + DamageMath.bonus(state.upgrades, "velocidade") + state.gear.speed)
	if state.blocking then
		return speed * CombatConfig.Block.moveMult
	end
	if state.sprinting then
		speed *= CombatConfig.Sprint.multiplier
	end
	return speed
end

function PlayerService.spendEnergy(state: State, cost: number): boolean
	if state.energy < cost then
		return false
	end
	state.energy -= cost
	state.lastSpendAt = PlayerService.now()
	return true
end

function PlayerService.heal(state: State, amount: number): number
	if state.downed then
		return 0
	end
	local before = state.hp
	state.hp = math.min(PlayerService.maxHp(state), state.hp + amount)
	return state.hp - before
end

function PlayerService.addXp(state: State, amount: number)
	local level, xp, gained = Leveling.add(state.level, state.xp, amount)
	state.level, state.xp = level, xp
	if gained > 0 then
		state.hp = PlayerService.maxHp(state)
		PlayerService.fx(state.zone, { type = "levelup", userId = state.player.UserId })
		PlayerService.notify(state, "Nível " .. state.level .. "! +" .. gained .. " de talento", "banner", 2.5)
		local character = state.player.Character
		if character then
			Skins.nameplate(character, state.player.DisplayName, state.level, SKIN_TITLE)
		end
	end
end

-- devolve o ouro realmente recebido (a Fita da Sorte aumenta)
function PlayerService.reward(state: State, gold: number, xp: number, crystals: number): number
	local bonus = math.floor(gold * (1 + DamageMath.bonus(state.upgrades, "sorte") + state.gear.gold) + 0.5)
	state.gold += bonus
	state.crystals += crystals
	PlayerService.addXp(state, xp)
	PlayerService.sync(state)
	return bonus
end

local function setJump(humanoid: Humanoid, allowed: boolean)
	humanoid.JumpPower = if allowed then 50 else 0
	humanoid.JumpHeight = if allowed then 7.2 else 0
end

function PlayerService.down(state: State)
	if state.downed then
		return
	end
	state.hp = 0
	state.downed = true
	state.downedUntil = PlayerService.now() + 20
	state.blocking = false
	state.sprinting = false
	local _, humanoid = PlayerService.character(state)
	if humanoid then
		-- fica de joelhos (animado no cliente), sem andar nem pular
		setJump(humanoid, false)
	end
	PlayerService.sync(state)
	PlayerService.fx(state.zone, { type = "downed", userId = state.player.UserId })
	PlayerService.Downed:Fire(state)
end

function PlayerService.revive(state: State, fraction: number)
	state.downed = false
	state.hp = math.max(1, math.floor(PlayerService.maxHp(state) * fraction))
	state.invulnerableUntil = PlayerService.now() + 2
	local _, humanoid, root = PlayerService.character(state)
	if humanoid then
		setJump(humanoid, true)
	end
	local prompt = root and root:FindFirstChild("Reviver")
	if prompt then
		prompt:Destroy()
	end
	PlayerService.sync(state)
end

-- devolve o que aconteceu e quanto de dano entrou
function PlayerService.damage(state: State, amount: number): (string, number)
	local now = PlayerService.now()
	local position = PlayerService.position(state)
	if state.downed or not position then
		return "evade", 0
	end
	local taken, energy, outcome = DamageMath.incoming(amount * (1 - state.gear.defense), {
		invulnerable = now < state.invulnerableUntil,
		blocking = state.blocking,
		sinceBlock = now - state.blockStartedAt,
		ping = state.player:GetNetworkPing(),
		energy = state.energy,
	})
	state.energy = energy
	if outcome == "parry" then
		state.energy = math.min(Progression.BaseEnergy, state.energy + CombatConfig.Parry.energyRefund)
		state.parryCritUntil = now + CombatConfig.Parry.critWindow
		state.invulnerableUntil = now + 0.3
	elseif outcome == "block" then
		state.lastSpendAt = now
	elseif outcome == "guardbreak" then
		state.lastSpendAt = now
		state.blocking = false
		state.stunnedUntil = now + CombatConfig.Block.guardBreakStun
	end
	if outcome ~= "evade" then
		PlayerService.fx(state.zone, {
			type = "playerHit",
			userId = state.player.UserId,
			position = position,
			amount = taken,
			outcome = outcome,
		})
	end
	state.hp -= taken
	if state.hp <= 0 then
		PlayerService.down(state)
	end
	PlayerService.sync(state)
	return outcome, taken
end

function PlayerService.teleport(state: State, target: CFrame)
	local character, _, root = PlayerService.character(state)
	if character and root then
		root.AssemblyLinearVelocity = Vector3.zero
		character:PivotTo(target)
	end
end

function PlayerService.setZone(state: State, zone: string, checkpoint: CFrame?)
	state.zone = zone
	state.checkpoint = checkpoint
	PlayerService.sync(state)
end

function PlayerService.backToHub(state: State)
	state.upgrades = {}
	state.offer = nil
	state.downed = false
	state.blocking = false
	state.sprinting = false
	state.hp = PlayerService.maxHp(state)
	local _, humanoid = PlayerService.character(state)
	if humanoid then
		setJump(humanoid, true)
	end
	PlayerService.setZone(state, "hub", nil)
	PlayerService.teleport(state, hubSpawn)
end

-- a arma equipada vai para a mão; troca quando muda o tipo ou a raridade
local function attachWeapon(state: State, character: Model)
	local hand = character:FindFirstChild("RightHand") or character:WaitForChild("RightHand", 3)
	local offset = CFrame.new(0, -0.15, 0)
	if not hand then
		hand = character:FindFirstChild("Right Arm")
		offset = CFrame.new(0, -1, 0)
	end
	if not hand or state.player.Character ~= character then
		return
	end
	local item = Inventory.weapon(state.inventory)
	local look = item.kind .. ":" .. item.rarity .. (if item.starter then ":inicial" else "")
	local old = character:FindFirstChild("Arma")
	if old and state.weaponLook == look then
		return
	end
	if old then
		old:Destroy()
	end
	state.weaponLook = look
	local tint = if item.starter then Color3.fromRGB(255, 196, 104) else ItemConfig.Rarities[item.rarity].color
	local model = Models.weapon(item.kind, tint)
	local handle = model.PrimaryPart :: BasePart
	local weld = Instance.new("Weld")
	weld.Name = "Empunhadura"
	weld.Part0 = hand :: BasePart
	weld.Part1 = handle
	-- a arma sai para a frente da mão
	weld.C0 = offset * CFrame.Angles(math.rad(-90), 0, 0)
	weld.Parent = handle
	-- a arma já entra no jogo dentro da mão, não na origem do mapa
	model:PivotTo((hand :: BasePart).CFrame * weld.C0)
	model.Parent = character
end

-- equipamento vestido mais talentos comprados
local function bonuses(state: State): ItemMath.Totals
	return TalentTree.apply(ItemMath.totals(Inventory.equipped(state.inventory)), state.talents)
end

-- recalcula depois de qualquer mudança na mochila ou nos talentos
function PlayerService.refreshGear(state: State)
	state.gear = bonuses(state)
	state.hp = math.min(state.hp, PlayerService.maxHp(state))
	local character = state.player.Character
	if character then
		task.spawn(attachWeapon, state, character)
	end
	PlayerService.sync(state)
end

local function onCharacter(state: State, character: Model)
	local humanoid = character:WaitForChild("Humanoid", 10) :: Humanoid?
	local root = character:WaitForChild("HumanoidRootPart", 10) :: BasePart?
	if not humanoid or not root or state.player.Character ~= character then
		return
	end
	-- o samurai do jogo no lugar do avatar; o que chegar atrasado também some
	character:WaitForChild("Head", 5)
	if humanoid.RigType == Enum.HumanoidRigType.R15 then
		character:WaitForChild("LeftFoot", 5)
	end
	if state.player.Character ~= character then
		return
	end
	humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
	Skins.apply(character, "ronin")
	Skins.nameplate(character, state.player.DisplayName, state.level, SKIN_TITLE)
	character.ChildAdded:Connect(Skins.hide)
	humanoid.UseJumpPower = true
	humanoid.JumpPower = 0
	humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
	state.downed = false
	state.blocking = false
	state.sprinting = false
	state.hp = PlayerService.maxHp(state)
	task.defer(function()
		if state.checkpoint and state.zone ~= "hub" then
			PlayerService.teleport(state, state.checkpoint :: CFrame)
		end
	end)
	state.weaponLook = ""
	task.spawn(attachWeapon, state, character)
	PlayerService.sync(state)
end

-- ligado pelo Main ao DataService: devolve o perfil salvo e se é seguro gravar
PlayerService.loader = nil :: ((Player) -> (SaveData.Profile?, boolean))?
local loading: { [Player]: boolean } = {}

local function onPlayer(player: Player)
	if PlayerService.states[player] or loading[player] then
		return
	end
	local profile: SaveData.Profile? = nil
	local canSave = false
	local loader = PlayerService.loader
	if loader then
		loading[player] = true
		profile, canSave = loader(player)
		loading[player] = nil
		if player.Parent ~= Players then
			return
		end
	end
	local state: State = {
		player = player,
		level = 1,
		xp = 0,
		gold = 0,
		crystals = 0,
		inventory = Inventory.new(),
		gear = ItemMath.empty(),
		talents = {},
		weaponLook = "",
		hp = DamageMath.maxHp(1, {}),
		energy = Progression.BaseEnergy,
		lastSpendAt = 0,
		zone = "hub",
		downed = false,
		downedUntil = 0,
		combo = 0,
		lastAttackAt = 0,
		attackReadyAt = 0,
		blocking = false,
		blockStartedAt = 0,
		sprinting = false,
		dashReadyAt = 0,
		invulnerableUntil = 0,
		stunnedUntil = 0,
		parryCritUntil = 0,
		skillReadyAt = { 0, 0, 0, 0 },
		upgrades = {},
		offer = nil,
		offerDeadline = 0,
		checkpoint = nil,
		quests = {},
		clears = {},
		best = ItemMath.choice(nil),
		canSave = canSave,
	}
	if profile then
		state.level, state.xp = profile.level, profile.xp
		state.gold, state.crystals = profile.gold, profile.crystals
		state.inventory = profile.inventory
		state.quests = profile.quests
		state.talents = profile.talents
		state.clears = profile.clears
		state.best = profile.best
	end
	state.gear = bonuses(state)
	state.hp = PlayerService.maxHp(state)
	player:SetAttribute("Saving", canSave)
	PlayerService.states[player] = state
	player.CharacterAdded:Connect(function(character)
		onCharacter(state, character)
	end)
	if player.Character then
		task.spawn(onCharacter, state, player.Character)
	end
	PlayerService.sync(state)
	if not canSave then
		PlayerService.notify(state, "Não deu para carregar seu progresso: nada será salvo agora", "toast", 8)
	end
end

function PlayerService.init(serverRemotes: Net.Remotes, spawnAt: CFrame)
	remotes = serverRemotes
	hubSpawn = spawnAt
	Players.PlayerAdded:Connect(onPlayer)
	Players.PlayerRemoving:Connect(function(player)
		local state = PlayerService.states[player]
		if state then
			PlayerService.states[player] = nil
			PlayerService.Removing:Fire(state)
		end
	end)
	for _, player in Players:GetPlayers() do
		task.spawn(onPlayer, player)
	end
end

function PlayerService.step(dt: number)
	local now = PlayerService.now()
	for _, state in PlayerService.states do
		local _, humanoid, root = PlayerService.character(state)
		if humanoid and root then
			if state.sprinting and humanoid.MoveDirection.Magnitude > 0.1 then
				state.energy -= CombatConfig.Sprint.drainPerSecond * dt
				state.lastSpendAt = now
				if state.energy <= 0 then
					state.energy = 0
					state.sprinting = false
				end
			elseif now - state.lastSpendAt >= Progression.EnergyRegenDelay and not state.blocking then
				local regen = Progression.EnergyRegen * (1 + DamageMath.bonus(state.upgrades, "folego") + state.gear.energy)
				state.energy = math.min(Progression.BaseEnergy, state.energy + regen * dt)
			end
			if state.zone == "hub" and not state.downed then
				PlayerService.heal(state, PlayerService.maxHp(state) * Progression.HubHealPerSecond * dt)
			end
			local speed = PlayerService.walkSpeed(state, now)
			if math.abs(humanoid.WalkSpeed - speed) > 0.05 then
				humanoid.WalkSpeed = speed
			end
			-- caiu do mapa: volta para o último ponto seguro
			if root.Position.Y < -40 then
				PlayerService.teleport(state, state.checkpoint or hubSpawn)
			end
		end
		PlayerService.sync(state)
	end
end

return PlayerService
```

5. **Dependências:** Shared (Net, Signal, Config, Logic), World (Models, Skins)
6. **Como testar:** Levar dano de um inimigo, bloquear, aparar, correr até a energia acabar, subir de nível.
7. **Resultado esperado:** Vida, energia, XP, ouro e recargas mudam só no servidor e aparecem na tela; a espada aparece na mão.

---

## Build

1. **Nome:** Build
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > Build
4. **Código completo** (`src/server/World/Build.luau`):

```lua
--!strict
--[[
@nome Build
@tipo ModuleScript
@local ServerScriptService > Server > World > Build
@etapa 2
@depende (nada)
@testar Entrar no jogo e olhar a vila: tudo é montado com peças por estas funções.
@esperado Peças ancoradas, sem superfície com pinos, na posição e cor pedidas.
]]
local Build = {}

export type Props = { [string]: any }

function Build.part(
	parent: Instance,
	name: string,
	size: Vector3,
	cframe: CFrame,
	color: Color3,
	material: Enum.Material?,
	props: Props?
): Part
	local part = Instance.new("Part")
	part.Name = name
	part.Anchored = true
	part.Size = size
	part.CFrame = cframe
	part.Color = color
	part.Material = material or Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	if props then
		for key, value in props do
			(part :: any)[key] = value
		end
	end
	part.Parent = parent
	return part
end

function Build.folder(parent: Instance, name: string): Folder
	local folder = Instance.new("Folder")
	folder.Name = name
	folder.Parent = parent
	return folder
end

function Build.model(parent: Instance?, name: string): Model
	local model = Instance.new("Model")
	model.Name = name
	model.Parent = parent
	return model
end

function Build.prompt(parent: Instance, action: string, object: string, hold: number?): ProximityPrompt
	local prompt = Instance.new("ProximityPrompt")
	prompt.ActionText = action
	prompt.ObjectText = object
	prompt.HoldDuration = hold or 0
	prompt.MaxActivationDistance = 10
	prompt.RequiresLineOfSight = false
	prompt.Parent = parent
	return prompt
end

function Build.light(part: BasePart, color: Color3, range: number, brightness: number)
	local light = Instance.new("PointLight")
	light.Color = color
	light.Range = range
	light.Brightness = brightness
	light.Parent = part
end

-- placa flutuante com um nome (NPCs, portais)
function Build.sign(part: BasePart, text: string, color: Color3, height: number)
	local gui = Instance.new("BillboardGui")
	gui.Name = "Placa"
	gui.Size = UDim2.fromOffset(220, 36)
	gui.StudsOffsetWorldSpace = Vector3.new(0, height, 0)
	gui.MaxDistance = 90
	gui.AlwaysOnTop = false
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Font = Enum.Font.Merriweather
	label.TextScaled = true
	label.TextColor3 = color
	label.TextStrokeTransparency = 0.35
	label.Text = text
	label.Parent = gui
	gui.Parent = part
end

return Build
```

5. **Dependências:** (nada)
6. **Como testar:** Entrar no jogo e olhar a vila: tudo é montado com peças por estas funções.
7. **Resultado esperado:** Peças ancoradas, sem superfície com pinos, na posição e cor pedidas.

---

## HubBuilder

1. **Nome:** HubBuilder
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** ServerScriptService > Server > World > HubBuilder
4. **Código completo** (`src/server/World/HubBuilder.luau`):

```lua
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
```

5. **Dependências:** World.Build, World.Models
6. **Como testar:** Entrar no jogo: a Vila Candeia aparece com ferreiro, capitã, bonecos e os dois portais.
7. **Resultado esperado:** O personagem nasce na praça; os avisos "Missões" e "Afiar espada" aparecem perto dos NPCs.

---

## Health

1. **Nome:** Health
2. **Tipo:** Script
3. **Local no Roblox Studio:** StarterPlayer > StarterCharacterScripts > Health
4. **Código completo** (`src/character/Health.server.luau`):

```lua
--!strict
--[[
@nome Health
@tipo Script
@local StarterPlayer > StarterCharacterScripts > Health
@etapa 2
@depende (nada)
@testar Levar dano e esperar: a vida não volta sozinha na masmorra.
@esperado Substitui o script de regeneração padrão do Roblox; a vida do jogo é do PlayerService.
]]
```

5. **Dependências:** (nada)
6. **Como testar:** Levar dano e esperar: a vida não volta sozinha na masmorra.
7. **Resultado esperado:** Substitui o script de regeneração padrão do Roblox; a vida do jogo é do PlayerService.

---

## ActionController

1. **Nome:** ActionController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > ActionController
4. **Código completo** (`src/client/Controllers/ActionController.luau`):

```lua
--!strict
--[[
@nome ActionController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > ActionController
@etapa 2
@depende Net (Combat), AnimationController, EffectsController, Config.CombatConfig
@testar Atacar perto de um inimigo (o personagem vira para quem está à frente); dar dash enquanto anda.
@esperado O personagem vira para o alvo, anima na hora e o servidor confirma o dano.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local CombatConfig = require(Shared.Config.CombatConfig)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local AnimationController = require(script.Parent.AnimationController)
local EffectsController = require(script.Parent.EffectsController)

local ActionController = {}

local player = Players.LocalPlayer
local remotes: Net.Remotes = {}
local combo = 0
local lastAttack = 0
local nextAttack = 0
local holding = false
local blocking = false
local moving: RBXScriptConnection? = nil

local function parts(): (Model?, Humanoid?, BasePart?)
	local character = player.Character
	if not character then
		return nil, nil, nil
	end
	return character, character:FindFirstChildOfClass("Humanoid"), character:FindFirstChild("HumanoidRootPart") :: BasePart?
end

local function canAct(): boolean
	return player:GetAttribute("Downed") ~= true
end

local function number(name: string): number
	local value = player:GetAttribute(name)
	return if type(value) == "number" then value else 0
end

local function flat(value: Vector3): Vector3
	return Vector3.new(value.X, 0, value.Z)
end

-- para onde o golpe vai: o inimigo mais perto à frente (na direção em que anda ou em que a câmera olha);
-- sem inimigo ao alcance, essa própria direção
function ActionController.aim(range: number): Vector3
	local _, humanoid, root = parts()
	if not root then
		return Vector3.new(0, 0, -1)
	end
	local camera = workspace.CurrentCamera
	local forward = flat(if camera then camera.CFrame.LookVector else root.CFrame.LookVector)
	local walking = flat(if humanoid then humanoid.MoveDirection else Vector3.zero)
	if walking.Magnitude > 0.1 then
		forward = walking
	elseif forward.Magnitude < 0.1 then
		forward = flat(root.CFrame.LookVector)
	end
	forward = forward.Unit
	local zone = player:GetAttribute("Zone")
	local best: Vector3? = nil
	local bestScore = math.huge
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		local model = instance :: Model
		local body = model.PrimaryPart
		if body and model:GetAttribute("Zone") == zone and model:GetAttribute("State") ~= "dead" then
			local to = flat(body.Position - root.Position)
			local distance = to.Magnitude
			if distance > 0.5 and distance < range then
				local facing = to.Unit:Dot(forward)
				-- na frente (até uns 100 graus para cada lado) ou colado no jogador
				if facing > -0.2 or distance < 7 then
					local score = distance * (2 - facing)
					if score < bestScore then
						best, bestScore = to.Unit, score
					end
				end
			end
		end
	end
	return best or forward
end

local function face(direction: Vector3)
	local _, humanoid, root = parts()
	if root and humanoid then
		humanoid.AutoRotate = false
		root.CFrame = CFrame.lookAt(root.Position, root.Position + direction)
		task.delay(0.25, function()
			humanoid.AutoRotate = true
		end)
	end
end

function ActionController.attack()
	local now = os.clock()
	if not canAct() or blocking or now < nextAttack then
		return
	end
	if now - lastAttack > CombatConfig.ComboResetSeconds then
		combo = 1
	else
		combo = combo % #CombatConfig.Combo + 1
	end
	local kind = tostring(player:GetAttribute("WeaponKind") or "espada")
	local weapon = ItemConfig.Weapons[kind] or ItemConfig.Weapons.espada
	lastAttack = now
	nextAttack = now + ItemMath.comboStep(kind, combo).delay
	local direction = ActionController.aim(if weapon.ranged then weapon.length else 16)
	face(direction)
	remotes.Combat:FireServer("attack", direction)
	local character = player.Character
	AnimationController.swing(character, combo, kind)
end

-- segurar o botão repete o combo
function ActionController.hold(on: boolean)
	holding = on
	if on then
		ActionController.attack()
	end
end

function ActionController.block(on: boolean)
	if on and not canAct() then
		return
	end
	if blocking == on then
		return
	end
	blocking = on
	remotes.Combat:FireServer("block", on)
	AnimationController.block(player.Character, on)
end

local function push(direction: Vector3, speed: number, seconds: number)
	local _, _, root = parts()
	if not root then
		return
	end
	if moving then
		moving:Disconnect()
	end
	local start = os.clock()
	moving = RunService.Heartbeat:Connect(function()
		if os.clock() - start > seconds or not root.Parent then
			if moving then
				moving:Disconnect()
				moving = nil
			end
			return
		end
		root.AssemblyLinearVelocity = Vector3.new(direction.X * speed, root.AssemblyLinearVelocity.Y, direction.Z * speed)
	end)
end

function ActionController.dash()
	local _, humanoid, root = parts()
	if not canAct() or not root or not humanoid then
		return
	end
	if number("DashReadyAt") > workspace:GetServerTimeNow() or number("Energy") < CombatConfig.Dash.cost then
		return
	end
	local direction = humanoid.MoveDirection
	if direction.Magnitude < 0.1 then
		direction = root.CFrame.LookVector
	end
	ActionController.block(false)
	remotes.Combat:FireServer("dash")
	AnimationController.act(player.Character, "esquiva")
	push(Vector3.new(direction.X, 0, direction.Z).Unit, CombatConfig.Dash.speed, CombatConfig.Dash.duration)
end

function ActionController.sprint(on: boolean)
	remotes.Combat:FireServer("sprint", on)
end

function ActionController.skill(index: number)
	local skill = CombatConfig.Skills[index]
	if not skill or not canAct() or blocking then
		return
	end
	if number("Skill" .. index .. "ReadyAt") > workspace:GetServerTimeNow() or number("Energy") < skill.energy then
		return
	end
	local direction = ActionController.aim(skill.length or skill.radius or 20)
	face(direction)
	remotes.Combat:FireServer("skill", index, direction)
	AnimationController.act(player.Character, skill.id)
	if skill.id == "investida" then
		push(direction, (skill.length or 20) / 0.22, 0.22)
	end
	EffectsController.sound("click")
end

function ActionController.start(serverRemotes: Net.Remotes)
	remotes = serverRemotes
	RunService.Heartbeat:Connect(function()
		if holding then
			ActionController.attack()
		end
	end)
	player.CharacterAdded:Connect(function()
		blocking = false
		holding = false
	end)
end

return ActionController
```

5. **Dependências:** Net (Combat), AnimationController, EffectsController, Config.CombatConfig
6. **Como testar:** Atacar perto de um inimigo (o personagem vira para quem está à frente); dar dash enquanto anda.
7. **Resultado esperado:** O personagem vira para o alvo, anima na hora e o servidor confirma o dano.

---

## AnimationController

1. **Nome:** AnimationController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > AnimationController
4. **Código completo** (`src/client/Controllers/AnimationController.luau`):

```lua
--!strict
--[[
@nome AnimationController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > AnimationController
@etapa 2
@depende Logic (Poses, ItemMath)
@testar Ficar parado, andar, correr, pular, atacar em combo, usar as habilidades, esquivar, bloquear, apanhar, cair e ser levantado; olhar os inimigos se movendo.
@esperado Animações feitas em código (sem upload) para todos os jogadores: cada um é animado na tela de quem olha.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Poses = require(Shared.Logic.Poses)
local ItemMath = require(Shared.Logic.ItemMath)

local AnimationController = {}

type Scarf = { joint: Weld, base: CFrame, half: number }

type Rig = {
	-- Motor6D (avatar antigo) ou AnimationConstraint (juntas novas do Roblox)
	motors: { [Instance]: { key: string, rest: CFrame } },
	scarves: { Scarf },
	pose: Poses.Pose,
	scanAt: number,
	found: boolean,
	since: number,
	warned: boolean?,
	phase: number,
	airborne: boolean,
	calm: number, -- há quanto tempo parou de subir ou cair
	landedAt: number?,
	downedAt: number?,
	risenAt: number?,
	action: string?,
	actionAt: number,
	duration: number,
}

local rigs: { [Model]: Rig } = {}
local blocking: { [Model]: boolean? } = {}
local angles: { [Motor6D]: number } = {}
local stateSince: { [Model]: { state: string, at: number } } = {}

-- reações que um golpe já começado não deixa passar por cima
local WEAK = { dano = true, recuo = true }

local function rigOf(character: Model): Rig
	local rig = rigs[character]
	if not rig then
		local made: Rig = {
			motors = {},
			scarves = {},
			pose = {},
			scanAt = 0,
			found = false,
			since = os.clock(),
			phase = 0,
			airborne = false,
			calm = 0,
			actionAt = 0,
			duration = 0,
		}
		rigs[character] = made
		return made
	end
	return rig
end

-- o Roblox está trocando o Motor6D do avatar pelo AnimationConstraint: as duas juntas têm Transform
local function isJoint(item: Instance): boolean
	return item:IsA("Motor6D") or item:IsA("AnimationConstraint")
end

local function keyOf(item: Instance): string?
	local key = Poses.Motors[item.Name]
	if key or item:IsA("Motor6D") then
		return key
	end
	-- junta nova com outro nome: vale o membro que ela move
	local attachment = (item :: any).Attachment1
	local limb = attachment and attachment.Parent
	return limb and Poses.Limbs[limb.Name]
end

-- só a rotação em que a junta descansa
local function restOf(item: Instance): CFrame
	local joint = item :: any
	local frame: CFrame? = nil
	if item:IsA("Motor6D") then
		frame = joint.C0
	elseif joint.Attachment0 then
		frame = joint.Attachment0.CFrame
	end
	return if frame then frame - frame.Position else CFrame.new()
end

-- a animação padrão só sai de cena quando estas poses têm juntas para mexer
local function quiet(character: Model)
	local animate = character:FindFirstChild("Animate")
	if not (animate and animate:IsA("LocalScript") and animate.Enabled) then
		return
	end
	animate.Enabled = false
	local humanoid = character:FindFirstChildOfClass("Humanoid")
	local animator = humanoid and humanoid:FindFirstChildOfClass("Animator")
	if animator then
		for _, track in animator:GetPlayingAnimationTracks() do
			track:Stop(0)
		end
	end
end

-- as juntas e o cachecol podem chegar depois do personagem: procura de novo até achar
local function scan(rig: Rig, player: Player, character: Model)
	for _, item in character:GetDescendants() do
		if isJoint(item) and not rig.motors[item] then
			local key = keyOf(item)
			if key then
				rig.motors[item] = { key = key, rest = restOf(item) }
				rig.found = true
			end
		end
	end
	if #rig.scarves == 0 then
		local costume = character:FindFirstChild("Visual")
		if costume then
			for _, part in costume:GetChildren() do
				local joint = part:FindFirstChild("Costura")
				if joint and part:IsA("BasePart") and part:GetAttribute("Balanca") then
					local weld = joint :: Weld
					table.insert(rig.scarves, { joint = weld, base = weld.C0, half = part.Size.Y / 2 })
				end
			end
		end
	end
	if player ~= Players.LocalPlayer then
		return
	end
	if rig.found then
		quiet(character)
	elseif not rig.warned and os.clock() - rig.since > 5 then
		-- aparece no console do jogo (F9), para dar para ver o que o Roblox montou
		rig.warned = true
		local seen = {}
		for _, item in character:GetDescendants() do
			if item:IsA("JointInstance") or item:IsA("Constraint") then
				table.insert(seen, item.ClassName .. " " .. item.Name)
			end
		end
		warn("[Eclipse] sem juntas para animar: " .. table.concat(seen, ", "))
	end
end

function AnimationController.act(character: Model?, name: string, seconds: number?)
	if not character then
		return
	end
	local rig = rigOf(character)
	local now = os.clock()
	if WEAK[name] and rig.action and not WEAK[rig.action] and now - rig.actionAt < rig.duration then
		return
	end
	if name == "quebra" then
		blocking[character] = nil
	end
	rig.action = name
	rig.actionAt = now
	rig.duration = seconds or Poses.Durations[name] or 0.3
end

function AnimationController.swing(character: Model?, combo: number, kind: string?)
	local weapon = kind or "espada"
	local name = Poses.forSwing(weapon, combo)
	-- a arma pesada bate mais devagar, e o desenho do golpe acompanha
	AnimationController.act(character, name, ItemMath.comboStep(weapon, combo).delay)
end

function AnimationController.block(character: Model?, on: boolean)
	if character then
		blocking[character] = if on then true else nil
	end
end

local function animatePlayer(player: Player, character: Model, dt: number, clock: number)
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then
		return
	end
	local rig = rigOf(character)
	if clock >= rig.scanAt then
		rig.scanAt = clock + (if rig.found and #rig.scarves > 0 then 2 else 0.3)
		scan(rig, player, character)
	end
	if not rig.found then
		return
	end
	local velocity = root.AssemblyLinearVelocity
	local speed = math.sqrt(velocity.X * velocity.X + velocity.Z * velocity.Z)
	local vertical = velocity.Y
	if math.abs(vertical) > (if rig.airborne then 2 else 10) then
		rig.airborne = true
		rig.calm = 0
	elseif rig.airborne then
		rig.calm += dt
		-- no alto do pulo a velocidade passa por zero: só conta como chão se ficar parada um instante
		if rig.calm > 0.1 then
			rig.airborne = false
			rig.landedAt = clock
		end
	end
	local down = player:GetAttribute("Downed") == true
	if down and not rig.downedAt then
		rig.downedAt = clock
		rig.action = nil
		blocking[character] = nil
	elseif not down and rig.downedAt then
		rig.downedAt = nil
		rig.risenAt = clock
	end
	local run = math.clamp((speed - 17) / 5, 0, 1)
	rig.phase = (rig.phase + dt * 2 * math.pi * speed / (7 + 3 * run)) % (2 * math.pi)
	local action = rig.action
	local progress = 0
	if action then
		progress = (clock - rig.actionAt) / rig.duration
		if progress >= 1 then
			rig.action = nil
			action = nil
		end
	end
	local guard = blocking[character] == true
	if player ~= Players.LocalPlayer then
		guard = player:GetAttribute("Blocking") == true
	end
	local target = Poses.sample({
		clock = clock,
		phase = rig.phase,
		speed = speed,
		airborne = rig.airborne,
		vertical = vertical,
		landed = if rig.landedAt then clock - rig.landedAt else nil,
		action = action,
		progress = progress,
		blocking = guard,
		downed = if rig.downedAt then clock - rig.downedAt else nil,
		risen = if rig.risenAt then clock - rig.risenAt else nil,
	})
	-- transições suaves; nos golpes, quase sem atraso
	local alpha = 1 - math.exp(-(if action then 34 else 14) * dt)
	for key, goal in target do
		local current = rig.pose[key] or goal
		local delta = goal - current
		if key == "root" then
			-- uma volta inteira do redemoinho termina onde começou
			delta = Vector3.new(delta.X, (delta.Y + 180) % 360 - 180, delta.Z)
		end
		rig.pose[key] = current + delta * alpha
	end
	for joint, info in rig.motors do
		(joint :: any).Transform = Poses.transform(rig.pose, info.key, info.rest)
	end
	-- o cachecol voa para trás conforme a velocidade
	local lift = math.min(62, speed * 2.8) + (if rig.airborne then math.clamp(-vertical, -8, 30) else 0)
	for index, scarf in rig.scarves do
		local flutter = math.sin(clock * (2.6 + speed * 0.35) + index * 1.9) * (3 + speed * 0.25)
		local angle = -math.rad(math.clamp(4 + lift + flutter, -3, 80))
		scarf.joint.C0 = scarf.base * CFrame.new(0, scarf.half, 0) * CFrame.Angles(angle, 0, 0) * CFrame.new(0, -scarf.half, 0)
	end
end

local function approach(motor: Motor6D, goal: number, dt: number): number
	local value = angles[motor] or 0
	value += (goal - value) * math.min(1, dt * 16)
	angles[motor] = value
	return value
end

local function animateEnemy(model: Model, dt: number, clock: number)
	local root = model.PrimaryPart
	if not root then
		return
	end
	local state = tostring(model:GetAttribute("State") or "idle")
	local previous = stateSince[model]
	local since = clock
	if previous and previous.state == state then
		since = previous.at
	else
		stateSince[model] = { state = state, at = clock }
	end
	local age = clock - since
	local walking = state == "chase" or root.AssemblyLinearVelocity.Magnitude > 2
	for _, motor in root:GetChildren() do
		if motor:IsA("Motor6D") then
			local name = motor.Name
			if name == "Braco" or name == "Braco2" then
				local boss = model:GetAttribute("Boss") == true
				local goal = if walking then math.sin(clock * 9) * 30 else math.sin(clock * 1.7) * 5
				if state == "windup" then
					goal = if boss then 42 else 155
				elseif state == "attack" or (state == "recover" and age < 0.3) then
					goal = if boss then -28 else 25
				elseif state == "stunned" then
					goal = -12
				end
				motor.Transform = CFrame.Angles(math.rad(approach(motor, goal, dt)), 0, 0)
			elseif name == "Cabeca" then
				local tilt = if state == "stunned"
					then math.sin(clock * 12) * 0.25
					else math.sin(clock * (if walking then 9 else 2)) * 0.06
				motor.Transform = CFrame.Angles(0, 0, tilt)
			elseif name == "Corpo" then
				local height = math.sin(clock * (if walking then 10 else 3)) * (if walking then 0.35 else 0.1)
				if state == "windup" then
					height = -0.45
				elseif state == "attack" then
					height = math.sin(math.clamp(age / 0.45, 0, 1) * math.pi) * 4
				end
				motor.Transform = CFrame.new(0, height, 0)
			end
		end
	end
	if state == "dead" then
		for _, part in model:GetDescendants() do
			if part:IsA("BasePart") and part ~= root then
				part.LocalTransparencyModifier = math.min(1, age * 1.2)
			end
		end
	end
end

function AnimationController.start()
	RunService.Stepped:Connect(function(_time: number, dt: number)
		local clock = os.clock()
		for _, player in Players:GetPlayers() do
			local character = player.Character
			if character then
				animatePlayer(player, character, dt, clock)
			end
		end
		for character in rigs do
			if not character.Parent then
				rigs[character] = nil
				blocking[character] = nil
			end
		end
		for _, model in CollectionService:GetTagged("EclipseEnemy") do
			animateEnemy(model :: Model, dt, clock)
		end
	end)
	CollectionService:GetInstanceRemovedSignal("EclipseEnemy"):Connect(function(model: Instance)
		stateSince[model :: Model] = nil
		for _, child in model:GetDescendants() do
			if child:IsA("Motor6D") then
				angles[child] = nil
			end
		end
	end)
end

return AnimationController
```

5. **Dependências:** Logic (Poses, ItemMath)
6. **Como testar:** Ficar parado, andar, correr, pular, atacar em combo, usar as habilidades, esquivar, bloquear, apanhar, cair e ser levantado; olhar os inimigos se movendo.
7. **Resultado esperado:** Animações feitas em código (sem upload) para todos os jogadores: cada um é animado na tela de quem olha.

---

## CameraController

1. **Nome:** CameraController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > CameraController
4. **Código completo** (`src/client/Controllers/CameraController.luau`):

```lua
--!strict
--[[
@nome CameraController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > CameraController
@etapa 2
@depende (nada)
@testar Girar a câmera (botão direito no PC, arrastar no celular), aproximar (roda ou pinça), entrar num portal e levar um golpe.
@esperado A câmera normal do Roblox, em terceira pessoa, que o jogador gira; depois do portal ela fica atrás do personagem.
]]
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local CameraController = {}

local MIN_ZOOM, START_ZOOM, MAX_ZOOM = 8, 17, 28

local player = Players.LocalPlayer
local shake = 0
local settings: { shake: boolean } = { shake = true }

function CameraController.shake(strength: number)
	if settings.shake then
		shake = math.min(1.2, shake + strength)
	end
end

-- depois de um teleporte, a câmera volta para trás do personagem
local function behind()
	local camera = workspace.CurrentCamera
	local character = player.Character
	local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not camera or not root then
		return
	end
	local look = root.CFrame.LookVector
	local flat = Vector3.new(look.X, 0, look.Z)
	if flat.Magnitude < 0.1 then
		return
	end
	local from = root.Position - flat.Unit * START_ZOOM + Vector3.new(0, 7, 0)
	camera.CFrame = CFrame.lookAt(from, root.Position + Vector3.new(0, 2, 0))
end

local function update(dt: number)
	local camera = workspace.CurrentCamera
	local character = player.Character
	local humanoid = character and character:FindFirstChildOfClass("Humanoid")
	if not camera or not humanoid then
		return
	end
	if camera.CameraType ~= Enum.CameraType.Custom then
		camera.CameraType = Enum.CameraType.Custom
	end
	if camera.CameraSubject ~= humanoid then
		camera.CameraSubject = humanoid
	end
	-- o tremor dos golpes mexe só no ponto que a câmera segue
	local jitter = Vector3.zero
	if shake > 0.01 then
		jitter = Vector3.new(math.sin(os.clock() * 71), math.sin(os.clock() * 93), 0) * shake * 0.5
		shake *= math.exp(-9 * dt)
	end
	humanoid.CameraOffset = jitter
end

function CameraController.start(shared: { shake: boolean })
	settings = shared
	-- começa um pouco afastada; o jogador aproxima e afasta à vontade depois
	player.CameraMaxZoomDistance = MAX_ZOOM
	player.CameraMinZoomDistance = START_ZOOM
	task.delay(1, function()
		player.CameraMinZoomDistance = MIN_ZOOM
	end)
	RunService:BindToRenderStep("EclipseCamera", Enum.RenderPriority.Camera.Value - 1, update)
	player:GetAttributeChangedSignal("Zone"):Connect(function()
		task.delay(0.2, behind)
	end)
end

return CameraController
```

5. **Dependências:** (nada)
6. **Como testar:** Girar a câmera (botão direito no PC, arrastar no celular), aproximar (roda ou pinça), entrar num portal e levar um golpe.
7. **Resultado esperado:** A câmera normal do Roblox, em terceira pessoa, que o jogador gira; depois do portal ela fica atrás do personagem.

---

## EffectsController

1. **Nome:** EffectsController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > EffectsController
4. **Código completo** (`src/client/Controllers/EffectsController.luau`):

```lua
--!strict
--[[
@nome EffectsController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > EffectsController
@etapa 2
@depende Net (eventos Fx), CameraController, AnimationController, HudController, UI.Theme
@testar Bater, aparar, usar habilidades, ver os avisos vermelhos no chão dos inimigos.
@esperado Números de dano, faíscas, arcos, avisos, flechas e sons; tudo some sozinho.
]]
local Debris = game:GetService("Debris")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local SoundService = game:GetService("SoundService")
local TweenService = game:GetService("TweenService")

local Theme = require(script.Parent.Parent.UI.Theme)
local ItemConfig = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared").Config.ItemConfig)
local AnimationController = require(script.Parent.AnimationController)
local CameraController = require(script.Parent.CameraController)
local HudController = require(script.Parent.HudController)

local rgb = Color3.fromRGB
local v = Vector3.new

-- sons que vêm com o Roblox: provisórios, até termos os nossos
local SOUNDS: { [string]: { id: string, volume: number, speed: number } } = {
	swing = { id = "rbxasset://sounds/swordslash.wav", volume = 0.35, speed = 1.1 },
	hit = { id = "rbxasset://sounds/action_jump_land.mp3", volume = 0.5, speed = 1.5 },
	crit = { id = "rbxasset://sounds/action_jump_land.mp3", volume = 0.8, speed = 0.9 },
	parry = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.6, speed = 1.4 },
	hurt = { id = "rbxasset://sounds/snap.mp3", volume = 0.6, speed = 0.7 },
	skill = { id = "rbxasset://sounds/swordlunge.wav", volume = 0.5, speed = 0.8 },
	good = { id = "rbxasset://sounds/electronicpingshort.wav", volume = 0.5, speed = 0.8 },
	click = { id = "rbxasset://sounds/clickfast.wav", volume = 0.4, speed = 1 },
}

local EffectsController = {}

local folder: Folder
local settings: { sound: boolean } = { sound = true }
local numbers = 0
local lastPlayed: { [string]: number } = {}
local shots: { [number]: { part: Part, dir: Vector3, speed: number, expires: number } } = {}

function EffectsController.sound(name: string)
	local info = SOUNDS[name]
	if not settings.sound or not info or os.clock() - (lastPlayed[name] or 0) < 0.06 then
		return
	end
	lastPlayed[name] = os.clock()
	local sound = Instance.new("Sound")
	sound.SoundId = info.id
	sound.Volume = info.volume
	sound.PlaybackSpeed = info.speed
	sound.Parent = SoundService
	sound:Play()
	Debris:AddItem(sound, 3)
end

local function part(size: Vector3, cframe: CFrame, color: Color3, transparency: number, life: number): Part
	local piece = Instance.new("Part")
	piece.Anchored = true
	piece.CanCollide = false
	piece.CanQuery = false
	piece.CanTouch = false
	piece.CastShadow = false
	piece.Material = Enum.Material.Neon
	piece.Size = size
	piece.CFrame = cframe
	piece.Color = color
	piece.Transparency = transparency
	piece.Parent = folder
	Debris:AddItem(piece, life)
	return piece
end

local function fade(piece: BasePart, seconds: number, goal: { [string]: any }?)
	local target: { [string]: any } = goal or {}
	target.Transparency = 1
	TweenService:Create(piece, TweenInfo.new(seconds, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), target):Play()
end

local function burst(position: Vector3, color: Color3, count: number)
	for index = 1, count do
		local angle = index / count * math.pi * 2 + math.random()
		local out = v(math.cos(angle), 0.6 + math.random(), math.sin(angle)) * (2 + math.random() * 2)
		local bit = part(v(0.35, 0.35, 0.35), CFrame.new(position), color, 0, 0.45)
		fade(bit, 0.4, { CFrame = CFrame.new(position + out) * CFrame.Angles(angle, angle, 0) })
	end
end

function EffectsController.number(position: Vector3, text: string, color: Color3, size: number)
	if numbers >= 24 then
		return
	end
	numbers += 1
	local anchor =
		part(v(0.2, 0.2, 0.2), CFrame.new(position + v(math.random() * 2 - 1, 2.5, math.random() * 2 - 1)), color, 1, 0.8)
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(200, 50)
	gui.AlwaysOnTop = true
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Size = UDim2.fromScale(1, 1)
	label.Font = Theme.bold
	label.TextSize = size
	label.TextColor3 = color
	label.TextStrokeColor3 = Theme.ink
	label.TextStrokeTransparency = 0.2
	label.Text = text
	label.Parent = gui
	gui.Parent = anchor
	TweenService:Create(anchor, TweenInfo.new(0.7), { CFrame = anchor.CFrame + v(0, 2.5, 0) }):Play()
	task.delay(0.75, function()
		numbers -= 1
	end)
end

local function characterOf(userId: number): Model?
	local player = Players:GetPlayerByUserId(userId)
	return player and player.Character
end

local function arc(character: Model, combo: number, range: number, width: number)
	local root = character:FindFirstChild("HumanoidRootPart") :: BasePart?
	if not root then
		return
	end
	local spread = math.min(width, 220)
	local radius = math.max(3.5, range - 3)
	local color = if combo == 3 then rgb(255, 204, 120) else rgb(226, 236, 255)
	local segments = 9
	for index = 0, segments do
		local t = index / segments
		local angle = math.rad(-spread / 2 + spread * (if combo == 2 then 1 - t else t))
		local frame = root.CFrame * CFrame.Angles(0, angle, 0) * CFrame.new(0, 0.2, -radius)
		local bit = part(v(radius * math.rad(spread) / segments, 0.25, 0.9), frame, color, 0.35 + 0.4 * (1 - t), 0.25)
		fade(bit, 0.2)
	end
end

local function ringOf(center: Vector3, radius: number, width: number, color: Color3, transparency: number, life: number): { Part }
	local list: { Part } = {}
	local segments = 28
	for index = 1, segments do
		local angle = index / segments * math.pi * 2
		local at = center + v(math.cos(angle), 0, math.sin(angle)) * radius
		local length = 2 * math.pi * radius / segments + 0.3
		table.insert(list, part(v(length, 0.2, width), CFrame.lookAt(at, center), color, transparency, life))
	end
	return list
end

local function disc(center: Vector3, radius: number, color: Color3, transparency: number, life: number): Part
	local piece =
		part(v(0.2, radius * 2, radius * 2), CFrame.new(center) * CFrame.Angles(0, 0, math.pi / 2), color, transparency, life)
	piece.Shape = Enum.PartType.Cylinder
	return piece
end

-- o aviso no chão: a parte cheia cresce até o instante do golpe
local function telegraph(data: { [string]: any })
	local red = rgb(236, 72, 92)
	local ground = (data.ground or 0) + 0.25
	local duration: number = data.duration
	local life = duration + 0.1
	if data.shape == "circle" then
		local center = v(data.position.X, ground, data.position.Z)
		ringOf(center, data.radius, 0.4, red, 0.1, life)
		local fill = disc(center, 0.5, red, 0.65, life)
		TweenService
			:Create(fill, TweenInfo.new(duration, Enum.EasingStyle.Linear), { Size = v(0.2, data.radius * 2, data.radius * 2) })
			:Play()
	elseif data.shape == "rect" then
		local from = v(data.from.X, ground, data.from.Z)
		local frame = CFrame.lookAt(from, from + data.dir)
		part(v(data.width, 0.15, data.length), frame * CFrame.new(0, 0, -data.length / 2), red, 0.75, life)
		local fill = part(v(data.width, 0.2, 0.2), frame, red, 0.45, life)
		TweenService:Create(fill, TweenInfo.new(duration, Enum.EasingStyle.Linear), {
			Size = v(data.width, 0.2, data.length),
			CFrame = frame * CFrame.new(0, 0, -data.length / 2),
		}):Play()
	else
		local center = v(data.position.X, ground, data.position.Z)
		ringOf(center, data.inner, 0.5, rgb(150, 240, 170), 0.1, life)
		local band = ringOf(center, (data.inner + data.outer) / 2, data.outer - data.inner, red, 0.85, life)
		for _, piece in band do
			TweenService:Create(piece, TweenInfo.new(duration, Enum.EasingStyle.Linear), { Transparency = 0.45 }):Play()
		end
	end
end

local function skill(data: { [string]: any })
	local position: Vector3 = data.position
	local mine = data.userId == Players.LocalPlayer.UserId
	if not mine then
		AnimationController.act(characterOf(data.userId), data.skill)
	end
	EffectsController.sound("skill")
	if data.skill == "redemoinho" then
		for _, piece in ringOf(position, 3, 1.4, rgb(226, 236, 255), 0.2, 0.45) do
			local out = piece.Position + (piece.Position - position).Unit * (data.radius - 3)
			fade(piece, 0.4, { CFrame = CFrame.lookAt(out, position) })
		end
		CameraController.shake(if mine then 0.3 else 0)
	elseif data.skill == "lamina_lunar" then
		local frame = CFrame.lookAt(position, position + data.dir)
		for index = -3, 3 do
			local piece = part(
				v(data.width / 6, 0.5, 1.6),
				frame * CFrame.new(index * data.width / 7, 0, -2 + math.abs(index) * 0.7),
				rgb(186, 150, 255),
				0.1,
				0.4
			)
			fade(piece, 0.38, { CFrame = piece.CFrame + data.dir * data.length })
		end
	elseif data.skill == "investida" then
		local frame = CFrame.lookAt(position, position + data.dir)
		local trail = part(
			v(data.width * 0.6, 0.4, data.length),
			frame * CFrame.new(0, -1.5, -data.length / 2),
			rgb(255, 170, 80),
			0.35,
			0.45
		)
		fade(trail, 0.4)
	elseif data.skill == "aurora" then
		local wave = disc(position - v(0, 2.5, 0), 2, rgb(130, 236, 160), 0.5, 0.7)
		fade(wave, 0.65, { Size = v(0.2, data.radius * 2, data.radius * 2) })
	end
end

local function hit(data: { [string]: any })
	local position: Vector3 = data.position
	if data.burn then
		EffectsController.number(position, tostring(data.amount), rgb(255, 150, 70), 16)
		return
	end
	if data.crit then
		EffectsController.number(position, tostring(data.amount) .. "!", Theme.gold, 30)
		burst(position, Theme.gold, 8)
		EffectsController.sound("crit")
		CameraController.shake(0.25)
	else
		EffectsController.number(position, tostring(data.amount), Theme.cream, 21)
		burst(position, rgb(216, 226, 240), 5)
		EffectsController.sound("hit")
		CameraController.shake(0.1)
	end
	local model: Model? = data.model
	if model and model.Parent then
		local highlight = Instance.new("Highlight")
		highlight.FillColor = rgb(255, 255, 255)
		highlight.FillTransparency = 0.35
		highlight.OutlineTransparency = 1
		highlight.DepthMode = Enum.HighlightDepthMode.Occluded
		highlight.Parent = model
		Debris:AddItem(highlight, 0.09)
	end
end

-- o tiro do arco e a onda do cajado
local function bolt(data: { [string]: any })
	local origin: Vector3, dir: Vector3 = data.position, data.dir
	local length: number, width: number = data.length, data.width
	local magic = data.kind == "cajado"
	local color = if magic then rgb(186, 150, 255) else rgb(255, 232, 170)
	local frame = CFrame.lookAt(origin, origin + dir)
	local head = part(
		v(if magic then width * 0.35 else 0.3, if magic then 0.9 else 0.3, if magic then 1.4 else 3),
		frame * CFrame.new(0, 0.4, -2),
		color,
		0.05,
		0.35
	)
	TweenService:Create(head, TweenInfo.new(0.16), { CFrame = frame * CFrame.new(0, 0.4, -length) }):Play()
	local trail = part(v(width * 0.3, 0.15, length), frame * CFrame.new(0, 0.3, -length / 2), color, 0.6, 0.3)
	fade(trail, 0.25)
end

function EffectsController.handle(data: { [string]: any })
	local kind = data.type
	local mine = data.userId == Players.LocalPlayer.UserId
	if kind == "swing" then
		local character = characterOf(data.userId)
		if character then
			if not mine then
				AnimationController.swing(character, data.combo, data.kind)
			end
			local weapon = ItemConfig.Weapons[data.kind]
			if weapon and weapon.ranged then
				bolt(data)
			else
				arc(character, data.combo, data.range, data.arc)
			end
		end
		EffectsController.sound("swing")
	elseif kind == "hit" then
		hit(data)
	elseif kind == "playerHit" then
		local position: Vector3 = data.position
		local reaction = { parry = "aparar", block = "recuo", guardbreak = "quebra" }
		AnimationController.act(characterOf(data.userId), reaction[data.outcome] or "dano")
		if data.outcome == "parry" then
			EffectsController.number(position, "APAROU!", Theme.energy, 26)
			burst(position, Theme.energy, 10)
			EffectsController.sound("parry")
		else
			local color = if data.outcome == "block" then Theme.muted else Theme.hp
			EffectsController.number(position, "-" .. tostring(data.amount), color, 20)
			if mine then
				EffectsController.sound("hurt")
				CameraController.shake(if data.outcome == "block" then 0.2 else 0.55)
				if data.outcome ~= "block" then
					HudController.flash()
				end
			end
		end
	elseif kind == "telegraph" then
		telegraph(data)
	elseif kind == "skill" then
		skill(data)
	elseif kind == "projectile" then
		local frame = CFrame.lookAt(data.from, data.from + data.dir)
		local arrow = part(v(0.35, 0.35, 2.4), frame, rgb(196, 140, 255), 0, data.life + 0.1)
		shots[data.id] = { part = arrow, dir = data.dir, speed = data.speed, expires = os.clock() + data.life }
	elseif kind == "projectileEnd" then
		local shot = shots[data.id]
		if shot then
			burst(shot.part.Position, rgb(196, 140, 255), 4)
			shot.part:Destroy()
			shots[data.id] = nil
		end
	elseif kind == "death" then
		burst(data.position, rgb(150, 96, 220), 12)
	elseif kind == "spawn" then
		local puff = disc(data.position + v(0, 0.3, 0), 0.5, rgb(150, 96, 220), 0.3, 0.6)
		fade(puff, 0.55, { Size = v(0.2, 7, 7) })
	elseif kind == "heal" then
		if data.position and data.amount > 0 then
			EffectsController.number(data.position, "+" .. tostring(data.amount), Theme.good, 22)
		end
		EffectsController.sound("good")
	elseif kind == "levelup" or kind == "forge" then
		local character = characterOf(data.userId)
		local root = character and character:FindFirstChild("HumanoidRootPart") :: BasePart?
		if root then
			local column = part(v(4, 12, 4), CFrame.new(root.Position + v(0, 3, 0)), Theme.gold, 0.55, 0.8)
			fade(column, 0.75, { Size = v(0.5, 18, 0.5) })
		end
		EffectsController.sound("good")
	elseif kind == "dash" then
		if not mine then
			AnimationController.act(characterOf(data.userId), "esquiva")
		end
		local ghost = part(v(2, 4, 1), CFrame.new(data.position), rgb(170, 220, 255), 0.55, 0.35)
		fade(ghost, 0.3)
	end
end

function EffectsController.start(shared: { sound: boolean })
	settings = shared
	folder = Instance.new("Folder")
	folder.Name = "EclipseFx"
	folder.Parent = workspace
	RunService.RenderStepped:Connect(function(dt: number)
		for id, shot in shots do
			if os.clock() >= shot.expires or not shot.part.Parent then
				shot.part:Destroy()
				shots[id] = nil
			else
				shot.part.CFrame += shot.dir * shot.speed * dt
			end
		end
	end)
end

return EffectsController
```

5. **Dependências:** Net (eventos Fx), CameraController, AnimationController, HudController, UI.Theme
6. **Como testar:** Bater, aparar, usar habilidades, ver os avisos vermelhos no chão dos inimigos.
7. **Resultado esperado:** Números de dano, faíscas, arcos, avisos, flechas e sons; tudo some sozinho.

---

## HudController

1. **Nome:** HudController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > HudController
4. **Código completo** (`src/client/Controllers/HudController.luau`):

```lua
--!strict
--[[
@nome HudController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > HudController
@etapa 2
@depende UI (Theme, Widgets, PixelIcon), Config.CombatConfig, evento Notice e atributos do jogador
@testar Entrar na masmorra, levar dano, usar habilidades, enfrentar o chefe, cair.
@esperado Vida, energia, XP, nível, ouro, cristais, objetivo, barra do chefe, vida sobre os inimigos e recargas.
]]
local CollectionService = game:GetService("CollectionService")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local UserInputService = game:GetService("UserInputService")

local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local Widgets = require(UI.Widgets)
local PixelIcon = require(UI.PixelIcon)
local CombatConfig = require(ReplicatedStorage:WaitForChild("Shared").Config.CombatConfig)

local SKILL_ICONS = { "redemoinho", "lua", "sol", "aurora" }

local HudController = {}
HudController.skillIcons = SKILL_ICONS

local player = Players.LocalPlayer
local gui: ScreenGui
local scale: UIScale
local hpBar: Widgets.Bar
local energyBar: Widgets.Bar
local xpBar: Widgets.Bar
local bossBar: Widgets.Bar
local bossName: TextLabel
local bossFrame: Frame
local levelLabel: TextLabel
local goldLabel: TextLabel
local crystalLabel: TextLabel
local objectiveLabel: TextLabel
local bannerLabel: TextLabel
local toastList: Frame
local portalLabel: TextLabel
local allyList: Frame
local allyRows: { [number]: { frame: Frame, bar: Widgets.Bar } } = {}
local allyClock = 0
local damageFlash: Frame
local downedFrame: Frame
local downedLabel: TextLabel
local bannerToken = 0
local portalUntil = 0
local cooldowns: { { update: (number, number) -> (), ready: string, total: () -> number } } = {}
local enemyBars: { [Model]: BillboardGui } = {}

local function attr(name: string): number
	local value = player:GetAttribute(name)
	return if type(value) == "number" then value else 0
end

function HudController.touchOnly(): boolean
	return UserInputService.TouchEnabled and not UserInputService.MouseEnabled
end

function HudController.gui(): ScreenGui
	return gui
end

-- uma habilidade (ou a esquiva) mostra a sombra de recarga sobre `button`
function HudController.addCooldown(button: GuiObject, readyAttribute: string, total: () -> number)
	table.insert(cooldowns, { update = Widgets.cooldown(button), ready = readyAttribute, total = total })
end

local function refresh()
	local maxHp = math.max(1, attr("MaxHP"))
	hpBar.set(attr("HP") / maxHp, attr("HP") .. " / " .. maxHp)
	energyBar.set(attr("Energy") / math.max(1, attr("MaxEnergy")), "")
	xpBar.set(attr("XP") / math.max(1, attr("XPNext")), "")
	levelLabel.Text = "Nv " .. math.max(1, attr("Level"))
	goldLabel.Text = tostring(attr("Gold"))
	crystalLabel.Text = tostring(attr("Crystals"))
	downedFrame.Visible = player:GetAttribute("Downed") == true
end

-- quem é do grupo, ou está na mesma masmorra, aparece com a barra de vida
local function updateAllies()
	local party = attr("Party")
	local zone = player:GetAttribute("Zone")
	local seen: { [number]: boolean } = {}
	for _, other in Players:GetPlayers() do
		local grouped = party ~= 0 and other:GetAttribute("Party") == party
		local together = zone ~= "hub" and other:GetAttribute("Zone") == zone
		if other ~= player and (grouped or together) then
			local id = other.UserId
			seen[id] = true
			local row = allyRows[id]
			if not row then
				local frame = Widgets.frame({
					Name = "Aliado_" .. id,
					BackgroundTransparency = 1,
					Size = UDim2.new(1, 0, 0, 30),
					Parent = allyList,
				})
				Widgets.label(other.DisplayName, 13, Theme.cream, Theme.bold, {
					Size = UDim2.new(1, 0, 0, 16),
					TextXAlignment = Enum.TextXAlignment.Left,
					TextStrokeTransparency = 0.4,
					Parent = frame,
				})
				local bar =
					Widgets.bar(Theme.hp, { Size = UDim2.new(1, 0, 0, 10), Position = UDim2.fromOffset(0, 18), Parent = frame })
				row = { frame = frame, bar = bar }
				allyRows[id] = row
			end
			local shown = row :: { frame: Frame, bar: Widgets.Bar }
			local hp, maxHp = other:GetAttribute("HP"), other:GetAttribute("MaxHP")
			if type(hp) == "number" and type(maxHp) == "number" then
				shown.bar.set(hp / math.max(1, maxHp), "")
			end
		end
	end
	for id, row in allyRows do
		if not seen[id] then
			row.frame:Destroy()
			allyRows[id] = nil
		end
	end
end

function HudController.flash()
	damageFlash.BackgroundTransparency = 0.72
	TweenService:Create(damageFlash, TweenInfo.new(0.4), { BackgroundTransparency = 1 }):Play()
end

local function toast(text: string, seconds: number, color: Color3?)
	local label = Widgets.label(text, 16, color or Theme.cream, Theme.body, {
		Size = UDim2.new(1, 0, 0, 32),
		BackgroundTransparency = 0.15,
		BackgroundColor3 = Theme.panel,
		Parent = toastList,
	})
	Widgets.corner(label, 6)
	task.delay(seconds, function()
		label:Destroy()
	end)
end

function HudController.notice(data: { text: string, kind: string, seconds: number, color: Color3? })
	if data.kind == "objective" then
		objectiveLabel.Text = data.text
		objectiveLabel.Visible = data.text ~= ""
	elseif data.kind == "banner" then
		bannerToken += 1
		local token = bannerToken
		bannerLabel.Text = data.text
		bannerLabel.TextTransparency = 0
		bannerLabel.TextStrokeTransparency = 0.3
		bannerLabel.Visible = true
		task.delay(data.seconds, function()
			if token == bannerToken then
				bannerLabel.Visible = false
			end
		end)
	elseif data.kind == "portal" then
		portalLabel.Text = data.text
		portalLabel.Visible = true
		portalUntil = os.clock() + data.seconds
	elseif data.text ~= "" then
		toast(data.text, data.seconds, data.color)
	end
end

local function addEnemyBar(instance: Instance)
	local model = instance :: Model
	local root = model.PrimaryPart or model:WaitForChild("HumanoidRootPart", 5) :: BasePart?
	if not root or model:GetAttribute("Boss") == true or model:GetAttribute("Kind") == "cipoal" then
		return
	end
	local billboard = Instance.new("BillboardGui")
	billboard.Name = "Vida"
	billboard.Size = UDim2.fromOffset(130, 22)
	billboard.StudsOffsetWorldSpace = Vector3.new(0, if model:GetAttribute("MiniBoss") == true then 6.5 else 4.4, 0)
	billboard.AlwaysOnTop = true
	billboard.MaxDistance = 70
	billboard.Adornee = root
	local text = tostring(model:GetAttribute("DisplayName") or "") .. "  Nv. " .. tostring(model:GetAttribute("Level") or 1)
	local name = Widgets.label(text, 11, Theme.cream, Theme.body, {
		Size = UDim2.new(1, 0, 0, 12),
		TextStrokeTransparency = 0.3,
		Parent = billboard,
	})
	name.TextWrapped = false
	local bar =
		Widgets.bar(Theme.hp, { Size = UDim2.new(0, 72, 0, 7), Position = UDim2.new(0.5, -36, 0, 13), Parent = billboard })
	local function update()
		bar.set((model:GetAttribute("HP") :: number? or 0) / math.max(1, model:GetAttribute("MaxHP") :: number? or 1), "")
		billboard.Enabled = model:GetAttribute("State") ~= "dead"
	end
	model:GetAttributeChangedSignal("HP"):Connect(update)
	model:GetAttributeChangedSignal("State"):Connect(update)
	update()
	billboard.Parent = gui
	enemyBars[model] = billboard
end

local function updateBoss()
	local zone = player:GetAttribute("Zone")
	local found: Model? = nil
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		local model = instance :: Model
		if
			(model:GetAttribute("Boss") == true or model:GetAttribute("MiniBoss") == true)
			and model:GetAttribute("Zone") == zone
			and model:GetAttribute("State") ~= "dead"
		then
			found = model
		end
	end
	bossFrame.Visible = found ~= nil
	if found then
		local hp = found:GetAttribute("HP") :: number? or 0
		local maxHp = found:GetAttribute("MaxHP") :: number? or 1
		bossName.Text = tostring(found:GetAttribute("DisplayName"))
			.. "  Nv. "
			.. tostring(found:GetAttribute("Level") or 1)
			.. (if found:GetAttribute("Phase") == 2 then " · Fase 2" else "")
		bossBar.set(hp / math.max(1, maxHp), "")
	end
end

local function rescale()
	local camera = workspace.CurrentCamera
	if camera then
		local size = camera.ViewportSize
		scale.Scale = math.clamp(math.min(size.X / 1100, size.Y / 680), 0.62, 1.15)
	end
end

local function skillBar(parent: GuiObject)
	local holder = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, -118),
		Size = UDim2.fromOffset(330, 62),
		Parent = parent,
	})
	local layout = Instance.new("UIListLayout")
	layout.FillDirection = Enum.FillDirection.Horizontal
	layout.HorizontalAlignment = Enum.HorizontalAlignment.Center
	layout.Padding = UDim.new(0, 8)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = holder
	local function slot(order: number, icon: string, key: string): Frame
		local box = Widgets.panel({ Size = UDim2.fromOffset(58, 58), LayoutOrder = order, Parent = holder })
		PixelIcon.draw(box, icon)
		Widgets.label(
			key,
			12,
			Theme.gold,
			Theme.bold,
			{ Size = UDim2.fromOffset(18, 16), Position = UDim2.fromOffset(2, 1), ZIndex = 8, Parent = box }
		)
		return box
	end
	for index, info in CombatConfig.Skills do
		local box = slot(index, SKILL_ICONS[index], tostring(index))
		HudController.addCooldown(box, "Skill" .. index .. "ReadyAt", function()
			return info.cooldown
		end)
	end
	HudController.addCooldown(slot(5, "vento", "Q"), "DashReadyAt", function()
		return CombatConfig.Dash.cooldown
	end)
end

-- portais: cada jogador vê quais dificuldades ainda estão trancadas para ele
local function portalSign(pad: Instance)
	local plate = pad:WaitForChild("Placa", 10)
	local label = plate and plate:FindFirstChildOfClass("TextLabel")
	if not label or not pad:IsA("BasePart") then
		return
	end
	local title, color = label.Text, pad.Color
	local function update()
		local locked = (player:GetAttribute("Cleared") :: number? or 0) < (pad:GetAttribute("Tier") :: number? or 1) - 1
		label.Text = if locked then title .. " (trancado)" else title
		pad.Color = if locked then Color3.fromRGB(110, 108, 120) else color
	end
	player:GetAttributeChangedSignal("Cleared"):Connect(update)
	update()
end

function HudController.start()
	for _, pad in CollectionService:GetTagged("EclipsePortal") do
		task.spawn(portalSign, pad)
	end
	CollectionService:GetInstanceAddedSignal("EclipsePortal"):Connect(portalSign)
	gui = Instance.new("ScreenGui")
	gui.Name = "EclipseHud"
	gui.ResetOnSpawn = false
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.DisplayOrder = 5

	damageFlash =
		Widgets.frame({ Size = UDim2.fromScale(1, 1), BackgroundColor3 = Theme.hp, BackgroundTransparency = 1, Parent = gui })

	local root = Widgets.frame({ Name = "Raiz", Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1, Parent = gui })
	scale = Instance.new("UIScale")
	scale.Parent = root

	-- barras, embaixo no centro
	local bottom = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 1),
		Position = UDim2.new(0.5, 0, 1, -14),
		Size = UDim2.fromOffset(360, 92),
		Parent = root,
	})
	local badge = Widgets.panel({ Size = UDim2.fromOffset(74, 26), Position = UDim2.fromOffset(0, 0), Parent = bottom })
	levelLabel = Widgets.label("Nv 1", 15, Theme.gold, Theme.bold, { Size = UDim2.fromScale(1, 1), Parent = badge })
	xpBar = Widgets.bar(Theme.xp, { Size = UDim2.new(1, -84, 0, 10), Position = UDim2.fromOffset(84, 8), Parent = bottom })
	hpBar = Widgets.bar(Theme.hp, { Size = UDim2.new(1, 0, 0, 28), Position = UDim2.fromOffset(0, 32), Parent = bottom })
	energyBar = Widgets.bar(Theme.energy, { Size = UDim2.new(1, 0, 0, 14), Position = UDim2.fromOffset(0, 66), Parent = bottom })

	-- moedas, no alto à esquerda (abaixo da barra do Roblox)
	local purse = Widgets.panel({
		Position = UDim2.fromOffset(12, 8),
		Size = UDim2.fromOffset(190, 34),
		BackgroundTransparency = 0.15,
		Parent = root,
	})
	local coin = Widgets.frame({
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(6, 4),
		Size = UDim2.fromOffset(26, 26),
		Parent = purse,
	})
	PixelIcon.draw(coin, "moeda", 1)
	goldLabel = Widgets.label("0", 16, Theme.cream, Theme.bold, {
		Position = UDim2.fromOffset(36, 0),
		Size = UDim2.fromOffset(62, 34),
		TextXAlignment = Enum.TextXAlignment.Left,
		Parent = purse,
	})
	local gem = Widgets.frame({
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(104, 4),
		Size = UDim2.fromOffset(26, 26),
		Parent = purse,
	})
	PixelIcon.draw(gem, "cristal", 1)
	crystalLabel = Widgets.label("0", 16, Theme.cream, Theme.bold, {
		Position = UDim2.fromOffset(134, 0),
		Size = UDim2.fromOffset(52, 34),
		TextXAlignment = Enum.TextXAlignment.Left,
		Parent = purse,
	})

	objectiveLabel = Widgets.label("", 17, Theme.cream, Theme.body, {
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 8),
		Size = UDim2.fromOffset(420, 24),
		TextStrokeTransparency = 0.3,
		Visible = false,
		Parent = root,
	})
	bossFrame = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 36),
		Size = UDim2.fromOffset(460, 40),
		Visible = false,
		Parent = root,
	})
	bossName = Widgets.label(
		"",
		18,
		Theme.gold,
		Theme.title,
		{ Size = UDim2.new(1, 0, 0, 22), TextStrokeTransparency = 0.3, Parent = bossFrame }
	)
	bossBar = Widgets.bar(Theme.purple, { Size = UDim2.new(1, 0, 0, 14), Position = UDim2.fromOffset(0, 24), Parent = bossFrame })

	bannerLabel = Widgets.label("", 34, Theme.gold, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.3),
		Size = UDim2.fromOffset(680, 90),
		Visible = false,
		Parent = root,
	})
	portalLabel = Widgets.label("", 22, Theme.cream, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.4),
		Size = UDim2.fromOffset(520, 40),
		TextStrokeTransparency = 0.2,
		Visible = false,
		Parent = root,
	})
	toastList = Widgets.frame({
		BackgroundTransparency = 1,
		AnchorPoint = Vector2.new(0, 0),
		Position = UDim2.fromOffset(12, 50),
		Size = UDim2.fromOffset(280, 180),
		Parent = root,
	})
	local toastLayout = Instance.new("UIListLayout")
	toastLayout.Padding = UDim.new(0, 6)
	toastLayout.Parent = toastList

	allyList = Widgets.frame({
		Name = "Grupo",
		BackgroundTransparency = 1,
		Position = UDim2.fromOffset(12, 240),
		Size = UDim2.fromOffset(150, 140),
		Parent = root,
	})
	local allyLayout = Instance.new("UIListLayout")
	allyLayout.Padding = UDim.new(0, 4)
	allyLayout.Parent = allyList

	downedFrame = Widgets.frame({
		Size = UDim2.fromScale(1, 1),
		BackgroundColor3 = Color3.fromRGB(70, 10, 20),
		BackgroundTransparency = 0.55,
		Visible = false,
		Parent = gui,
	})
	downedLabel = Widgets.label("", 24, Theme.cream, Theme.title, {
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.42),
		Size = UDim2.new(0.9, 0, 0, 80),
		Parent = downedFrame,
	})

	if not HudController.touchOnly() then
		skillBar(root)
	end

	gui.Parent = player:WaitForChild("PlayerGui")

	-- UIScale não encolhe a posição relativa: a raiz cresce para compensar
	scale:GetPropertyChangedSignal("Scale"):Connect(function()
		root.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	end)
	rescale()
	root.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	local camera = workspace.CurrentCamera
	if camera then
		camera:GetPropertyChangedSignal("ViewportSize"):Connect(rescale)
	end

	player.AttributeChanged:Connect(refresh)
	refresh()

	CollectionService:GetInstanceAddedSignal("EclipseEnemy"):Connect(function(instance)
		task.spawn(addEnemyBar, instance)
	end)
	CollectionService:GetInstanceRemovedSignal("EclipseEnemy"):Connect(function(instance)
		local billboard = enemyBars[instance :: Model]
		if billboard then
			billboard:Destroy()
			enemyBars[instance :: Model] = nil
		end
	end)
	for _, instance in CollectionService:GetTagged("EclipseEnemy") do
		task.spawn(addEnemyBar, instance)
	end

	RunService.RenderStepped:Connect(function(dt: number)
		allyClock += dt
		if allyClock >= 0.2 then
			allyClock = 0
			updateAllies()
		end
		local now = workspace:GetServerTimeNow()
		for _, item in cooldowns do
			item.update(attr(item.ready) - now, item.total())
		end
		if portalLabel.Visible and os.clock() > portalUntil then
			portalLabel.Visible = false
		end
		if downedFrame.Visible then
			local left = math.max(0, math.ceil(attr("DownedUntil") - now))
			downedLabel.Text = "Você caiu!\nUm aliado pode te levantar · " .. left .. " s"
		end
		updateBoss()
	end)
end

return HudController
```

5. **Dependências:** UI (Theme, Widgets, PixelIcon), Config.CombatConfig, evento Notice e atributos do jogador
6. **Como testar:** Entrar na masmorra, levar dano, usar habilidades, enfrentar o chefe, cair.
7. **Resultado esperado:** Vida, energia, XP, nível, ouro, cristais, objetivo, barra do chefe, vida sobre os inimigos e recargas.

---

## InputController

1. **Nome:** InputController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > InputController
4. **Código completo** (`src/client/Controllers/InputController.luau`):

```lua
--!strict
--[[
@nome InputController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > InputController
@etapa 2
@depende ActionController, PanelController
@testar No PC: clique, F, Q, Shift, 1 a 4 e Tab; o botão direito arrastado gira a câmera.
@esperado Cada tecla faz a ação da tabela do GDD; digitar no chat não ataca.
]]
local UserInputService = game:GetService("UserInputService")

local ActionController = require(script.Parent.ActionController)
local PanelController = require(script.Parent.PanelController)

local InputController = {}

local SKILL_KEYS: { [Enum.KeyCode]: number } = {
	[Enum.KeyCode.One] = 1,
	[Enum.KeyCode.Two] = 2,
	[Enum.KeyCode.Three] = 3,
	[Enum.KeyCode.Four] = 4,
}

function InputController.start()
	UserInputService.InputBegan:Connect(function(input: InputObject, processed: boolean)
		if input.KeyCode == Enum.KeyCode.Tab then
			PanelController.toggleBag()
			return
		end
		if processed then
			return
		end
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			ActionController.hold(true)
		elseif input.KeyCode == Enum.KeyCode.F then
			ActionController.block(true)
		elseif input.KeyCode == Enum.KeyCode.Q then
			ActionController.dash()
		elseif input.KeyCode == Enum.KeyCode.LeftShift then
			ActionController.sprint(true)
		elseif SKILL_KEYS[input.KeyCode] then
			ActionController.skill(SKILL_KEYS[input.KeyCode])
		end
	end)
	UserInputService.InputEnded:Connect(function(input: InputObject)
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			ActionController.hold(false)
		elseif input.KeyCode == Enum.KeyCode.F then
			ActionController.block(false)
		elseif input.KeyCode == Enum.KeyCode.LeftShift then
			ActionController.sprint(false)
		end
	end)
end

return InputController
```

5. **Dependências:** ActionController, PanelController
6. **Como testar:** No PC: clique, F, Q, Shift, 1 a 4 e Tab; o botão direito arrastado gira a câmera.
7. **Resultado esperado:** Cada tecla faz a ação da tabela do GDD; digitar no chat não ataca.

---

## PanelController

1. **Nome:** PanelController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > PanelController
4. **Código completo** (`src/client/Controllers/PanelController.luau`):

```lua
--!strict
--[[
@nome PanelController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > PanelController
@etapa 2
@depende UI (Theme, Widgets, PixelIcon), Config (Upgrade, Item, Talent), Logic (ItemMath, TalentTree), Net (Ui, Offer, Panel, Summary)
@testar Limpar uma sala (cartas), falar com o ferreiro e a capitã, apertar Tab (mochila), terminar uma corrida.
@esperado Um painel por vez; todo botão faz alguma coisa; fechar volta ao jogo.
]]
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Net = require(Shared.Net)
local UpgradeConfig = require(Shared.Config.UpgradeConfig)
local ItemConfig = require(Shared.Config.ItemConfig)
local ItemMath = require(Shared.Logic.ItemMath)
local TalentConfig = require(Shared.Config.TalentConfig)
local TalentTree = require(Shared.Logic.TalentTree)
local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local Widgets = require(UI.Widgets)
local PixelIcon = require(UI.PixelIcon)

local PanelController = {}

local player = Players.LocalPlayer
local remotes: Net.Remotes = {}
local settings = { sound = true, shake = true }
local gui: ScreenGui
local current: Frame? = nil
local currentName = ""
local token = 0
local selected = 0
local waitingBag = false
local waitingTalents = false
local waitingParty = false

local function viewport(): Vector2
	local camera = workspace.CurrentCamera
	return if camera then camera.ViewportSize else Vector2.new(1280, 720)
end

function PanelController.close()
	token += 1
	if current then
		current:Destroy()
		current = nil
		currentName = ""
	end
end

-- um painel central, que encolhe em telas pequenas
local function open(name: string, width: number, height: number, title: string, closable: boolean): Frame
	PanelController.close()
	local panel = Widgets.panel({
		Name = name,
		AnchorPoint = Vector2.new(0.5, 0.5),
		Position = UDim2.fromScale(0.5, 0.5),
		Size = UDim2.fromOffset(width, height),
		Parent = gui,
	})
	local scale = Instance.new("UIScale")
	local size = viewport()
	scale.Scale = math.clamp(math.min((size.X - 24) / width, (size.Y - 80) / height), 0.45, 1)
	scale.Parent = panel
	Widgets.label(
		title,
		24,
		Theme.gold,
		Theme.title,
		{ Size = UDim2.new(1, -60, 0, 44), Position = UDim2.fromOffset(30, 8), Parent = panel }
	)
	if closable then
		Widgets.button(
			"X",
			{ Size = UDim2.fromOffset(36, 36), Position = UDim2.new(1, -46, 0, 10), Parent = panel },
			PanelController.close
		)
	end
	current = panel
	currentName = name
	return panel
end

local function text(parent: Frame, value: string, y: number, height: number, color: Color3?, size: number?): TextLabel
	return Widgets.label(value, size or 17, color or Theme.cream, Theme.body, {
		Position = UDim2.fromOffset(20, y),
		Size = UDim2.new(1, -40, 0, height),
		Parent = parent,
	})
end

local function offer(data: { options: { string }, deadline: number? })
	if #data.options == 0 then
		if currentName == "offer" then
			PanelController.close()
		end
		return
	end
	local width = 210 * #data.options + 40
	local panel = open("offer", width, 330, "Escolha uma bênção", false)
	for index, id in data.options do
		local upgrade = UpgradeConfig.ById[id]
		if upgrade then
			local card = Instance.new("TextButton")
			card.Text = ""
			card.BorderSizePixel = 0
			card.BackgroundColor3 = Theme.raised
			card.Position = UDim2.fromOffset(25 + (index - 1) * 210, 60)
			card.Size = UDim2.fromOffset(200, 230)
			Widgets.corner(card, 10)
			Widgets.stroke(card, if upgrade.rare then Theme.purple else Theme.gold, 2, 0.1)
			local art = Widgets.frame({
				BackgroundColor3 = Theme.ink,
				Position = UDim2.fromOffset(56, 14),
				Size = UDim2.fromOffset(88, 88),
				Parent = card,
			})
			Widgets.corner(art, 10)
			PixelIcon.draw(art, upgrade.icon, 0.7)
			Widgets.label(
				upgrade.name,
				18,
				Theme.cream,
				Theme.title,
				{ Position = UDim2.fromOffset(8, 108), Size = UDim2.fromOffset(184, 44), Parent = card }
			)
			Widgets.label(
				upgrade.desc,
				15,
				Theme.muted,
				Theme.body,
				{ Position = UDim2.fromOffset(12, 154), Size = UDim2.fromOffset(176, 48), Parent = card }
			)
			Widgets.label(
				if upgrade.rare then "Rara" else "Comum",
				13,
				if upgrade.rare then Theme.purple else Theme.gold,
				Theme.bold,
				{ Position = UDim2.fromOffset(8, 204), Size = UDim2.fromOffset(184, 18), Parent = card }
			)
			card.Activated:Connect(function()
				remotes.Ui:FireServer("pick", index)
				PanelController.close()
			end)
			card.Parent = panel
		end
	end
	local clock = text(panel, "", 298, 24, Theme.muted, 14)
	local mine = token
	task.spawn(function()
		while token == mine and data.deadline do
			local left = math.max(0, math.ceil((data.deadline :: number) - workspace:GetServerTimeNow()))
			clock.Text = "Escolha automática em " .. left .. " s"
			task.wait(0.5)
		end
	end)
end

local function summary(data: {
	victory: boolean,
	difficulty: string,
	seconds: number,
	gold: number,
	xp: number,
	crystals: number,
	returnIn: number,
})
	local panel = open("summary", 420, 320, if data.victory then "Vitória!" else "Derrota", false)
	text(panel, "Floresta Esquecida · " .. data.difficulty, 56, 24, Theme.muted)
	text(panel, string.format("Tempo: %d min %02d s", data.seconds // 60, data.seconds % 60), 90, 24)
	text(panel, "Ouro: " .. data.gold, 120, 24, Theme.gold, 20)
	text(panel, "Experiência: " .. data.xp, 148, 24, Theme.xp, 20)
	text(panel, "Cristais de Eclipse: " .. data.crystals, 176, 24, Theme.purple, 20)
	local clock = text(panel, "", 212, 22, Theme.muted, 14)
	Widgets.button(
		"Voltar para a vila",
		{ Position = UDim2.new(0.5, -120, 1, -66), Size = UDim2.fromOffset(240, 48), Parent = panel },
		function()
			remotes.Ui:FireServer("leave")
			PanelController.close()
		end
	)
	local mine = token
	local finish = os.clock() + data.returnIn
	task.spawn(function()
		while token == mine do
			local left = math.ceil(finish - os.clock())
			if left <= 0 then
				PanelController.close()
				break
			end
			clock.Text = "Volta automática em " .. left .. " s"
			task.wait(0.5)
		end
	end)
end

local function character()
	local panel = open("character", 440, 470, "Seu Candeeiro", true)
	Widgets.button(
		"Mochila",
		{ Position = UDim2.fromOffset(12, 12), Size = UDim2.fromOffset(92, 34), TextSize = 15, Parent = panel },
		function()
			waitingBag = true
			remotes.Ui:FireServer("bag")
		end
	)
	local function number(name: string): number
		local value = player:GetAttribute(name)
		return if type(value) == "number" then value else 0
	end
	text(panel, "Nível " .. number("Level") .. " · XP " .. number("XP") .. "/" .. number("XPNext"), 58, 24, Theme.gold)
	text(panel, "Vida máxima: " .. number("MaxHP"), 90, 22)
	text(panel, "Dano: " .. number("Attack") .. "  ·  Crítico: " .. math.floor(number("Crit") * 100 + 0.5) .. "%", 114, 22)
	text(
		panel,
		tostring(player:GetAttribute("WeaponName"))
			.. " +"
			.. number("WeaponPlus")
			.. "  ·  Defesa "
			.. math.floor(number("Defense") * 100 + 0.5)
			.. "%",
		138,
		22
	)
	local names: { string } = {}
	local list = player:GetAttribute("Upgrades")
	if type(list) == "string" then
		for _, entry in string.split(list, ",") do
			local parts = string.split(entry, ":")
			local upgrade = UpgradeConfig.ById[parts[1]]
			if upgrade then
				table.insert(names, upgrade.name .. (if parts[2] ~= "1" then " x" .. parts[2] else ""))
			end
		end
	end
	text(
		panel,
		if #names > 0 then "Bênçãos: " .. table.concat(names, ", ") else "Sem bênçãos nesta corrida",
		168,
		54,
		Theme.muted,
		15
	)

	local function toggle(label: string, key: "sound" | "shake", y: number)
		local button: TextButton
		button = Widgets.button(
			"",
			{ Position = UDim2.fromOffset(40, y), Size = UDim2.new(1, -80, 0, 40), Parent = panel },
			function()
				settings[key] = not settings[key]
				button.Text = label .. ": " .. (if settings[key] then "ligado" else "desligado")
			end
		)
		button.Text = label .. ": " .. (if settings[key] then "ligado" else "desligado")
	end
	local points = number("TalentPoints")
	Widgets.button(if points > 0 then "Talentos (" .. points .. ")" else "Talentos", {
		Position = UDim2.fromOffset(40, 228),
		Size = UDim2.fromOffset(174, 44),
		BackgroundColor3 = if points > 0 then Theme.purple else Theme.raised,
		Parent = panel,
	}, function()
		waitingTalents = true
		remotes.Ui:FireServer("talents")
	end)
	Widgets.button(
		"Grupo",
		{ Position = UDim2.fromOffset(226, 228), Size = UDim2.fromOffset(174, 44), Parent = panel },
		function()
			waitingParty = true
			remotes.Ui:FireServer("party")
		end
	)
	toggle("Som", "sound", 282)
	toggle("Tremor da câmera", "shake", 330)
	if player:GetAttribute("Zone") ~= "hub" then
		Widgets.button(
			"Sair da masmorra",
			{ Position = UDim2.fromOffset(40, 390), Size = UDim2.new(1, -80, 0, 44), BackgroundColor3 = Theme.hp, Parent = panel },
			function()
				remotes.Ui:FireServer("leave")
				PanelController.close()
			end
		)
	else
		local saving = player:GetAttribute("Saving") == true
		text(
			panel,
			if saving then "Seu progresso é salvo sozinho." else "Sem salvar: o progresso não carregou.",
			392,
			40,
			if saving then Theme.muted else Theme.hp,
			14
		)
	end
end

-- mochila -------------------------------------------------------------------
type Bag = {
	items: { ItemMath.Item },
	equipped: { [string]: number },
	fragments: number,
	gold: number,
	crystals: number,
	hub: boolean,
	best: ItemMath.Choice?,
}

local SLOT_NAMES: { [string]: string } = {
	weapon = "Arma",
	capacete = "Elmo",
	peitoral = "Peitoral",
	calcas = "Calças",
	botas = "Botas",
	anel = "Anel",
	amuleto = "Amuleto",
}

local function iconOf(kind: string): string
	if kind == "capacete" then
		return "elmo"
	elseif kind == "botas" then
		return "bota"
	end
	return kind
end

local function cell(parent: GuiObject, item: ItemMath.Item?, size: number, position: UDim2, chosen: boolean): TextButton
	local button = Instance.new("TextButton")
	button.Text = ""
	button.BorderSizePixel = 0
	button.BackgroundColor3 = if chosen then Theme.raised else Theme.ink
	button.Position = position
	button.Size = UDim2.fromOffset(size, size)
	Widgets.corner(button, 6)
	if item then
		local color = ItemConfig.Rarities[item.rarity].color
		Widgets.stroke(button, color, if chosen then 3 else 1.5, 0)
		PixelIcon.draw(button, iconOf(item.kind), 0.72)
	else
		Widgets.stroke(button, Theme.muted, 1, 0.7)
	end
	button.Parent = parent
	return button
end

local renderBag: (data: Bag) -> ()

local function details(panel: Frame, data: Bag, item: ItemMath.Item)
	local rarity = ItemConfig.Rarities[item.rarity]
	local worn = data.equipped[item.slot] == item.id
	local x, width = 422, 244
	local function line(value: string, y: number, height: number, color: Color3, size: number, font: Enum.Font?)
		return Widgets.label(value, size, color, font or Theme.body, {
			Position = UDim2.fromOffset(x, y),
			Size = UDim2.fromOffset(width, height),
			TextXAlignment = Enum.TextXAlignment.Left,
			TextYAlignment = Enum.TextYAlignment.Top,
			Parent = panel,
		})
	end
	line(ItemMath.name(item), 58, 44, rarity.color, 18, Theme.title)
	line(rarity.name .. " · Nv " .. item.level .. (if item.plus > 0 then " · +" .. item.plus else ""), 102, 18, Theme.muted, 14)

	local power = ItemMath.power(item)
	local current: ItemMath.Item? = nil
	for _, other in data.items do
		if other.id == data.equipped[item.slot] then
			current = other
		end
	end
	local delta = power - (if current then ItemMath.power(current) else 0)
	local compare = if worn then "  (equipado)" elseif delta >= 0 then "  (+" .. delta .. ")" else "  (" .. delta .. ")"
	line(
		"Poder " .. power .. compare,
		122,
		18,
		if worn then Theme.cream elseif delta >= 0 then Theme.good else Theme.hp,
		15,
		Theme.bold
	)
	local stats: { string } = {}
	for _, entry in ItemMath.lines(item) do
		table.insert(stats, ItemMath.format(entry))
	end
	for _, enchant in ItemConfig.Enchants do
		if enchant.id == item.enchant then
			table.insert(stats, "Encanto " .. enchant.name .. ": " .. enchant.desc)
		end
	end
	line(table.concat(stats, "\n"), 144, 120, Theme.cream, 14)

	local y = 270
	local function action(label: string, enabled: boolean, kind: string, value: any)
		Widgets.button(label, {
			Position = UDim2.fromOffset(x, y),
			Size = UDim2.fromOffset(width, 34),
			TextSize = 15,
			BackgroundColor3 = if enabled then Theme.raised else Theme.ink,
			Parent = panel,
		}, function()
			waitingBag = true
			remotes.Ui:FireServer(kind, value)
		end)
		y += 40
	end
	if not worn then
		action("Equipar", true, "equip", item.id)
		if not item.starter then
			action("Desmontar (+" .. ItemMath.fragments(item) .. " fragmentos)", true, "dismantle", item.id)
		end
	elseif item.slot ~= "weapon" then
		action("Tirar", true, "unequip", item.slot)
	end
	if data.hub then
		if item.plus < ItemConfig.MaxPlus then
			local cost, fragments = ItemMath.upgradeGold(item), ItemMath.upgradeFragments(item)
			local price = cost .. " de ouro" .. (if fragments > 0 then " · " .. fragments .. " frag." else "")
			action("Aprimorar: " .. price, data.gold >= cost and data.fragments >= fragments, "upgrade", item.id)
		end
		if item.slot == "weapon" then
			local fragments = ItemMath.enchantFragments(item)
			local price = ItemConfig.EnchantCrystals .. " cristais · " .. fragments .. " frag."
			action(
				"Encantar: " .. price,
				data.crystals >= ItemConfig.EnchantCrystals and data.fragments >= fragments,
				"enchant",
				item.id
			)
		end
	else
		line("Aprimorar e encantar: na vila", y + 4, 20, Theme.muted, 13)
	end
end

local PRIORITY_NAMES = {
	poder = "Poder",
	dano = "Dano",
	critico = "Crítico",
	vida = "Vida",
	defesa = "Defesa",
	velocidade = "Velocidade",
}
-- o que o "Equipar melhor" leva em conta; começa pelo que o servidor guardou
local bestChoice: ItemMath.Choice? = nil

-- o botão e as duas escolhas, embaixo da grade
local function equipBestRow(panel: Frame, data: Bag)
	local choice = bestChoice or ItemMath.choice(data.best)
	bestChoice = choice
	local function button(label: string, x: number, width: number, color: Color3, onTap: () -> ())
		Widgets.button(label, {
			Position = UDim2.fromOffset(x, 428),
			Size = UDim2.fromOffset(width, 34),
			TextSize = 13,
			BackgroundColor3 = color,
			Parent = panel,
		}, onTap)
	end
	local function cycle(group: "weapon" | "armor")
		local list = ItemMath.Priorities[group]
		local index = table.find(list, (choice :: any)[group]) or 1
		local after: any = table.clone(choice)
		after[group] = list[index % #list + 1]
		bestChoice = after
		renderBag(data)
	end
	button("Equipar melhor", 14, 134, Theme.raised, function()
		waitingBag = true
		remotes.Ui:FireServer("best", choice)
	end)
	button("Arma: " .. PRIORITY_NAMES[choice.weapon], 154, 112, Theme.ink, function()
		cycle("weapon")
	end)
	button("Armadura: " .. PRIORITY_NAMES[choice.armor], 272, 134, Theme.ink, function()
		cycle("armor")
	end)
end

renderBag = function(data: Bag)
	local panel = open("bag", 680, 470, "Mochila", true)
	local byId: { [number]: ItemMath.Item } = {}
	for _, item in data.items do
		byId[item.id] = item
	end
	if not byId[selected] then
		selected = data.equipped.weapon
	end
	local function choose(item: ItemMath.Item)
		selected = item.id
		renderBag(data)
	end
	-- o que está vestido, à esquerda
	for index, slot in ItemConfig.Slots do
		local y = 58 + (index - 1) * 48
		local item = byId[data.equipped[slot] or 0]
		local box = cell(panel, item, 44, UDim2.fromOffset(14, y), item ~= nil and item.id == selected)
		box.Name = "Slot_" .. slot
		Widgets.label(
			if item then ItemMath.name(item) else SLOT_NAMES[slot],
			13,
			if item then ItemConfig.Rarities[item.rarity].color else Theme.muted,
			Theme.body,
			{
				Position = UDim2.fromOffset(64, y),
				Size = UDim2.fromOffset(106, 44),
				TextXAlignment = Enum.TextXAlignment.Left,
				Parent = panel,
			}
		)
		if item then
			box.Activated:Connect(function()
				choose(item)
			end)
		end
	end
	-- o resto, numa grade: melhores primeiro
	local loose: { ItemMath.Item } = {}
	for _, item in data.items do
		if data.equipped[item.slot] ~= item.id then
			table.insert(loose, item)
		end
	end
	table.sort(loose, function(a, b)
		if a.rarity ~= b.rarity then
			return a.rarity > b.rarity
		end
		local left, right = ItemMath.power(a), ItemMath.power(b)
		return if left ~= right then left > right else a.id < b.id
	end)
	for index = 1, ItemConfig.Capacity do
		local item = loose[index]
		local column, row = (index - 1) % 5, (index - 1) // 5
		local position = UDim2.fromOffset(180 + column * 46, 58 + row * 46)
		local box = cell(panel, item, 42, position, item ~= nil and item.id == selected)
		box.Name = "Item_" .. index
		if item then
			box.Activated:Connect(function()
				choose(item)
			end)
		end
	end
	local chosen = byId[selected]
	if chosen then
		details(panel, data, chosen)
	end
	equipBestRow(panel, data)
	Widgets.label(
		"Fragmentos " .. data.fragments .. "  ·  Ouro " .. data.gold .. "  ·  Cristais " .. data.crystals,
		14,
		Theme.gold,
		Theme.body,
		{
			Position = UDim2.fromOffset(14, 14),
			Size = UDim2.fromOffset(264, 30),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = panel,
		}
	)
	Widgets.button(
		"Personagem",
		{ Position = UDim2.fromOffset(530, 428), Size = UDim2.fromOffset(136, 34), TextSize = 15, Parent = panel },
		character
	)
end

-- talentos -------------------------------------------------------------------
type Tree = { talents: TalentTree.Talents, points: number, gold: number, respecCost: number, hub: boolean }

local function percent(value: number): string
	-- vírgula decimal, como se escreve em português
	return (string.gsub(tostring(math.floor(value * 1000 + 0.5) / 10), "%.", ",")) .. "%"
end

local function renderTalents(data: Tree)
	local panel = open("talents", 680, 470, "Talentos", true)
	text(panel, "Pontos para gastar: " .. data.points, 46, 22, Theme.gold)
	-- o nível que a árvore do servidor permite: pontos livres mais os gastos
	local level = data.points + TalentTree.spent(data.talents) + 1
	for column, branch in TalentConfig.Branches do
		local x = 14 + (column - 1) * 220
		local spent = TalentTree.branchSpent(data.talents, branch)
		Widgets.label(
			branch.name .. " · " .. spent,
			18,
			branch.color,
			Theme.title,
			{ Position = UDim2.fromOffset(x, 72), Size = UDim2.fromOffset(212, 26), Parent = panel }
		)
		for row, talent in branch.talents do
			local rank = data.talents[talent.id] or 0
			local locked = spent < talent.need
			local buyable = TalentTree.canBuy(data.talents, level, talent.id)
			local value = if talent.percent then percent(talent.value) else tostring(talent.value)
			local detail = if locked
				then "Pede " .. talent.need .. " pontos em " .. branch.name
				else "+" .. value .. " " .. talent.label .. " por nível"
			local box = Widgets.button(talent.name .. "  " .. rank .. "/" .. talent.max .. "\n" .. detail, {
				Name = "Talento_" .. talent.id,
				Position = UDim2.fromOffset(x, 102 + (row - 1) * 78),
				Size = UDim2.fromOffset(212, 72),
				TextSize = 14,
				TextColor3 = if locked then Theme.muted elseif rank > 0 then branch.color else Theme.cream,
				BackgroundColor3 = if buyable then Theme.raised else Theme.ink,
				Parent = panel,
			}, function()
				remotes.Ui:FireServer("talent", talent.id)
			end)
			box.TextWrapped = true
		end
	end
	Widgets.button(
		"Personagem",
		{ Position = UDim2.fromOffset(530, 424), Size = UDim2.fromOffset(136, 34), TextSize = 15, Parent = panel },
		character
	)
	if data.hub and data.respecCost > 0 then
		Widgets.button("Refazer (" .. data.respecCost .. " de ouro)", {
			Position = UDim2.fromOffset(14, 424),
			Size = UDim2.fromOffset(220, 34),
			TextSize = 15,
			BackgroundColor3 = if data.gold >= data.respecCost then Theme.raised else Theme.ink,
			Parent = panel,
		}, function()
			remotes.Ui:FireServer("respec")
		end)
	end
end

-- grupo ---------------------------------------------------------------------
type PartyData = {
	members: { { userId: number, name: string, leader: boolean } },
	others: { { userId: number, name: string, free: boolean } },
	canInvite: boolean,
}

local function renderParty(data: PartyData)
	local panel = open("party", 440, 470, "Grupo", true)
	local y = 56
	local function line(value: string, color: Color3): TextLabel
		return Widgets.label(value, 16, color, Theme.body, {
			Position = UDim2.fromOffset(20, y),
			Size = UDim2.fromOffset(260, 34),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = panel,
		})
	end
	if #data.members == 0 then
		line("Você está sozinho.", Theme.muted)
		y += 36
	end
	for _, member in data.members do
		line(member.name .. (if member.leader then " · líder" else ""), if member.leader then Theme.gold else Theme.cream)
		y += 36
	end
	if #data.members > 0 then
		Widgets.button(
			"Sair do grupo",
			{ Position = UDim2.fromOffset(270, y), Size = UDim2.fromOffset(150, 32), TextSize = 15, Parent = panel },
			function()
				remotes.Ui:FireServer("leaveParty")
			end
		)
		y += 40
	end
	text(panel, "Na vila agora", y + 6, 22, Theme.gold, 16)
	y += 34
	if #data.others == 0 then
		line("Ninguém mais por aqui.", Theme.muted)
	end
	for _, other in data.others do
		if y > 380 then
			break
		end
		line(other.name, Theme.cream)
		if other.free and data.canInvite then
			local invite = Widgets.button(
				"Convidar",
				{ Position = UDim2.fromOffset(300, y), Size = UDim2.fromOffset(120, 32), TextSize = 15, Parent = panel },
				function()
					remotes.Ui:FireServer("invite", other.userId)
				end
			)
			invite.Name = "Convidar_" .. other.userId
		end
		y += 36
	end
	text(panel, "O líder no círculo do portal leva o grupo todo.", 428, 28, Theme.muted, 14)
end

-- um aviso à parte: não fecha o que estiver aberto
local function showInvite(data: { from: number, name: string, seconds: number })
	local old = gui:FindFirstChild("Convite")
	if old then
		old:Destroy()
	end
	local popup = Widgets.panel({
		Name = "Convite",
		AnchorPoint = Vector2.new(0.5, 0),
		Position = UDim2.new(0.5, 0, 0, 70),
		Size = UDim2.fromOffset(340, 104),
		ZIndex = 20,
		Parent = gui,
	})
	Widgets.label(data.name .. " te chamou para o grupo", 17, Theme.cream, Theme.title, {
		Position = UDim2.fromOffset(10, 8),
		Size = UDim2.new(1, -20, 0, 40),
		ZIndex = 21,
		Parent = popup,
	})
	local function answer(kind: string)
		remotes.Ui:FireServer(kind, data.from)
		popup:Destroy()
	end
	Widgets.button(
		"Aceitar",
		{ Position = UDim2.fromOffset(20, 56), Size = UDim2.fromOffset(140, 36), ZIndex = 21, Parent = popup },
		function()
			answer("accept")
		end
	)
	Widgets.button(
		"Recusar",
		{ Position = UDim2.fromOffset(180, 56), Size = UDim2.fromOffset(140, 36), ZIndex = 21, Parent = popup },
		function()
			answer("decline")
		end
	)
	task.delay(data.seconds, function()
		popup:Destroy()
	end)
end

function PanelController.toggleBag()
	if currentName == "bag" or currentName == "character" or currentName == "talents" or currentName == "party" then
		PanelController.close()
	elseif currentName ~= "offer" and currentName ~= "summary" then
		waitingBag = true
		remotes.Ui:FireServer("bag")
	end
end

local function forge(data: {
	name: string,
	level: number,
	max: number,
	cost: number,
	fragments: number,
	haveFragments: number,
	gold: number,
	damage: number,
	nextDamage: number,
})
	local panel = open("forge", 400, 250, "Mestre Bento", true)
	text(panel, data.name .. " +" .. data.level, 62, 26, Theme.gold, 20)
	if data.level >= data.max then
		text(panel, "Dano " .. data.damage .. ". Essa arma já está no máximo.", 100, 60)
		return
	end
	text(panel, "Dano " .. data.damage .. "  →  " .. data.nextDamage, 96, 26)
	text(panel, "Você tem " .. data.gold .. " de ouro e " .. data.haveFragments .. " fragmentos", 126, 24, Theme.muted, 15)
	local price = data.cost .. " de ouro" .. (if data.fragments > 0 then " · " .. data.fragments .. " frag." else "")
	Widgets.button("Afiar (" .. price .. ")", {
		Position = UDim2.new(0.5, -130, 1, -70),
		Size = UDim2.fromOffset(260, 48),
		BackgroundColor3 = if data.gold >= data.cost and data.haveFragments >= data.fragments then Theme.raised else Theme.ink,
		Parent = panel,
	}, function()
		remotes.Ui:FireServer("forge")
	end)
end

local function quests(data: { quests: { any } })
	local panel = open("quests", 460, 100 + 110 * #data.quests, "Missões da Capitã Iara", true)
	for index, quest in data.quests do
		local y = 60 + (index - 1) * 110
		local box = Widgets.panel({
			BackgroundColor3 = Theme.raised,
			Position = UDim2.fromOffset(16, y),
			Size = UDim2.new(1, -32, 0, 102),
			Parent = panel,
		})
		Widgets.label(quest.name, 18, Theme.cream, Theme.title, {
			Position = UDim2.fromOffset(12, 6),
			Size = UDim2.new(1, -24, 0, 24),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
		Widgets.label(quest.desc .. " (" .. quest.progress .. "/" .. quest.count .. ")", 14, Theme.muted, Theme.body, {
			Position = UDim2.fromOffset(12, 30),
			Size = UDim2.new(1, -24, 0, 22),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
		local reward = quest.gold
			.. " de ouro · "
			.. quest.xp
			.. " XP"
			.. (if quest.crystals > 0 then " · " .. quest.crystals .. " cristais" else "")
		Widgets.label(reward, 14, Theme.gold, Theme.body, {
			Position = UDim2.fromOffset(12, 66),
			Size = UDim2.new(1, -160, 0, 24),
			TextXAlignment = Enum.TextXAlignment.Left,
			Parent = box,
		})
		if quest.claimed then
			Widgets.label(
				"Recebida",
				15,
				Theme.good,
				Theme.bold,
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), Parent = box }
			)
		elseif quest.progress >= quest.count then
			Widgets.button(
				"Receber",
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), TextSize = 15, Parent = box },
				function()
					remotes.Ui:FireServer("quest", quest.id)
				end
			)
		else
			Widgets.label(
				"Em andamento",
				14,
				Theme.muted,
				Theme.body,
				{ Position = UDim2.new(1, -136, 0, 62), Size = UDim2.fromOffset(124, 32), Parent = box }
			)
		end
	end
end

function PanelController.start(serverRemotes: Net.Remotes, shared: { sound: boolean, shake: boolean })
	remotes = serverRemotes
	settings = shared
	gui = Instance.new("ScreenGui")
	gui.Name = "EclipsePaineis"
	gui.ResetOnSpawn = false
	gui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	gui.DisplayOrder = 10
	gui.Parent = player:WaitForChild("PlayerGui")
	remotes.Offer.OnClientEvent:Connect(offer)
	remotes.Summary.OnClientEvent:Connect(summary)
	remotes.Panel.OnClientEvent:Connect(function(data: any)
		if data.panel == "forge" then
			forge(data)
		elseif data.panel == "bag" then
			if waitingBag or currentName == "bag" then
				waitingBag = false
				renderBag(data)
			end
		elseif data.panel == "talents" then
			if waitingTalents or currentName == "talents" then
				waitingTalents = false
				renderTalents(data)
			end
		elseif data.panel == "party" then
			if waitingParty or currentName == "party" then
				waitingParty = false
				renderParty(data)
			end
		elseif data.panel == "invite" then
			showInvite(data)
		elseif data.panel == "quests" then
			quests(data)
		end
	end)
	-- mudou de zona (portal ou volta): fecha painéis da vila
	player:GetAttributeChangedSignal("Zone"):Connect(function()
		if
			currentName == "forge"
			or currentName == "quests"
			or currentName == "bag"
			or currentName == "talents"
			or currentName == "party"
		then
			PanelController.close()
		end
	end)
end

return PanelController
```

5. **Dependências:** UI (Theme, Widgets, PixelIcon), Config (Upgrade, Item, Talent), Logic (ItemMath, TalentTree), Net (Ui, Offer, Panel, Summary)
6. **Como testar:** Limpar uma sala (cartas), falar com o ferreiro e a capitã, apertar Tab (mochila), terminar uma corrida.
7. **Resultado esperado:** Um painel por vez; todo botão faz alguma coisa; fechar volta ao jogo.

---

## TouchController

1. **Nome:** TouchController
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Controllers > TouchController
4. **Código completo** (`src/client/Controllers/TouchController.luau`):

```lua
--!strict
--[[
@nome TouchController
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > Controllers > TouchController
@etapa 2
@depende ActionController, HudController, PanelController, UI (Theme, PixelIcon)
@testar No celular: segurar a espada, o escudo, usar esquiva, correr, habilidades e mochila.
@esperado Botões redondos à direita, com recarga visível, sem cobrir a alavanca nem as barras.
]]
local UserInputService = game:GetService("UserInputService")

local UI = script.Parent.Parent.UI
local Theme = require(UI.Theme)
local PixelIcon = require(UI.PixelIcon)
local Widgets = require(UI.Widgets)
local ActionController = require(script.Parent.ActionController)
local HudController = require(script.Parent.HudController)
local PanelController = require(script.Parent.PanelController)

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local CombatConfig = require(ReplicatedStorage:WaitForChild("Shared").Config.CombatConfig)

local TouchController = {}

local holds: { [InputObject]: () -> () } = {}
local sprinting = false

local function button(
	parent: GuiObject,
	icon: string,
	size: number,
	fromRight: number,
	fromBottom: number,
	color: Color3
): ImageButton
	local hit = Instance.new("ImageButton")
	hit.Name = "Botao_" .. icon
	hit.Image = ""
	hit.AutoButtonColor = false
	hit.BackgroundColor3 = Theme.panel
	hit.BackgroundTransparency = 0.2
	hit.AnchorPoint = Vector2.new(0.5, 0.5)
	hit.Position = UDim2.new(1, -fromRight, 1, -fromBottom)
	hit.Size = UDim2.fromOffset(size, size)
	Widgets.corner(hit, size)
	Widgets.stroke(hit, color, 3, 0.15)
	PixelIcon.draw(hit, icon, 0.55)
	hit.Parent = parent
	return hit
end

local function onHold(target: GuiButton, press: () -> (), release: () -> ())
	target.InputBegan:Connect(function(input: InputObject)
		if input.UserInputType == Enum.UserInputType.Touch or input.UserInputType == Enum.UserInputType.MouseButton1 then
			holds[input] = release
			press()
		end
	end)
end

function TouchController.start()
	if not HudController.touchOnly() then
		return
	end
	local layer = Widgets.frame({
		Name = "Toque",
		AnchorPoint = Vector2.new(1, 1),
		Position = UDim2.fromScale(1, 1),
		BackgroundTransparency = 1,
		Parent = HudController.gui(),
	})
	-- encolhe em telas baixas; a camada cresce para continuar presa no canto
	local scale = Instance.new("UIScale")
	scale.Parent = layer
	local function rescale()
		local camera = workspace.CurrentCamera
		local height = if camera then camera.ViewportSize.Y else 420
		scale.Scale = math.clamp(height / 430, 0.72, 1.2)
		layer.Size = UDim2.fromScale(1 / scale.Scale, 1 / scale.Scale)
	end
	rescale()
	local camera = workspace.CurrentCamera
	if camera then
		camera:GetPropertyChangedSignal("ViewportSize"):Connect(rescale)
	end

	-- o ataque é o maior, no canto
	onHold(button(layer, "espada", 108, 96, 118, Theme.gold), function()
		ActionController.hold(true)
	end, function()
		ActionController.hold(false)
	end)
	onHold(button(layer, "escudo", 74, 72, 232, Theme.cream), function()
		ActionController.block(true)
	end, function()
		ActionController.block(false)
	end)
	local dash = button(layer, "vento", 74, 204, 80, Theme.energy)
	onHold(dash, ActionController.dash, function() end)
	HudController.addCooldown(dash, "DashReadyAt", function()
		return CombatConfig.Dash.cooldown
	end)
	local run = button(layer, "bota", 58, 196, 172, Theme.muted)
	run.Activated:Connect(function()
		sprinting = not sprinting
		ActionController.sprint(sprinting)
		run.BackgroundColor3 = if sprinting then Theme.energy else Theme.panel
	end)

	local spots = { { 300, 70 }, { 290, 150 }, { 240, 232 }, { 162, 290 } }
	for index, info in CombatConfig.Skills do
		local spot = spots[index]
		local skill = button(layer, HudController.skillIcons[index], 62, spot[1], spot[2], Theme.purple)
		onHold(skill, function()
			ActionController.skill(index)
		end, function() end)
		HudController.addCooldown(skill, "Skill" .. index .. "ReadyAt", function()
			return info.cooldown
		end)
	end

	local bag = button(layer, "mochila", 54, 42, 0, Theme.gold)
	bag.AnchorPoint = Vector2.new(1, 0)
	bag.Position = UDim2.new(1, -14, 0, 6) -- acima do escudo
	bag.Activated:Connect(PanelController.toggleBag)

	UserInputService.InputEnded:Connect(function(input: InputObject)
		local release = holds[input]
		if release then
			holds[input] = nil
			release()
		end
	end)
end

return TouchController
```

5. **Dependências:** ActionController, HudController, PanelController, UI (Theme, PixelIcon)
6. **Como testar:** No celular: segurar a espada, o escudo, usar esquiva, correr, habilidades e mochila.
7. **Resultado esperado:** Botões redondos à direita, com recarga visível, sem cobrir a alavanca nem as barras.

---

## Main

1. **Nome:** Main
2. **Tipo:** LocalScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > Main
4. **Código completo** (`src/client/Main.client.luau`):

```lua
--!strict
--[[
@nome Main
@tipo LocalScript
@local StarterPlayer > StarterPlayerScripts > Client > Main
@etapa 2
@depende Net e todos os Controllers
@testar Entrar no jogo: a câmera de cima assume, o HUD aparece e os controles respondem.
@esperado Nenhum erro vermelho; PC e celular recebem a interface certa.
]]
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local StarterGui = game:GetService("StarterGui")

local Net = require(ReplicatedStorage:WaitForChild("Shared").Net)
local Controllers = script.Parent.Controllers
local ActionController = require(Controllers.ActionController)
local AnimationController = require(Controllers.AnimationController)
local CameraController = require(Controllers.CameraController)
local EffectsController = require(Controllers.EffectsController)
local HudController = require(Controllers.HudController)
local InputController = require(Controllers.InputController)
local PanelController = require(Controllers.PanelController)
local TouchController = require(Controllers.TouchController)

local remotes = Net.wait()
local settings = { sound = true, shake = true }

-- 1 a 4 e Tab são nossos; a barra de vida padrão dá lugar à nossa
for _, gui in { Enum.CoreGuiType.Backpack, Enum.CoreGuiType.Health, Enum.CoreGuiType.PlayerList } do
	StarterGui:SetCoreGuiEnabled(gui, false)
end

CameraController.start(settings)
AnimationController.start()
EffectsController.start(settings)
HudController.start()
PanelController.start(remotes, settings)
ActionController.start(remotes)
InputController.start()
TouchController.start()

remotes.Fx.OnClientEvent:Connect(EffectsController.handle)
remotes.Notice.OnClientEvent:Connect(HudController.notice)
```

5. **Dependências:** Net e todos os Controllers
6. **Como testar:** Entrar no jogo: a câmera de cima assume, o HUD aparece e os controles respondem.
7. **Resultado esperado:** Nenhum erro vermelho; PC e celular recebem a interface certa.

---

## PixelIcon

1. **Nome:** PixelIcon
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > UI > PixelIcon
4. **Código completo** (`src/client/UI/PixelIcon.luau`):

```lua
--!strict
--[[
@nome PixelIcon
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > PixelIcon
@etapa 2
@depende UI.Theme
@testar Ver os botões, as barras e as cartas de bênção.
@esperado Ícones próprios em pixel art, desenhados com Frames (nenhuma imagem enviada).
]]
local Theme = require(script.Parent.Theme)

local rgb = Color3.fromRGB
local STEEL, GOLD, WOOD, RED, TEAL, PURPLE, ORANGE, GREEN =
	rgb(206, 214, 228), Theme.gold, rgb(140, 96, 62), Theme.hp, Theme.energy, rgb(186, 134, 255), rgb(255, 150, 70), Theme.good

type Icon = { rows: { string }, a: Color3, b: Color3 }

local ICONS: { [string]: Icon } = {
	espadao = {
		a = STEEL,
		b = GOLD,
		rows = {
			".......###",
			"......####",
			".....####.",
			"....####..",
			"+..####...",
			"++####....",
			".+###.....",
			"..+++.....",
			".++.++....",
			"++....+...",
		},
	},
	adaga = {
		a = STEEL,
		b = WOOD,
		rows = {
			"..........",
			"..........",
			".....##...",
			"....###...",
			"...###....",
			"+.###.....",
			".+##......",
			"..++......",
			".++.+.....",
			"++........",
		},
	},
	lanca = {
		a = STEEL,
		b = WOOD,
		rows = {
			".......###",
			".......###",
			"......###.",
			".....+#...",
			"....++....",
			"...++.....",
			"..++......",
			".++.......",
			"++........",
			"+.........",
		},
	},
	machado = {
		a = STEEL,
		b = WOOD,
		rows = {
			"....##....",
			"....###...",
			"...+####..",
			"..++#####.",
			".++.#####.",
			"++...###..",
			"+.....#...",
			"..........",
			"..........",
			"..........",
		},
	},
	arco = {
		a = GOLD,
		b = STEEL,
		rows = {
			"..##......",
			"..+.##....",
			"..+...##..",
			"..+....#..",
			"..+....##.",
			"..+....##.",
			"..+....#..",
			"..+...##..",
			"..+.##....",
			"..##......",
		},
	},
	cajado = {
		a = PURPLE,
		b = WOOD,
		rows = {
			"......###.",
			".....#####",
			".....#####",
			".....+###.",
			"....++....",
			"...++.....",
			"..++......",
			".++.......",
			"++........",
			"+.........",
		},
	},
	manopla = {
		a = STEEL,
		b = GOLD,
		rows = {
			"..##.##...",
			"..##.##.##",
			"..##.##.##",
			"..########",
			".#########",
			".########.",
			"..######..",
			"..++++++..",
			"..++++++..",
			"..........",
		},
	},
	elmo = {
		a = STEEL,
		b = GOLD,
		rows = {
			"....++....",
			"..######..",
			".########.",
			".###++###.",
			".##....##.",
			".##.++.##.",
			".##.++.##.",
			".##....##.",
			".#......#.",
			"..........",
		},
	},
	peitoral = {
		a = STEEL,
		b = GOLD,
		rows = {
			".##....##.",
			"###....###",
			"##########",
			"##########",
			".###++###.",
			".##++++##.",
			".###++###.",
			".########.",
			"..++++++..",
			"..........",
		},
	},
	calcas = {
		a = STEEL,
		b = WOOD,
		rows = {
			".++++++++.",
			".++++++++.",
			".########.",
			".###..###.",
			".###..###.",
			".##....##.",
			".##....##.",
			".##....##.",
			".###..###.",
			"..........",
		},
	},
	anel = {
		a = GOLD,
		b = PURPLE,
		rows = {
			"....++....",
			"...++++...",
			"....++....",
			"...####...",
			"..##..##..",
			".##....##.",
			".##....##.",
			".##....##.",
			"..##..##..",
			"...####...",
		},
	},
	amuleto = {
		a = GOLD,
		b = TEAL,
		rows = {
			"#........#",
			".#......#.",
			".#......#.",
			"..#....#..",
			"...#..#...",
			"....##....",
			"...++++...",
			"..++++++..",
			"...++++...",
			"....++....",
		},
	},
	espada = {
		a = STEEL,
		b = GOLD,
		rows = {
			"........##",
			".......###",
			"......###.",
			".....###..",
			"+...###...",
			".+.###....",
			"..+##.....",
			"..++......",
			".++.+.....",
			"++........",
		},
	},
	escudo = {
		a = STEEL,
		b = GOLD,
		rows = {
			"++++++++++",
			"+########+",
			"+###++###+",
			"+##++++##+",
			"+###++###+",
			"+########+",
			".+######+.",
			"..+####+..",
			"...+##+...",
			"....++....",
		},
	},
	vento = {
		a = STEEL,
		b = TEAL,
		rows = {
			"..........",
			"++++++....",
			"......###.",
			"...++...##",
			"++++++###.",
			"..........",
			"..++++++..",
			"........##",
			"++++++###.",
			"..........",
		},
	},
	bota = {
		a = WOOD,
		b = GOLD,
		rows = {
			"..####....",
			"..####....",
			"..####....",
			"..++++....",
			"..####....",
			"..#####...",
			"..#######.",
			"..########",
			"..########",
			"..++++++++",
		},
	},
	redemoinho = {
		a = STEEL,
		b = GOLD,
		rows = {
			"...####...",
			".##....##.",
			".#..++..##",
			"#..+..+..#",
			"#..+.+...#",
			"#..+..++.#",
			"#...+....#",
			"##...++.#.",
			".##....##.",
			"...####...",
		},
	},
	lua = {
		a = PURPLE,
		b = STEEL,
		rows = {
			"....####..",
			"..###+....",
			".##++.....",
			".##+......",
			"###+......",
			"###+......",
			".##++.....",
			".###++...#",
			"..#######.",
			"....####..",
		},
	},
	sol = {
		a = ORANGE,
		b = GOLD,
		rows = {
			"....++....",
			".+..++..+.",
			"..+....+..",
			"...####...",
			"++.####.++",
			"++.####.++",
			"...####...",
			"..+....+..",
			".+..++..+.",
			"....++....",
		},
	},
	aurora = {
		a = GREEN,
		b = STEEL,
		rows = {
			"....##....",
			"....##....",
			"+...##...+",
			"..######..",
			"##########",
			"##########",
			"..######..",
			"+...##...+",
			"....##....",
			"....##....",
		},
	},
	mochila = {
		a = WOOD,
		b = GOLD,
		rows = {
			"...++++...",
			"..+....+..",
			".########.",
			"##########",
			"##++++++##",
			"###+##+###",
			"##########",
			"##########",
			"##########",
			".########.",
		},
	},
	moeda = {
		a = GOLD,
		b = rgb(150, 110, 50),
		rows = {
			"...####...",
			".########.",
			".##++++##.",
			"##++##++##",
			"##++######",
			"##++######",
			"##++##++##",
			".##++++##.",
			".########.",
			"...####...",
		},
	},
	cristal = {
		a = PURPLE,
		b = STEEL,
		rows = {
			"....##....",
			"...#++#...",
			"..#++###..",
			".#++#####.",
			".########.",
			".########.",
			"..######..",
			"...####...",
			"....##....",
			"..........",
		},
	},
	coracao = {
		a = RED,
		b = STEEL,
		rows = {
			"..........",
			".###..###.",
			"#++######.",
			"#+########",
			"##########",
			"##########",
			".########.",
			"..######..",
			"...####...",
			"....##....",
		},
	},
	chama = {
		a = ORANGE,
		b = GOLD,
		rows = {
			"....#.....",
			"....##....",
			"...###..#.",
			".#.####.#.",
			".##########",
			"###++####.",
			"##++++###.",
			"##++++###.",
			".##++###..",
			"..#####...",
		},
	},
	gota = {
		a = RED,
		b = STEEL,
		rows = {
			"....##....",
			"....##....",
			"...####...",
			"..######..",
			".##+#####.",
			".#++#####.",
			"##+#######",
			"##########",
			".########.",
			"...####...",
		},
	},
	espinho = {
		a = GREEN,
		b = WOOD,
		rows = {
			"....#.....",
			"....#...#.",
			".#..##.##.",
			"..#.++.#..",
			"...++++...",
			"###++++###",
			"...++++...",
			"..#.++.#..",
			".##.##..#.",
			".....#....",
		},
	},
	ampulheta = {
		a = STEEL,
		b = GOLD,
		rows = {
			"++++++++++",
			".########.",
			"..#++++#..",
			"...#++#...",
			"....##....",
			"....##....",
			"...#..#...",
			"..#.++.#..",
			".#++++++#.",
			"++++++++++",
		},
	},
	olho = {
		a = STEEL,
		b = PURPLE,
		rows = {
			"..........",
			"..........",
			"...####...",
			".##++++##.",
			"##++##++##",
			"##++##++##",
			".##++++##.",
			"...####...",
			"..........",
			"..........",
		},
	},
	raio = {
		a = GOLD,
		b = STEEL,
		rows = {
			".....####.",
			"....####..",
			"...####...",
			"..####....",
			".#######..",
			"....###...",
			"...###....",
			"..##......",
			".##.......",
			".#........",
		},
	},
}

local PixelIcon = {}

-- desenha o ícone ocupando `parent` inteiro, juntando pixels vizinhos numa só Frame
function PixelIcon.draw(parent: GuiObject, name: string, scale: number?): Frame
	local icon = ICONS[name] or ICONS.espada
	local holder = Instance.new("Frame")
	holder.Name = "Icone"
	holder.BackgroundTransparency = 1
	holder.AnchorPoint = Vector2.new(0.5, 0.5)
	holder.Position = UDim2.fromScale(0.5, 0.5)
	holder.Size = UDim2.fromScale(scale or 0.62, scale or 0.62)
	holder.ZIndex = parent.ZIndex + 1
	local ratio = Instance.new("UIAspectRatioConstraint")
	ratio.Parent = holder
	local size = #icon.rows
	for y, row in icon.rows do
		local x = 1
		while x <= #row do
			local mark = string.sub(row, x, x)
			local finish = x
			while finish < #row and string.sub(row, finish + 1, finish + 1) == mark do
				finish += 1
			end
			if mark ~= "." then
				local pixel = Instance.new("Frame")
				pixel.BorderSizePixel = 0
				pixel.BackgroundColor3 = if mark == "#" then icon.a else icon.b
				pixel.Position = UDim2.fromScale((x - 1) / size, (y - 1) / size)
				pixel.Size = UDim2.new((finish - x + 1) / size, 1, 1 / size, 1)
				pixel.ZIndex = holder.ZIndex
				pixel.Parent = holder
			end
			x = finish + 1
		end
	end
	holder.Parent = parent
	return holder
end

function PixelIcon.has(name: string): boolean
	return ICONS[name] ~= nil
end

return PixelIcon
```

5. **Dependências:** UI.Theme
6. **Como testar:** Ver os botões, as barras e as cartas de bênção.
7. **Resultado esperado:** Ícones próprios em pixel art, desenhados com Frames (nenhuma imagem enviada).

---

## Theme

1. **Nome:** Theme
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > UI > Theme
4. **Código completo** (`src/client/UI/Theme.luau`):

```lua
--!strict
--[[
@nome Theme
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > Theme
@etapa 2
@depende (nada)
@testar Abrir os painéis e olhar o HUD.
@esperado Mesmas cores e fontes em toda a interface: índigo, dourado de vela e roxo do eclipse.
]]
local rgb = Color3.fromRGB

return {
	bg = rgb(22, 18, 36),
	panel = rgb(36, 30, 58),
	raised = rgb(52, 43, 80),
	gold = rgb(214, 170, 92),
	cream = rgb(244, 236, 220),
	muted = rgb(172, 162, 190),
	hp = rgb(208, 68, 82),
	energy = rgb(78, 186, 168),
	xp = rgb(232, 190, 90),
	purple = rgb(150, 96, 220),
	good = rgb(118, 204, 134),
	ink = rgb(14, 11, 24),
	title = Enum.Font.Merriweather,
	body = Enum.Font.GothamMedium,
	bold = Enum.Font.GothamBold,
}
```

5. **Dependências:** (nada)
6. **Como testar:** Abrir os painéis e olhar o HUD.
7. **Resultado esperado:** Mesmas cores e fontes em toda a interface: índigo, dourado de vela e roxo do eclipse.

---

## Widgets

1. **Nome:** Widgets
2. **Tipo:** ModuleScript
3. **Local no Roblox Studio:** StarterPlayer > StarterPlayerScripts > Client > UI > Widgets
4. **Código completo** (`src/client/UI/Widgets.luau`):

```lua
--!strict
--[[
@nome Widgets
@tipo ModuleScript
@local StarterPlayer > StarterPlayerScripts > Client > UI > Widgets
@etapa 2
@depende UI.Theme
@testar Abrir qualquer painel.
@esperado Painéis, textos, botões, barras e sombras de recarga com o mesmo estilo.
]]
local Theme = require(script.Parent.Theme)

export type Props = { [string]: any }
export type Bar = { frame: Frame, set: (ratio: number, text: string?) -> () }

local Widgets = {}

local function apply(instance: Instance, props: Props?)
	if props then
		for key, value in props do
			if key ~= "Parent" then
				(instance :: any)[key] = value
			end
		end
		if props.Parent then
			instance.Parent = props.Parent
		end
	end
end

function Widgets.corner(parent: GuiObject, radius: number)
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, radius)
	corner.Parent = parent
end

function Widgets.stroke(parent: GuiObject, color: Color3, thickness: number, transparency: number?)
	local stroke = Instance.new("UIStroke")
	stroke.Color = color
	stroke.Thickness = thickness
	stroke.Transparency = transparency or 0
	stroke.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	stroke.Parent = parent
end

function Widgets.frame(props: Props?): Frame
	local frame = Instance.new("Frame")
	frame.BorderSizePixel = 0
	frame.BackgroundColor3 = Theme.panel
	apply(frame, props)
	return frame
end

function Widgets.panel(props: Props?): Frame
	local frame = Widgets.frame(props)
	Widgets.corner(frame, 8)
	Widgets.stroke(frame, Theme.gold, 2, 0.25)
	return frame
end

function Widgets.label(text: string, size: number, color: Color3, font: Enum.Font, props: Props?): TextLabel
	local label = Instance.new("TextLabel")
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextSize = size
	label.TextColor3 = color
	label.Font = font
	label.TextWrapped = true
	apply(label, props)
	return label
end

function Widgets.button(text: string, props: Props?, onClick: () -> ()): TextButton
	local button = Instance.new("TextButton")
	button.BorderSizePixel = 0
	button.BackgroundColor3 = Theme.raised
	button.TextColor3 = Theme.cream
	button.Font = Theme.bold
	button.TextSize = 18
	button.Text = text
	button.AutoButtonColor = true
	apply(button, props)
	Widgets.corner(button, 8)
	Widgets.stroke(button, Theme.gold, 1.5, 0.3)
	button.Activated:Connect(onClick)
	return button
end

function Widgets.bar(color: Color3, props: Props?): Bar
	local frame = Widgets.frame(props)
	frame.BackgroundColor3 = Theme.ink
	Widgets.corner(frame, 5)
	Widgets.stroke(frame, Theme.gold, 1, 0.55)
	local fill =
		Widgets.frame({ BackgroundColor3 = color, Size = UDim2.fromScale(1, 1), ZIndex = frame.ZIndex + 1, Parent = frame })
	Widgets.corner(fill, 5)
	local label = Widgets.label("", 13, Theme.cream, Theme.bold, {
		Size = UDim2.fromScale(1, 1),
		ZIndex = frame.ZIndex + 2,
		TextStrokeTransparency = 0.5,
		Parent = frame,
	})
	return {
		frame = frame,
		set = function(ratio: number, text: string?)
			fill.Size = UDim2.fromScale(math.clamp(ratio, 0, 1), 1)
			fill.Visible = ratio > 0.001
			label.Text = text or ""
		end,
	}
end

-- sombra que desce enquanto a habilidade recarrega
function Widgets.cooldown(parent: GuiObject): (remaining: number, total: number) -> ()
	local shade = Widgets.frame({
		BackgroundColor3 = Theme.ink,
		BackgroundTransparency = 0.3,
		AnchorPoint = Vector2.new(0, 1),
		Position = UDim2.fromScale(0, 1),
		Size = UDim2.fromScale(1, 0),
		ZIndex = parent.ZIndex + 3,
		Visible = false,
		Parent = parent,
	})
	Widgets.corner(shade, 8)
	local seconds = Widgets.label("", 18, Theme.cream, Theme.bold, {
		Size = UDim2.fromScale(1, 1),
		ZIndex = parent.ZIndex + 4,
		Parent = parent,
	})
	return function(remaining: number, total: number)
		local active = remaining > 0.05
		shade.Visible = active
		if active then
			shade.Size = UDim2.fromScale(1, math.clamp(remaining / math.max(total, 0.1), 0, 1))
			seconds.Text = if remaining >= 1 then tostring(math.ceil(remaining)) else ""
		else
			seconds.Text = ""
		end
	end
end

return Widgets
```

5. **Dependências:** UI.Theme
6. **Como testar:** Abrir qualquer painel.
7. **Resultado esperado:** Painéis, textos, botões, barras e sombras de recarga com o mesmo estilo.
